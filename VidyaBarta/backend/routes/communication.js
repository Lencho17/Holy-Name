const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const supabase = require('../config/supabase');
const mailer = require('../utils/mailer');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { getEquivalentClasses } = require('../utils/classMapping');

const EMAIL_BATCH_SIZE = 5;

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

const normalizePhoneDigits = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
};

const extractClassFromLegacyAudience = (audience) => {
  const m = String(audience || '').match(/^Class\s+([A-Za-z0-9-]+)\s+Parents$/i);
  return m ? m[1] : null;
};

const resolveSchoolContext = async (req) => {
  let schoolId = await resolveSchoolIdFromAuth(req, supabase);
  let school = null;

  if (schoolId) {
    const { data } = await supabase
      .from('schools')
      .select('id, name, email, phone')
      .eq('id', schoolId)
      .maybeSingle();
    school = data || { id: schoolId, name: 'School Administration' };
  } else {
    const { data } = await supabase
      .from('schools')
      .select('id, name, email, phone')
      .ilike('name', '%Holy Name%')
      .limit(1)
      .maybeSingle();
    if (data) {
      school = data;
      schoolId = data.id;
    } else {
      const { data: first } = await supabase.from('schools').select('id, name, email, phone').limit(1).maybeSingle();
      if (first) {
        school = first;
        schoolId = first.id;
      }
    }
  }

  return { schoolId, school: school || { id: schoolId, name: 'VidyaBarta School' } };
};

const resolveAudienceRecipients = async ({ schoolId, audience, classLevel }) => {
  const normalizedAudience = String(audience || 'All Parents').trim();
  const inferredClass = classLevel || extractClassFromLegacyAudience(normalizedAudience);

  let rawRecipients = [];

  if (normalizedAudience === 'All Teaching Staff' || normalizedAudience === 'All Non-Teaching Staff') {
    const { data: staffRows, error } = await supabase
      .from('staff')
      .select('id, name, email, phone, role, job_profile, is_approved')
      .order('name', { ascending: true });

    if (error) throw error;

    const wantTeaching = normalizedAudience === 'All Teaching Staff';
    rawRecipients = (staffRows || [])
      .filter((s) => s.is_approved !== false)
      .filter((s) => {
        const text = `${s.role || ''} ${s.job_profile || ''}`.toLowerCase();
        const isTeaching = text.includes('teach') || text.includes('faculty') || text.includes('principal') || !text.includes('non-teaching');
        return wantTeaching ? isTeaching : !isTeaching;
      })
      .map((s) => ({
        id: s.id,
        name: s.name || 'Staff Member',
        subtitle: s.role || 'Staff',
        email: isValidEmail(s.email) ? String(s.email).trim() : null,
        phone: normalizePhoneDigits(s.phone),
      }));
  } else {
    // Student / Parent audiences (tenant scoped)
    let studentQuery = supabase
      .from('students')
      .select('id, student_name, admission_id, grade, section, guardian_name, contact_number, guardian_phone, alternate_mobile, email, enrollment_status, school_id')
      .order('student_name', { ascending: true });

    if (schoolId) {
      studentQuery = studentQuery.eq('school_id', schoolId);
    }

    const { data: allStudents, error: stuErr } = await studentQuery;
    if (stuErr) throw stuErr;

    let candidateStudents = (allStudents || []).filter(
      (s) => !s.enrollment_status || String(s.enrollment_status).toLowerCase() === 'active'
    );

    if (normalizedAudience === 'Class Parents' || inferredClass) {
      const targetClass = inferredClass || classLevel;
      if (targetClass) {
        const equiv = new Set(getEquivalentClasses(targetClass).map((c) => c.toUpperCase()));
        candidateStudents = candidateStudents.filter((s) => equiv.has(String(s.grade || '').trim().toUpperCase()));
      }
    } else if (normalizedAudience === 'Fee Defaulters') {
      let profileQuery = supabase
        .from('student_fee_profiles')
        .select('student_id, total_pending, total_fines_due');
      if (schoolId) profileQuery = profileQuery.eq('school_id', schoolId);
      const { data: feeProfiles } = await profileQuery;

      const defaulterIds = new Set(
        (feeProfiles || [])
          .filter((fp) => Number(fp.total_pending || 0) > 0 || Number(fp.total_fines_due || 0) > 0)
          .map((fp) => fp.student_id)
      );

      if (defaulterIds.size === 0) {
        const { data: unpaidRecords } = await supabase
          .from('fee_records')
          .select('student_id, amount_due, amount_paid, status');
        (unpaidRecords || []).forEach((r) => {
          if (Number(r.amount_due || 0) > Number(r.amount_paid || 0) || String(r.status || '').toLowerCase() === 'pending') {
            defaulterIds.add(r.student_id);
          }
        });
      }

      candidateStudents = candidateStudents.filter((s) => defaulterIds.has(s.id));
    } else if (normalizedAudience === 'Pending UPI Verification') {
      let txQuery = supabase
        .from('transactions')
        .select('student_id, status')
        .eq('status', 'pending');
      if (schoolId) txQuery = txQuery.eq('school_id', schoolId);
      const { data: pendingTx } = await txQuery;
      const pendingIds = new Set((pendingTx || []).map((t) => t.student_id).filter(Boolean));
      candidateStudents = candidateStudents.filter((s) => pendingIds.has(s.id));
    }

    rawRecipients = candidateStudents.map((s) => ({
      id: s.id,
      name: s.guardian_name || s.student_name || 'Parent / Guardian',
      studentName: s.student_name,
      subtitle: `${s.student_name} (${s.grade || 'N/A'}${s.section ? `-${s.section}` : ''})`,
      email: isValidEmail(s.email) ? String(s.email).trim() : null,
      phone: normalizePhoneDigits(s.guardian_phone || s.contact_number || s.alternate_mobile),
    }));
  }

  // Deduplicate cleanly by ID while counting unique emails/phones
  const seen = new Set();
  const recipients = [];
  for (const r of rawRecipients) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    recipients.push(r);
  }

  const withEmail = recipients.filter((r) => Boolean(r.email)).length;
  const withPhone = recipients.filter((r) => Boolean(r.phone)).length;

  return {
    audience: normalizedAudience,
    classLevel: inferredClass || null,
    recipients,
    summary: {
      total: recipients.length,
      withEmail,
      withPhone,
    },
  };
};

