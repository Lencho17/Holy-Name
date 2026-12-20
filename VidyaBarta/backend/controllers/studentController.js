const supabase = require('../config/supabase');
const {
  listCentralStudents,
  computeCentralStudentStats,
  getCentralStudentById,
  getStudentAuditLogs,
  checkAadhaarAvailability,
  lookupActiveStudentByPen,
  updateStudentNameByRule,
  searchDropboxForImport,
  lookupPenByAadhaarForImport,
  importCentralStudentByTransfer,
  createOutsideStateImportedStudent,
  lookupStudentForSendToDropbox,
  markStudentDropbox,
  lookupStudentForInactivate,
  listStudentsWithoutPenForInactivate,
  findDuplicateStudentRecords,
  listStudentsWithoutPenForInactivate,
  findDuplicateStudentRecords,
  inactivateStudentByRule,
  listDropboxSchoolsForFilter,
  listDropboxStudentsForModule,
  getImportSummaryReport,
  listTentativeAdmissionsForSchool,
  admitTentativeStudent,
  createCentralStudent,
  updateCentralStudent,
  issueCentralReadmissionCampaign,
  promoteAcademicSession,
  deleteCentralStudent,
  partitionStudentPayload,
} = require('../services/centralStudentService');

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// @desc    Get all students with search and pagination (from unified 3-part student directory)
// @route   GET /api/students
// @access  Private (Staff/Admin)
exports.getStudents = async (req, res) => {
  try {
    const all = req.query.limit === 'all';
    const page = parseInt(req.query.page, 10) || 1;
    const limit = all ? 10000 : (parseInt(req.query.limit, 10) || 10000);

    const result = await listCentralStudents(supabase, {
      schoolId: req.user?.school_id,
      page,
      limit,
      all,
      search: req.query.search,
      status: req.query.status,
      classLevel: req.query.class_level,
      section: req.query.section,
      sortBy: req.query.sortBy || 'name_asc',
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Get aggregated student directory stats
// @route   GET /api/students/stats
// @access  Private (Staff/Admin)
exports.getStudentStats = async (req, res) => {
  try {
    const stats = await computeCentralStudentStats(supabase, req.user?.school_id);
    res.json({ success: true, stats });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Export student directory to XLS (scoped by school_id)
// @route   GET /api/students/export
// @access  Private (Admin)
exports.exportStudents = async (req, res) => {
  try {
    const { data: students } = await listCentralStudents(supabase, {
      schoolId: req.user?.school_id,
      status: req.query.status || 'all',
      sortBy: 'name_asc',
      all: true,
    });

    let html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
        <style>
          .text { mso-number-format:"\\@"; }
          th { background-color: #1e3a8a; color: white; font-weight: bold; }
          td, th { border: 0.5pt solid #ccc; }
        </style>
      </head>
      <body>
        <table>
          <tr>
            <th>Student Name</th>
            <th>Admission ID</th>
            <th>Grade/Class</th>
            <th>Section</th>
            <th>Roll Number</th>
            <th>Status</th>
            <th>Guardian Name</th>
            <th>Contact Number</th>
            <th>Email</th>
            <th>Aadhar Number</th>
            <th>PEN Number</th>
            <th>Fee Category</th>
            <th>Admission Fee Paid</th>
            <th>Address</th>
            <th>Enrollment Date</th>
          </tr>
    `;

    (students || []).forEach((s) => {
      html += `
        <tr>
          <td>${escapeHtml(s.student_name)}</td>
          <td class="text">${escapeHtml(s.admission_id)}</td>
          <td>${escapeHtml(String(s.grade || '').toUpperCase())}</td>
          <td>${escapeHtml(s.section)}</td>
          <td class="text">${escapeHtml(s.roll_number)}</td>
          <td>${escapeHtml(s.enrollment_status)}</td>
          <td>${escapeHtml(s.guardian_name)}</td>
          <td class="text">${escapeHtml(s.contact_number)}</td>
          <td>${escapeHtml(s.email)}</td>
          <td class="text">${escapeHtml(s.aadhar_number)}</td>
          <td class="text">${escapeHtml(s.pen_number)}</td>
          <td>${escapeHtml(s.fee_category || 'Regular')}</td>
          <td>${s.admission_fee_paid ? 'Yes' : 'No'}</td>
          <td>${escapeHtml(s.address)}</td>
          <td>${s.created_at ? new Date(s.created_at).toLocaleDateString() : ''}</td>
        </tr>
      `;
    });

    html += '</table></body></html>';

    const fileName = `students_directory_export_${new Date().toISOString().split('T')[0]}.xls`;
    res.set('Content-Type', 'application/vnd.ms-excel');
    res.set('Content-Disposition', `attachment; filename=${fileName}`);
    res.send(html);
  } catch (error) {
    console.error('Export Students Error:', error.message);
    res.status(500).json({ message: 'Failed to export students', error: error.message });
  }
};

// @desc    Get single student details (merged canonical record, scoped to school)
// @route   GET /api/students/:id
// @access  Private (Staff/Admin)
exports.getStudentById = async (req, res) => {
  try {
    const unified = await getCentralStudentById(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      includeRelations: false,
    });

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({
      ...unified.merged,
      common: unified.common,
      academic: unified.academic,
      fees: unified.fees,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Get complete 3-part centralized student record with academic & fee ledgers
// @route   GET /api/students/:id/unified
// @access  Private (Staff/Admin)
exports.getUnifiedStudentProfile = async (req, res) => {
  try {
    const unified = await getCentralStudentById(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      includeRelations: true,
    });

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({
      success: true,
      ...unified,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getStudentAuditHistory = async (req, res) => {
  try {
    const logs = await getStudentAuditLogs(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      limit: parseInt(req.query.limit, 10) || 40,
    });
    if (logs === null) {
      return res.status(404).json({ message: 'Student not found' });
    }
    res.json({ success: true, logs });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Update student profile across Common, Academic, and Fee databases
// @route   PUT /api/students/:id
// @access  Private (Admin)
exports.updateStudent = async (req, res) => {
  try {
    const unified = await updateCentralStudent(supabase, req.params.id, req.body, {
      schoolId: req.user?.school_id,
      actor: req.user,
    });

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({
      ...unified.merged,
      common: unified.common,
      academic: unified.academic,
      fees: unified.fees,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Update only the Part 2 Academic Record of a student
// @route   PUT /api/students/:id/academic
// @access  Private (Admin)
exports.updateStudentAcademicRecord = async (req, res) => {
  try {
    const { academic } = partitionStudentPayload(req.body);
    const unified = await updateCentralStudent(supabase, req.params.id, academic, {
      schoolId: req.user?.school_id,
      academicSession: req.body?.academic_session || req.body?.academicSession,
      actor: req.user,
    });

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({ success: true, ...unified });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Update only the Part 3 Fees Profile of a student
// @route   PUT /api/students/:id/fees-profile
// @access  Private (Admin)
exports.updateStudentFeeProfile = async (req, res) => {
  try {
    const { fees } = partitionStudentPayload(req.body);
    const unified = await updateCentralStudent(supabase, req.params.id, fees, {
      schoolId: req.user?.school_id,
      actor: req.user,
    });

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({ success: true, ...unified });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Delete student (scoped to school, cascades to Academic & Fee databases)
// @route   DELETE /api/students/:id
// @access  Private (Admin)
exports.deleteStudent = async (req, res) => {
  try {
    const removed = await deleteCentralStudent(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      actor: req.user,
    });

    if (!removed) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({ message: 'Student removed from directory' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Add a new student manually across all 3 centralized databases
// @route   POST /api/students
// @access  Private (Admin)
exports.createStudent = async (req, res) => {
  try {
    const bcrypt = require('bcryptjs');
    const phone = req.body.phone || req.body.contactNumber || req.body.contact_number;
    let passwordHash = null;
    if (phone) {
      const digits = String(phone).replace(/[^0-9]/g, '');
      passwordHash = await bcrypt.hash(digits.slice(-10) || 'Student@123', 10);
    } else {
      passwordHash = await bcrypt.hash('Student@123', 10);
    }

    const studentName = (req.body.name || req.body.studentName || req.body.student_name || '').trim();
    if (!studentName) {
      return res.status(400).json({ message: 'Student name (4.1.1) is required' });
    }

    const payload = {
      ...req.body,
      student_name: studentName,
      admission_id: (req.body.admissionId || req.body.admission_id || req.body.rollNumber || `ADM-${Date.now().toString().slice(-6)}`).trim(),
      grade: req.body.grade || req.body.classLevel || 'I',
      section: (req.body.section || 'A').toUpperCase().trim(),
      guardian_name: req.body.guardianName || req.body.guardian_name || req.body.parentsName || req.body.fatherName || null,
      contact_number: phone ? String(phone).trim() : null,
      email: req.body.email ? String(req.body.email).trim() : null,
      address: req.body.address ? String(req.body.address).trim() : null,
      password: passwordHash,
      enrollment_status: req.body.enrollment_status || 'active',
    };

    const unified = await createCentralStudent(supabase, payload, {
      schoolId: req.user ? req.user.school_id : null,
      actor: req.user,
    });

    res.status(201).json({
      ...unified.merged,
      common: unified.common,
      academic: unified.academic,
      fees: unified.fees,
    });
  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A student with this Admission ID or PEN Number already exists in this school.' });
    }
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Check AADHAAR Number availability across centralized student directory
// @route   GET /api/students/check-aadhaar?aadhaar=123412341234
// @access  Private (Staff/Admin)
exports.checkStudentAadhaar = async (req, res) => {
  try {
    const result = await checkAadhaarAvailability(supabase, {
      aadhaar: req.query.aadhaar || req.query.aadhar_number,
      schoolId: req.user?.school_id,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Server error' });
  }
};

// @desc    Find active student by Student PEN for UDISE-style name update workflow
// @route   GET /api/students/lookup-by-pen?pen=23343046652
// @access  Private (Staff/Admin)
exports.lookupStudentByPen = async (req, res) => {
  try {
    const result = await lookupActiveStudentByPen(supabase, {
      pen: req.query.pen || req.query.pen_number,
      schoolId: req.user?.school_id,
    });
    if (!result.found) {
      return res.status(404).json({
        success: false,
        message: 'No student found with this PEN in your school directory.',
      });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Server error' });
  }
};

// @desc    Update active student's name enforcing the one-time school change limit
// @route   PUT /api/students/:id/update-name
// @access  Private (Admin)
exports.updateStudentNameOnce = async (req, res) => {
  try {
    if (!['admin', 'principal', 'school_admin', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const updatedStudent = await updateStudentNameByRule(supabase, req.params.id, {
      newName: req.body.student_name ?? req.body.studentName ?? req.body.name,
      schoolId: req.user?.school_id,
      actor: req.user,
    });
    res.json({
      success: true,
      message: "Student's name updated successfully.",
      student: updatedStudent,
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to update student name' });
  }
};

// @desc    Update student enrollment status
// @route   PUT /api/students/:id/status
// @access  Private (Admin)
exports.updateStudentStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'not_progressed', 'dropbox', 'prev_session', 'alumni', 'inactive'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const unified = await updateCentralStudent(
      supabase,
      req.params.id,
      { enrollment_status: status },
      { schoolId: req.user?.school_id, actor: req.user }
    );

    if (!unified) {
      return res.status(404).json({ message: 'Student not found' });
    }

    res.json({
      ...unified.merged,
      common: unified.common,
      academic: unified.academic,
      fees: unified.fees,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Search for a dropbox student globally by PEN
// @route   GET /api/students/global-search
// @access  Private (Admin)
exports.globalSearchStudents = async (req, res) => {
  try {
    const { pen_number } = req.query;
    if (!pen_number) {
      return res.status(400).json({ message: 'Search parameter (pen_number) is required' });
    }

    const { data: students, error } = await supabase
      .from('students')
      .select('id, student_name, grade, section, father_name, mother_name, guardian_name, date_of_birth, gender, pen_number, school_id')
      .eq('enrollment_status', 'dropbox')
      .eq('pen_number', pen_number);

    if (error) throw error;

    res.json(students);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Import a dropboxed student into current school (Within-State / Outside-State / Restore)
// @route   POST /api/students/:id/import
// @access  Private (Admin)
exports.importStudent = async (req, res) => {
  try {
    const unified = await importCentralStudentByTransfer(supabase, req.params.id, {
      targetSchoolId: req.user?.school_id,
      importScope: req.body?.importScope || req.body?.import_scope || '',
      grade: req.body?.grade || req.body?.classLevel || '',
      section: req.body?.section || '',
      academicSession: req.body?.academicSession || req.body?.academic_session,
      admissionDate: req.body?.admissionDate || req.body?.admission_date || null,
      previousSchoolName: req.body?.previousSchoolName || req.body?.previous_school_name || '',
      previousState: req.body?.previousState || req.body?.previous_state || '',
      previousUdiseCode: req.body?.previousUdiseCode || req.body?.previous_udise_code || '',
      actor: req.user,
    });

    res.json({ message: 'Student successfully imported', student: unified.merged });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Server error', error: error.message });
  }
};

// @desc    Search dropbox student by PEN (+ optional DOB) for UDISE+ Import Within-State / Outside-State
// @route   GET /api/students/import/search
// @access  Private (Staff/Admin)
exports.searchImportByPen = async (req, res) => {
  try {
    const result = await searchDropboxForImport(supabase, {
      pen: req.query.pen || req.query.pen_number,
      dob: req.query.dob || req.query.date_of_birth || '',
      state: req.query.state || req.query.source_state || '',
      targetSchoolId: req.user?.school_id,
      mode: req.query.mode || 'within_state',
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Search failed' });
  }
};

// @desc    Retrieve Student PEN & DOB by AADHAAR & Year of Birth ("Get PEN & DOB" tool)
// @route   GET /api/students/import/get-pen-by-aadhaar
// @access  Private (Staff/Admin)
exports.getPenByAadhaarForImport = async (req, res) => {
  try {
    const result = await lookupPenByAadhaarForImport(supabase, {
      aadhaar: req.query.aadhaar || req.query.aadhar_number,
      yob: req.query.yob || req.query.year || '',
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Lookup failed' });
  }
};

// @desc    Import / register a transfer student from Outside State
// @route   POST /api/students/import/outside-state
// @access  Private (Admin)
exports.importOutsideStateStudent = async (req, res) => {
  try {
    if (!['admin', 'principal', 'school_admin', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const result = await createOutsideStateImportedStudent(supabase, req.body || {}, {
      targetSchoolId: req.user?.school_id,
      actor: req.user,
    });
    res.status(201).json({
      success: true,
      message: 'Outside-state student imported into active directory.',
      student: result.merged,
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Outside-state import failed' });
  }
};

// @desc    Get summary and history of imported students ("View Summary" in Import Module)
// @route   GET /api/students/import/summary
// @access  Private (Staff/Admin)
exports.getImportSummary = async (req, res) => {
  try {
    const summary = await getImportSummaryReport(supabase, {
      schoolId: req.user?.school_id,
      scope: req.query.scope || 'all',
    });
    res.json({ success: true, ...summary });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load import summary' });
  }
};

// @desc    List schools for the Dropbox cascading State/District/Block/School filter
// @route   GET /api/students/dropbox-schools
// @access  Private (Staff/Admin)
exports.getDropboxSchools = async (req, res) => {
  try {
    const schools = await listDropboxSchoolsForFilter(supabase, {
      state: req.query.state || '',
      district: req.query.district || '',
      block: req.query.block || '',
      udiseCode: req.query.udise_code || req.query.udise || '',
    });
    res.json({ success: true, schools });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load schools list' });
  }
};

// @desc    List dropboxed students for the Dropbox Student List card
// @route   GET /api/students/dropbox-list
// @access  Private (Staff/Admin)
exports.getDropboxStudentList = async (req, res) => {
  try {
    const students = await listDropboxStudentsForModule(supabase, {
      schoolId: req.user?.school_id,
      search: req.query.search || '',
      grade: req.query.grade || '',
      scope: req.query.scope || 'school',
      udiseCode: req.query.udise_code || req.query.udise || '',
      sourceSchoolId: req.query.source_school_id || req.query.schoolId || '',
    });
    res.json({ success: true, students });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load dropbox list' });
  }
};

// @desc    Lookup student by PEN for the Send to Dropbox workflow
// @route   GET /api/students/dropbox/lookup-by-pen?pen=...
// @access  Private (Staff/Admin)
exports.lookupForSendToDropbox = async (req, res) => {
  try {
    const result = await lookupStudentForSendToDropbox(supabase, {
      pen: req.query.pen || req.query.pen_number,
      schoolId: req.user?.school_id,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Lookup failed' });
  }
};

// @desc    Lookup student by PEN for Inactivate Student Module
// @route   GET /api/students/inactivate/lookup-by-pen?pen=...
// @access  Private (Staff/Admin)
exports.lookupForInactivateStudent = async (req, res) => {
  try {
    const result = await lookupStudentForInactivate(supabase, {
      pen: req.query.pen || req.query.pen_number,
      schoolId: req.user?.school_id,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Lookup failed' });
  }
};

// @desc    Scan school directory for duplicate student entries (PEN / AADHAAR / Identity)
// @route   GET /api/students/duplicates?matchType=...&search=...&includeInactive=...
// @access  Private (Staff/Admin)
exports.getDuplicateStudents = async (req, res) => {
  try {
    const result = await findDuplicateStudentRecords(supabase, {
      schoolId: req.user?.school_id,
      matchType: req.query.matchType || req.query.type || 'all',
      search: req.query.search || '',
      includeInactive: req.query.includeInactive === 'true',
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to scan duplicate student records' });
  }
};

// @desc    List school students without PEN for Inactivate Student Module (Without PEN)
// @route   GET /api/students/inactivate/without-pen?grade=...&section=...&search=...
// @access  Private (Staff/Admin)
exports.listWithoutPenStudents = async (req, res) => {
  try {
    const result = await listStudentsWithoutPenForInactivate(supabase, {
      schoolId: req.user?.school_id,
      grade: req.query.grade || req.query.classLevel || '',
      section: req.query.section || '',
      search: req.query.search || '',
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load students without PEN' });
  }
};

// @desc    List school students without PEN for Inactivate Student Module (Without PEN)
// @route   GET /api/students/inactivate/without-pen?grade=...&section=...&search=...
// @access  Private (Staff/Admin)
exports.listWithoutPenStudents = async (req, res) => {
  try {
    const result = await listStudentsWithoutPenForInactivate(supabase, {
      schoolId: req.user?.school_id,
      grade: req.query.grade || req.query.classLevel || '',
      section: req.query.section || '',
      search: req.query.search || '',
    });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load students without PEN' });
  }
};

// @desc    Mark an enrolled student as inactive by PEN with reason & duplicate-PEN check
// @route   POST /api/students/:id/inactivate
// @access  Private (Admin)
exports.inactivateStudentByPen = async (req, res) => {
  try {
    if (!['admin', 'principal', 'school_admin', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const unified = await inactivateStudentByRule(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      reason: req.body?.reason || req.body?.inactive_reason || '',
      duplicatePen: req.body?.duplicatePen || req.body?.duplicate_pen || req.body?.inactive_duplicate_pen || '',
      remarks: req.body?.remarks || req.body?.inactive_remarks || '',
      actor: req.user,
    });
    res.json({ success: true, message: 'Student marked as inactive.', student: unified.merged });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to inactivate student' });
  }
};
// @route   POST /api/students/:id/dropbox
// @access  Private (Admin)
exports.moveStudentToDropbox = async (req, res) => {
  try {
    if (!['admin', 'principal', 'school_admin', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const unified = await markStudentDropbox(supabase, req.params.id, {
      schoolId: req.user?.school_id,
      leavingType: req.body?.leavingType || req.body?.dropbox_leaving_type || '',
      academicYear: req.body?.academicYearLastStudied || req.body?.academicYear || req.body?.dropbox_academic_year || '',
      lastClass: req.body?.classLastStudied || req.body?.lastClass || req.body?.dropbox_last_class || '',
      leavingDate: req.body?.actualLeavingDate || req.body?.leavingDate || req.body?.dropbox_leaving_date || '',
      tcIssueDate: req.body?.tcIssueDate || req.body?.dropbox_tc_issue_date || '',
      daysAttended: req.body?.daysAttended ?? req.body?.dropbox_days_attended ?? null,
      reason: req.body?.reason || req.body?.dropbox_reason || '',
      actor: req.user,
    });
    res.json({ success: true, message: 'Student sent to Dropbox.', student: unified.merged });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to send student to Dropbox' });
  }
};

// @desc    List tentative admission candidates awaiting final enrollment
// @route   GET /api/students/tentative-list
// @access  Private (Staff/Admin)
exports.getTentativeAdmissionList = async (req, res) => {
  try {
    const candidates = await listTentativeAdmissionsForSchool(supabase, {
      schoolId: req.user?.school_id,
      search: req.query.search || '',
      grade: req.query.grade || '',
    });
    res.json({ success: true, candidates });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load tentative list' });
  }
};

// @desc    Enroll a tentative admission applicant directly into active student directory
// @route   POST /api/students/tentative-list/:admissionId/admit
// @access  Private (Admin)
exports.admitFromTentativeList = async (req, res) => {
  try {
    if (!['admin', 'principal', 'school_admin', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const result = await admitTentativeStudent(supabase, req.params.admissionId, {
      schoolId: req.user?.school_id,
      grade: req.body?.grade || req.body?.classLevel || '',
      section: req.body?.section || 'A',
      academicSession: req.body?.academicSession || req.body?.academic_session,
      admissionDate: req.body?.admissionDate || req.body?.admission_date || null,
      penNumber: req.body?.penNumber || req.body?.pen_number || '',
      actor: req.user,
    });
    res.status(201).json({
      success: true,
      message: 'Student admitted from Tentative List into active directory.',
      student: result.student,
      tempPassword: result.tempPassword,
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to enroll tentative student' });
  }
};

// @desc    Promote all eligible active students to the next academic session atomically
// @route   POST /api/students/promote-session
// @access  Private (Admin)
exports.promoteStudentSession = async (req, res) => {
  try {
    if (!['admin', 'principal', 'superadmin', 'developer'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const targetSchoolId = req.user?.school_id || req.body?.school_id;
    if (!targetSchoolId) {
      return res.status(400).json({ message: 'School ID is required for session promotion' });
    }

    const { fromSession, toSession, resetReadmission = true, deadline = null, resetRollNumbers = false } = req.body || {};
    if (!toSession || !String(toSession).trim()) {
      return res.status(400).json({ message: 'Target academic session (e.g. 2027-2028) is required' });
    }

    const summary = await promoteAcademicSession(supabase, targetSchoolId, {
      fromSession,
      toSession,
      resetReadmission,
      deadline,
      resetRollNumbers,
      actor: req.user,
    });

    res.json({
      success: true,
      message: `Session promotion completed: ${summary.promoted_count} promoted, ${summary.graduated_count} graduated to alumni`,
      summary,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Session promotion failed' });
  }
};

// @desc    Issue readmission campaign across classes
// @route   POST /api/students/readmission-campaign
// @access  Private (Admin)
exports.issueReadmission = async (req, res) => {
  try {
    const { classes, deadline } = req.body;
    if (!classes || !deadline) {
      return res.status(400).json({ message: 'Classes and deadline are required' });
    }

    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const updatedCount = await issueCentralReadmissionCampaign(supabase, req.user.school_id, {
      classes,
      deadline,
    });

    res.json({ message: 'Readmission issued successfully', updatedCount });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
