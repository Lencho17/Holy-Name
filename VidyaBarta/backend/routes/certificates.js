const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { protect } = require('../middleware/auth');
const supabase = require('../config/supabase');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { getCentralStudentById } = require('../services/centralStudentService');

const CERT_PREFIX_MAP = {
  'Transfer Certificate': 'TC',
  'Character Certificate': 'CHAR',
  'Bonafide Certificate': 'BON',
  'Migration Certificate': 'MIG',
  'Provisional Marksheet': 'PROV',
};

const getAcademicYear = () => {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() >= 3 ? `${year}-${String(year + 1).slice(-2)}` : `${year - 1}-${String(year).slice(-2)}`;
};

const buildCertificateNumber = (certificateType) => {
  const prefix = CERT_PREFIX_MAP[certificateType] || 'CERT';
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
};

const buildVerificationUrl = (qrToken) => {
  if (!qrToken) return null;
  const baseUrl =
    process.env.PUBLIC_FRONTEND_URL ||
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    'http://localhost:5173';
  return `${baseUrl.replace(/\/$/, '')}/verify/certificate/${qrToken}`;
};

// @desc    Public QR verification endpoint for issued certificates
// @route   GET /api/certificates/verify/:token
// @access  Public
router.get('/verify/:token', async (req, res) => {
  try {
    const rawToken = req.params.token;
    if (!rawToken || !String(rawToken).trim()) {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Verification token is required.',
      });
    }

    const { data: cert, error } = await supabase
      .from('certificates_issued')
      .select('*')
      .eq('qr_token', String(rawToken).trim())
      .maybeSingle();

    if (error || !cert) {
      return res.status(404).json({
        success: false,
        valid: false,
        message: 'No authentic certificate found for this QR verification token.',
      });
    }

    if (cert.qr_token_revoked_at) {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'This certificate has been revoked by school administration.',
      });
    }

    const { data: student } = await supabase
      .from('students')
      .select('id, student_name, admission_id, grade, section, school_id')
      .eq('id', cert.student_id)
      .maybeSingle();

    const effectiveSchoolId = cert.school_id || student?.school_id;
    let school = null;
    if (effectiveSchoolId) {
      const { data: schoolRow } = await supabase
        .from('schools')
        .select('name, address, udise_code')
        .eq('id', effectiveSchoolId)
        .maybeSingle();
      school = schoolRow;
    }

    const meta = cert.metadata || {};
    return res.json({
      success: true,
      valid: true,
      data: {
        certificateNumber: cert.certificate_number || `CERT-${String(cert.id).slice(0, 8).toUpperCase()}`,
        certificateType: cert.certificate_type,
        issueDate: cert.issue_date,
        academicYear: cert.academic_year || null,
        remarks: cert.remarks || null,
        studentName: student?.student_name || meta.studentName || 'Student',
        admissionId: student?.admission_id || meta.admissionId || 'N/A',
        className: student?.grade || meta.grade || 'N/A',
        section: student?.section || meta.section || 'A',
        schoolName: school?.name || meta.schoolName || 'VidyaBarta Partner School',
        schoolAddress: school?.address || meta.schoolAddress || null,
        udiseCode: school?.udise_code || meta.udiseCode || null,
      },
      message: 'Certificate verified as authentic.',
    });
  } catch (err) {
    console.error('Certificate verification error:', err);
    res.status(500).json({
      success: false,
      valid: false,
      message: 'Failed to verify certificate',
    });
  }
});

// @desc    Get issued certificates for the school
// @route   GET /api/certificates
// @access  Private (Admin)
router.get('/', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let query = supabase
      .from('certificates_issued')
      .select('*, students(id, student_name, admission_id, grade, section, pen_number, father_name, mother_name, guardian_name, date_of_birth, school_id)')
      .order('created_at', { ascending: false });

    if (schoolId) {
      query = query.eq('school_id', schoolId);
    }

    const { data: certs, error } = await query;
    if (error) throw error;

    const enriched = (certs || [])
      .filter((c) => !schoolId || !c.students?.school_id || String(c.students.school_id) === String(schoolId))
      .map((c) => ({
        ...c,
        verificationUrl: buildVerificationUrl(c.qr_token),
      }));

    res.json(enriched);
  } catch (err) {
    console.error('Error fetching certificates:', err);
    res.status(500).json({ message: 'Server Error' });
  }
});