// @desc    Get communication logs for current school
// @route   GET /api/communication
// @access  Private (Admin)
router.get('/', protect, async (req, res) => {
  try {
    const { schoolId } = await resolveSchoolContext(req);
    let query = supabase
      .from('communication_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40);

    if (schoolId) {
      query = query.or(`school_id.eq.${schoolId},school_id.is.null`);
    }

    const { data: logs, error } = await query;
    if (error) throw error;
    res.json(logs || []);
  } catch (err) {
    console.error('Error loading communication logs:', err);
    res.status(500).json({ message: 'Server Error loading communication logs' });
  }
});

// @desc    Preview resolved recipient counts and sample contacts before broadcasting
// @route   GET /api/communication/recipients
// @access  Private (Admin)
router.get('/recipients', protect, async (req, res) => {
  try {
    const { schoolId } = await resolveSchoolContext(req);
    const { audience = 'All Parents', classLevel } = req.query;
    const resolved = await resolveAudienceRecipients({ schoolId, audience, classLevel });

    res.json({
      audience: resolved.audience,
      classLevel: resolved.classLevel,
      summary: resolved.summary,
      sample: resolved.recipients.slice(0, 12),
    });
  } catch (err) {
    console.error('Recipient preview error:', err);
    res.status(500).json({ message: err.message || 'Failed to resolve audience recipients' });
  }
});

// @desc    Send / queue a real communication broadcast (Email SMTP / WhatsApp links / SMS batch)
// @route   POST /api/communication
// @access  Private (Admin)
router.post('/', protect, async (req, res) => {
  try {
    const {
      audience = 'All Parents',
      classLevel,
      channel = 'Email',
      subject,
      templateKey,
      message,
      alsoSendEmail = false,
    } = req.body;

    if (!message || !String(message).trim()) {
      return res.status(400).json({ message: 'Message content cannot be empty' });
    }

    const { schoolId, school } = await resolveSchoolContext(req);
    const resolved = await resolveAudienceRecipients({ schoolId, audience, classLevel });
    const recipients = resolved.recipients;

    const cleanMessage = String(message).trim();
    const effectiveSubject = (subject && String(subject).trim()) || `${school.name || 'School'} Notice — ${resolved.audience}`;
    const shouldDispatchEmail = channel === 'Email' || Boolean(alsoSendEmail);

    let deliveredEmails = 0;
    let failedEmails = 0;
    let skippedNoEmail = 0;
    const emailErrors = [];

    if (shouldDispatchEmail) {
      const emailTargets = recipients.filter((r) => r.email);
      skippedNoEmail = recipients.length - emailTargets.length;

      const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: #1e3a8a; color: #ffffff; padding: 18px 24px;">
            <h2 style="margin: 0; font-size: 18px;">${escapeHtml(school.name || 'School Administration')}</h2>
            <p style="margin: 4px 0 0; font-size: 12px; opacity: 0.85;">Official Communication • ${escapeHtml(resolved.audience)}</p>
          </div>
          <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6; white-space: pre-line;">
            ${escapeHtml(cleanMessage)}
          </div>
          <div style="background: #f8fafc; padding: 12px 24px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b;">
            Sent via ${escapeHtml(school.name || 'VidyaBarta')} Administration Portal
          </div>
        </div>
      `;

      for (let i = 0; i < emailTargets.length; i += EMAIL_BATCH_SIZE) {
        const batch = emailTargets.slice(i, i + EMAIL_BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map((recipient) =>
            mailer.sendEmail({
              from: `"${school.name || 'School Admin'}" <${process.env.EMAIL_USER}>`,
              to: recipient.email,
              subject: effectiveSubject,
              text: cleanMessage,
              html: htmlBody,
            })
          )
        );
        results.forEach((result, idx) => {
          if (result.status === 'fulfilled') {
            deliveredEmails += 1;
          } else {
            failedEmails += 1;
            if (emailErrors.length < 5) {
              emailErrors.push({ email: batch[idx].email, error: result.reason?.message || 'Send failed' });
            }
          }
        });
      }
    }

    const whatsappRecipients = recipients
      .filter((r) => r.phone)
      .slice(0, 100)
      .map((r) => ({
        id: r.id,
        name: r.name,
        subtitle: r.subtitle,
        phone: r.phone,
        waUrl: `https://wa.me/${r.phone}?text=${encodeURIComponent(cleanMessage)}`,
      }));

    let logStatus = 'sent';
    if (recipients.length === 0) {
      logStatus = 'no_recipients';
    } else if (channel === 'Email') {
      logStatus = deliveredEmails > 0 ? (failedEmails > 0 ? 'partial' : 'sent') : 'failed';
    } else if (channel === 'WhatsApp' || channel === 'SMS') {
      logStatus = shouldDispatchEmail && deliveredEmails > 0 ? 'sent' : 'queued_links';
    }

    const deliveredCount = channel === 'Email' ? deliveredEmails : (shouldDispatchEmail ? deliveredEmails : whatsappRecipients.length);
    const failedCount = shouldDispatchEmail ? failedEmails : 0;

    const fullPayload = {
      school_id: schoolId || null,
      audience: resolved.classLevel ? `${resolved.audience} (${resolved.classLevel})` : resolved.audience,
      channel,
      subject: effectiveSubject,
      template_key: templateKey || null,
      message: cleanMessage,
      sent_by: /^[0-9a-f-]{36}$/i.test(String(req.user?.id || '')) ? req.user.id : null,
      status: logStatus,
      recipient_count: recipients.length,
      delivered_count: deliveredCount,
      failed_count: failedCount,
      delivery_details: {
        summary: resolved.summary,
        alsoSendEmail: Boolean(alsoSendEmail),
        deliveredEmails,
        failedEmails,
        skippedNoEmail,
        emailErrors,
      },
    };

    let { data: logRow, error: insertErr } = await supabase
      .from('communication_logs')
      .insert([fullPayload])
      .select()
      .single();

    if (insertErr && /column/i.test(insertErr.message || '')) {
      // Compatibility fallback if running against unmigrated schema
      const fallbackRes = await supabase
        .from('communication_logs')
        .insert([{
          audience: fullPayload.audience,
          channel: fullPayload.channel,
          message: fullPayload.message,
          sent_by: fullPayload.sent_by,
          status: fullPayload.status,
        }])
        .select()
        .single();
      logRow = fallbackRes.data;
      insertErr = fallbackRes.error;
    }

    if (insertErr) throw insertErr;

    res.status(201).json({
      log: logRow,
      delivery: {
        audience: resolved.audience,
        channel,
        status: logStatus,
        summary: resolved.summary,
        deliveredEmails,
        failedEmails,
        skippedNoEmail,
        emailErrors,
        whatsappLinks: channel === 'WhatsApp' ? whatsappRecipients : [],
        smsCount: channel === 'SMS' ? resolved.summary.withPhone : 0,
      },
    });
  } catch (err) {
    console.error('Communication dispatch error:', err);
    res.status(500).json({ message: err.message || 'Server Error dispatching broadcast' });
  }
});

module.exports = router;