// @desc    Issue & record a QR-verifiable certificate
// @route   POST /api/certificates
// @access  Private (Admin)
router.post('/', protect, async (req, res) => {
  try {
    const { student_id, certificate_type, issue_date, academic_year, remarks } = req.body;
    if (!student_id || !certificate_type) {
      return res.status(400).json({ message: 'student_id and certificate_type are required' });
    }

    const authSchoolId = await resolveSchoolIdFromAuth(req, supabase);
    const unified = await getCentralStudentById(supabase, student_id, { schoolId: authSchoolId });
    let student = unified?.merged || null;

    if (!student) {
      const { data: fallbackStu } = await supabase
        .from('students')
        .select('*')
        .eq('id', student_id)
        .maybeSingle();
      student = fallbackStu;
    }

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    if (authSchoolId && student.school_id && String(student.school_id) !== String(authSchoolId)) {
      return res.status(403).json({ message: 'Forbidden: Student belongs to a different school' });
    }

    const effectiveSchoolId = authSchoolId || student.school_id || null;
    let school = null;
    if (effectiveSchoolId) {
      const { data: schoolRow } = await supabase
        .from('schools')
        .select('id, name, address, phone, email, udise_code, logo_url, tagline')
        .eq('id', effectiveSchoolId)
        .maybeSingle();
      school = schoolRow;
    }

    const qrToken = crypto.randomBytes(24).toString('hex');
    const certificateNumber = buildCertificateNumber(certificate_type);
    const resolvedAcademicYear = academic_year || getAcademicYear();
    const resolvedIssueDate = issue_date || new Date().toISOString().split('T')[0];

    const metadata = {
      studentName: student.student_name,
      admissionId: student.admission_id,
      grade: student.grade,
      section: student.section || 'A',
      penNumber: student.pen_number || null,
      fatherName: student.father_name || student.guardian_name || null,
      motherName: student.mother_name || null,
      dob: student.date_of_birth || null,
      schoolName: school?.name || 'VidyaBarta Partner School',
      schoolAddress: school?.address || null,
      udiseCode: school?.udise_code || null,
    };

    const fullPayload = {
      student_id,
      school_id: effectiveSchoolId,
      certificate_type,
      certificate_number: certificateNumber,
      qr_token: qrToken,
      academic_year: resolvedAcademicYear,
      issue_date: resolvedIssueDate,
      remarks: remarks || null,
      issued_by: /^[0-9a-f-]{36}$/i.test(String(req.user?.id || '')) ? req.user.id : null,
      metadata,
    };

    let { data, error } = await supabase
      .from('certificates_issued')
      .insert([fullPayload])
      .select()
      .single();

    if (error && /column/i.test(error.message || '')) {
      const fallbackRes = await supabase
        .from('certificates_issued')
        .insert([{
          student_id,
          certificate_type,
          issue_date: resolvedIssueDate,
          remarks: remarks || null,
          issued_by: fullPayload.issued_by,
        }])
        .select()
        .single();
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) throw error;

    const verificationUrl = buildVerificationUrl(data?.qr_token || qrToken);

    res.status(201).json({
      ...data,
      certificate_number: data?.certificate_number || certificateNumber,
      qr_token: data?.qr_token || qrToken,
      academic_year: data?.academic_year || resolvedAcademicYear,
      verificationUrl,
      student,
      school,
    });
  } catch (err) {
    console.error('Certificate issue error:', err);
    res.status(500).json({ message: err.message || 'Server Error issuing certificate' });
  }
});

// @desc    Revoke or restore QR verification for a certificate
// @route   PATCH /api/certificates/:id/revoke
// @access  Private (Admin)
router.patch('/:id/revoke', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { revoke = true } = req.body || {};

    let query = supabase
      .from('certificates_issued')
      .update({ qr_token_revoked_at: revoke ? new Date().toISOString() : null })
      .eq('id', req.params.id);

    if (schoolId) query = query.eq('school_id', schoolId);

    const { data, error } = await query.select().single();
    if (error || !data) {
      return res.status(404).json({ message: 'Certificate not found' });
    }

    res.json({
      ...data,
      verificationUrl: buildVerificationUrl(data.qr_token),
      message: revoke ? 'Certificate verification revoked' : 'Certificate verification restored',
    });
  } catch (err) {
    console.error('Certificate revoke error:', err);
    res.status(500).json({ message: 'Server Error updating certificate status' });
  }
});

// @desc    Delete an issued certificate record
// @route   DELETE /api/certificates/:id
// @access  Private (Admin)
router.delete('/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let query = supabase
      .from('certificates_issued')
      .delete()
      .eq('id', req.params.id);

    if (schoolId) query = query.eq('school_id', schoolId);

    const { error } = await query;
    if (error) throw error;
    res.json({ message: 'Certificate record deleted' });
  } catch (err) {
    console.error('Certificate delete error:', err);
    res.status(500).json({ message: 'Server Error' });
  }
});

module.exports = router;
