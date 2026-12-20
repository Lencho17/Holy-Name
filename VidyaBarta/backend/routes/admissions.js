const express = require('express');
const supabase = require('../config/supabase');
const { protect } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { sanitizeFilterValue } = require('../utils/sanitizeFilter');
const { submissionLimiter } = require('../middleware/rateLimiters');
const { transporter } = require('../utils/mailer');
const { upload, uploadToCloudinary } = require('../middleware/upload');
const { cleanUtr, calculate48HourSLA } = require('../utils/bankStatementReconciler');
const { createCentralStudent } = require('../services/centralStudentService');

const router = express.Router();

function calculateNextGrade(currentGrade) {
  if (!currentGrade) return currentGrade;
  const grades = ["NURSERY", "LKG", "UKG", "CLASS I", "CLASS II", "CLASS III", "CLASS IV", "CLASS V", "CLASS VI", "CLASS VII", "CLASS VIII", "CLASS IX", "CLASS X", "CLASS XI", "CLASS XII"];
  
  let upper = currentGrade.toUpperCase();
  let stripped = upper.replace('CLASS', '').trim();
  
  let parts = stripped.split(' ');
  let base = parts[0];
  let section = parts.slice(1).join(' ');

  let index = -1;
  for (let i = 0; i < grades.length; i++) {
    let gBase = grades[i].replace('CLASS ', '');
    if (base === gBase) {
      index = i;
      break;
    }
  }

  if (index !== -1 && index < grades.length - 1) {
    let nextGrade = grades[index + 1];
    return section ? `${nextGrade} ${section}` : nextGrade;
  }
  return currentGrade;
}

const sendSubmissionEmail = async (admissionData) => {
  try {
    const { data: settings } = await supabase.from('site_settings').select('notification_email').single();
    const receiverEmail = settings?.notification_email || process.env.EMAIL_RECEIVER || 'office@lenchosolutions.com';

    const mailOptions = {
      from: `"Holy Name School System" <${process.env.EMAIL_USER}>`,
      to: receiverEmail,
      subject: 'New Student Admission Application - Holy Name School',
      html: `
        <h2>New Admission Application Received</h2>
        <p><strong>Reference Number:</strong> ${admissionData.reference_number}</p>
        <p><strong>Student Name:</strong> ${admissionData.student_name}</p>
        <p><strong>Class:</strong> ${admissionData.grade_applied}</p>
        <p><strong>Guardian Name:</strong> ${admissionData.guardian_name}</p>
        <p><strong>Contact Email:</strong> ${admissionData.email}</p>
        <p><strong>Phone:</strong> ${admissionData.contact_number}</p>
        <p>You can view the full application in the Admin Panel.</p>
        <p><a href="${process.env.CLIENT_URL}/admin">Go to Admin Dashboard</a></p>
      `,
    };
    await transporter.sendMail(mailOptions);
  } catch (err) {
    console.error('Failed to send admission alert email:', err.message);
  }
};

const sendApplicantConfirmationEmail = async (admissionData) => {
  try {
    const { data: settings } = await supabase.from('site_settings').select('school_name, school_logo, school_tagline').single();
    const schoolLogo = settings?.school_logo || 'https://holynamehsschool.in/logo.png';
    const schoolName = settings?.school_name || 'Holy Name High School';
    const schoolTagline = settings?.school_tagline || 'Excellence in Education';

    const mailOptions = {
      from: `"${schoolName}" <${process.env.EMAIL_USER}>`,
      to: admissionData.email,
      subject: `Admission Application Received: ${admissionData.reference_number}`,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #444; max-width: 600px; margin: auto; border: 1px solid #1e3a8a; padding: 0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
          <div style="background-color: #1e3a8a; color: white; padding: 30px; text-align: center;">
            ${schoolLogo ? `<img src="${schoolLogo}" alt="${schoolName}" style="max-height: 80px; margin-bottom: 15px; border-radius: 8px;">` : ''}
            <h1 style="margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 1px;">${schoolName}</h1>
            <p style="margin: 5px 0 0 0; opacity: 0.9; font-style: italic;">${schoolTagline}</p>
          </div>
          
          <div style="padding: 30px; background-color: white;">
            <h2 style="color: #1e3a8a; margin-top: 0;">Application Received!</h2>
            <p>Dear Parent/Guardian of <strong>${admissionData.student_name}</strong>,</p>
            <p>We are pleased to inform you that we have successfully received your admission application for <strong>${admissionData.grade_applied?.toUpperCase()}</strong> at ${schoolName}.</p>
            
            <div style="background-color: #eff6ff; border: 1px dashed #3b82f6; padding: 20px; margin: 25px 0; text-align: center; border-radius: 10px;">
              <p style="margin: 0; font-size: 14px; text-transform: uppercase; color: #1e40af; font-weight: bold; letter-spacing: 1px;">Application Reference Number</p>
              <p style="margin: 10px 0 0 0; font-size: 32px; color: #1e3a8a; font-weight: 900; font-family: 'Courier New', Courier, monospace;">${admissionData.reference_number}</p>
            </div>

            <h3 style="color: #1e3a8a; border-bottom: 2px solid #f1f5f9; padding-bottom: 10px;">Next Steps:</h3>
            <ul style="padding-left: 20px;">
              <li style="margin-bottom: 10px;">Our admissions team will review the submitted documents.</li>
              <li style="margin-bottom: 10px;">You will receive a notification regarding the entrance test/interview date via email or phone.</li>
              <li>Please keep a printed copy of your acknowledgement receipt for future verification.</li>
            </ul>
            
            <p style="margin-top: 30px;">Warm regards,<br/><strong>Admissions Office</strong><br/>${schoolName}</p>
          </div>
          
          <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #f1f5f9;">
            <p style="font-size: 12px; color: #64748b; margin: 0;">
              This is an automated message. Please do not reply to this email.<br/>
              &copy; ${new Date().getFullYear()} ${schoolName}, Sivasagar.
            </p>
          </div>
        </div>
      `,
    };
    await transporter.sendMail(mailOptions);
  } catch (err) {
    console.error('Failed to send admission confirmation email:', err.message);
  }
};

const sendStatusUpdateEmail = async (admissionData, newStatus) => {
  try {
    const { data: settings } = await supabase.from('site_settings').select('school_name, school_logo, school_tagline').single();
    const schoolLogo = settings?.school_logo || 'https://holynamehsschool.in/logo.png';
    const schoolName = settings?.school_name || 'Holy Name High School';
    const schoolTagline = settings?.school_tagline || 'Excellence in Education';

    const statusLabels = {
      'entrance-exam': 'Entrance Exam Scheduled',
      'interview': 'Interview Scheduled',
      'accepted': 'Application Accepted',
      'rejected': 'Application Update'
    };

    const statusMessages = {
      'entrance-exam': `We are pleased to inform you that your application has been shortlisted for the <strong>Entrance Examination</strong>. Our office will contact you shortly with the date, time, and venue details.`,
      'interview': `Congratulations! Your ward has cleared the initial assessment and is now invited for a <strong>Personal Interview</strong>. Please ensure both parents attend along with the student and all original documents.`,
      'accepted': `We are delighted to welcome you to the ${schoolName} family! Your admission application has been <strong>Accepted</strong>. Please visit the school office within the next 3 working days to complete the enrollment formalities and fee payment.`,
      'rejected': `Thank you for your interest in ${schoolName}. After careful review, we regret to inform you that we are unable to offer admission at this time. We wish you the very best in your future academic endeavors.`
    };

    const mailOptions = {
      from: `"${schoolName} Admissions" <${process.env.EMAIL_USER}>`,
      to: admissionData.email,
      subject: `Application Update: ${admissionData.reference_number} - ${statusLabels[newStatus] || 'Holy Name School'}`,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #444; max-width: 600px; margin: auto; border: 1px solid #1e3a8a; padding: 0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
          <div style="background-color: #1e3a8a; color: white; padding: 30px; text-align: center;">
            ${schoolLogo ? `<img src="${schoolLogo}" alt="${schoolName}" style="max-height: 80px; margin-bottom: 15px; border-radius: 8px;">` : ''}
            <h1 style="margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 1px;">${schoolName}</h1>
            <p style="margin: 5px 0 0 0; opacity: 0.9; font-style: italic;">${schoolTagline}</p>
          </div>
          
          <div style="padding: 30px; background-color: white;">
            <h2 style="color: #1e3a8a; margin-top: 0; border-bottom: 2px solid #f1f5f9; padding-bottom: 10px;">Application Status Updated</h2>
            <p>Dear Parent/Guardian of <strong>${admissionData.student_name}</strong>,</p>
            <p>This is to inform you that there has been an update to your admission application (Ref: <strong>${admissionData.reference_number}</strong>).</p>
            
            <div style="background-color: #f8fafc; border-left: 4px solid #1e3a8a; padding: 20px; margin: 25px 0; border-radius: 0 10px 10px 0;">
              <p style="margin: 0; font-weight: bold; color: #1e3a8a; text-transform: uppercase; font-size: 12px; letter-spacing: 1px;">Current Status:</p>
              <p style="margin: 5px 0 10px 0; font-size: 20px; font-weight: 800; color: #111;">${statusLabels[newStatus]?.toUpperCase() || newStatus.toUpperCase()}</p>
              <p style="margin: 0; font-size: 15px; color: #4b5563;">${statusMessages[newStatus] || 'Your application is currently being processed.'}</p>
              
              ${admissionData.status_date ? `
                <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #e5e7eb;">
                  <p style="margin: 0; font-weight: bold; color: #1e3a8a; text-transform: uppercase; font-size: 11px;">Scheduled Date & Time:</p>
                  <p style="margin: 5px 0 0 0; font-size: 16px; font-weight: 700;">${admissionData.status_date}</p>
                </div>
              ` : ''}

              ${admissionData.status_remark ? `
                <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #e5e7eb;">
                  <p style="margin: 0; font-weight: bold; color: #1e3a8a; text-transform: uppercase; font-size: 11px;">Note / Remark:</p>
                  <p style="margin: 5px 0 0 0; font-size: 15px; color: #4b5563; font-style: italic;">"${admissionData.status_remark}"</p>
                </div>
              ` : ''}
            </div>

            <p>Sincerely,<br/><strong>Admissions Department</strong><br/>${schoolName}</p>
          </div>
          
          <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #f1f5f9;">
            <p style="font-size: 12px; color: #64748b; margin: 0;">
              &copy; ${new Date().getFullYear()} ${schoolName}, Sivasagar. All rights reserved.
            </p>
          </div>
        </div>
      `,
    };
    await transporter.sendMail(mailOptions);
  } catch (err) {
    console.error('Failed to send status update email:', err.message);
  }
};

// --- Prospectus / Lead Gen Routes ---

// GET /api/admissions/prospectus/leads — protected, list all prospectus downloads
router.get('/prospectus/leads', protect, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('prospectus_downloads')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// POST /api/admissions/prospectus — public, submit lead and generate payment order
router.post('/prospectus', async (req, res) => {
  try {
    const { student_name, email, phone, address } = req.body;
    if (!student_name || !email || !phone) {
      return res.status(400).json({ message: 'Name, email, and phone are required.' });
    }

    const refNum = `PR-${new Date().getFullYear()}-${require('crypto').randomBytes(3).toString('hex').toUpperCase()}`;

    const { data, error } = await supabase
      .from('prospectus_downloads')
      .insert([{
        reference_number: refNum,
        student_name,
        email,
        phone,
        address,
        payment_status: 'Pending'
      }])
      .select()
      .single();

    if (error) throw error;

    // Simulate Razorpay or return mock order
    // In a real scenario, instantiate Razorpay here if process.env.RAZORPAY_KEY_ID exists
    res.status(201).json({ lead: data, refNum, mockPaymentRequired: true });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// POST /api/admissions/prospectus/verify — public, verify payment
router.post('/prospectus/verify', async (req, res) => {
  try {
    const { refNum } = req.body;
    // Mocking success verification
    await supabase.from('prospectus_downloads').update({ payment_status: 'Paid' }).eq('reference_number', refNum);
    res.json({ success: true, message: 'Payment simulated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// --- Admission Routes ---

// GET /api/admissions/export — protected, export applications to XLS (supports class & status filters)
router.get('/export', protect, async (req, res) => {
  try {
    const { class: classFilter, status: statusFilter } = req.query;
    let query = supabase.from('admissions').select('*');

    if (classFilter && classFilter !== 'All') {
      query = query.ilike('grade_applied', `${classFilter}%`);
    }
    if (statusFilter && statusFilter !== 'All') {
      query = query.eq('status', statusFilter);
    }

    const { data: applications, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;
    
    const classLabel = classFilter && classFilter !== 'All' ? `_${classFilter}` : '_ALL';
    const statusLabel = statusFilter && statusFilter !== 'All' ? `_${statusFilter}` : '';
    const fileName = `admissions${classLabel}${statusLabel}_${new Date().toISOString().split('T')[0]}.xls`;

    // Create HTML Table for Excel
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
            <th>Reference Number</th>
            <th>Student Name</th>
            <th>Date of Birth</th>
            <th>Class Applied</th>
            <th>Gender</th>
            <th>Religion</th>
            <th>Caste</th>
            <th>Previous School</th>
            <th>Prev Marks Obtained</th>
            <th>Last Attended Exam</th>
            <th>Prev Percentage</th>
            <th>Father Name</th>
            <th>Father Occupation</th>
            <th>Mother Name</th>
            <th>Mother Occupation</th>
            <th>Guardian Name</th>
            <th>Contact Number</th>
            <th>Email</th>
            <th>Address</th>
            <th>PO</th>
            <th>PS</th>
            <th>Pincode</th>
            <th>Aadhar Number</th>
            <th>PEN Number</th>
            <th>Stream</th>
            <th>Elective Subjects</th>
            <th>MIL</th>
            <th>DARPAN ID</th>
            <th>Board Marks</th>
            <th>Board Percentage</th>
            <th>Board Division</th>
            <th>NCC Interest</th>
            <th>Sports Active</th>
            <th>Sports Type</th>
            <th>Status</th>
            <th>Application Date</th>
          </tr>
    `;

    applications.forEach(a => {
      html += `
        <tr>
          <td class="text">${a.reference_number || ''}</td>
          <td>${a.student_name || ''}</td>
          <td>${a.date_of_birth || ''}</td>
          <td>${(a.grade_applied || '').toUpperCase()}</td>
          <td>${a.gender || ''}</td>
          <td>${a.religion || ''}</td>
          <td>${a.caste || ''}</td>
          <td>${a.previous_school || ''}</td>
          <td>${a.prev_marks_obtained || ''}</td>
          <td>${a.last_attended_exam || ''}</td>
          <td>${a.prev_percentage || ''}</td>
          <td>${a.father_name || ''}</td>
          <td>${a.father_occupation || ''}</td>
          <td>${a.mother_name || ''}</td>
          <td>${a.mother_occupation || ''}</td>
          <td>${a.guardian_name || ''}</td>
          <td class="text">${a.contact_number || ''}</td>
          <td>${a.email || ''}</td>
          <td>${a.address || ''}</td>
          <td>${a.po || ''}</td>
          <td>${a.ps || ''}</td>
          <td class="text">${a.pincode || ''}</td>
          <td class="text">${a.aadhar_number || ''}</td>
          <td class="text">${a.pen_number || ''}</td>
          <td>${a.stream || ''}</td>
          <td>${(a.selected_subjects || []).join(', ')}</td>
          <td>${a.mil || ''}</td>
          <td class="text">${a.darpan_id || ''}</td>
          <td>${a.board_marks || ''}</td>
          <td>${a.board_percentage || ''}</td>
          <td>${a.board_division || ''}</td>
          <td>${a.ncc_interest ? 'Yes' : 'No'}</td>
          <td>${a.sports_active ? 'Yes' : 'No'}</td>
          <td>${a.sports_type || ''}</td>
          <td>${a.status || ''}</td>
          <td>${a.created_at ? new Date(a.created_at).toLocaleDateString() : ''}</td>
        </tr>
      `;
    });

    html += `</table></body></html>`;

    res.set('Content-Type', 'application/vnd.ms-excel');
    res.set('Content-Disposition', `attachment; filename=${fileName}`);
    res.send(html);
  } catch (error) {
    console.error('Export Admissions Error:', error.message);
    res.status(500).json({ message: 'Failed to export admissions', error: error.message });
  }
});

// GET /api/admissions/status — public, check application status
router.get('/status', async (req, res) => {
  try {
    const { q, school_id } = req.query;
    if (!q) return res.status(400).json({ message: 'Query parameter required' });
    const safeQUpper = sanitizeFilterValue(q).toUpperCase();
    const safeQLower = sanitizeFilterValue(q).toLowerCase();

    let applicationData = null;

    // First, check if it's an existing student (could be doing readmission)
    const { data: student, error: studentError } = await supabase
      .from('students')
      .select('*')
      .or(`admission_id.eq."${safeQUpper}",email.eq."${safeQLower}"`)
      .maybeSingle();

    if (student && student.readmission_deadline) {
      // It's a readmission. Use the student record as the application source of truth.
      applicationData = {
        reference_number: student.admission_id,
        student_name: student.student_name,
        email: student.email,
        contact_number: student.contact_number,
        grade_applied: calculateNextGrade(student.grade),
        date_of_birth: student.date_of_birth,
        gender: student.gender,
        father_name: student.father_name || student.guardian_name,
        school_id: student.school_id,
        is_readmission: true
      };
    } else {
      // Not a readmission. Check the admissions table for a regular application.
      const { data: application, error: appError } = await supabase
        .from('admissions')
        .select('*')
        .or(`reference_number.eq."${safeQUpper}",email.eq."${safeQLower}"`)
        .maybeSingle();

      if (appError || !application) {
        // Not in admissions. Is it a legacy student paying their very first admission fee?
        if (student) {
          applicationData = {
            reference_number: student.admission_id,
            student_name: student.student_name,
            email: student.email,
            contact_number: student.contact_number,
            grade_applied: student.grade,
            date_of_birth: student.date_of_birth,
            gender: student.gender,
            father_name: student.father_name || student.guardian_name,
            school_id: student.school_id,
            is_readmission: false
          };
        } else {
          return res.status(404).json({ message: 'No application found with these details.' });
        }
      } else {
        applicationData = application;
      }
    }

    // Fetch dynamic admission fee and Q1 fee from fee_structures
    let admissionFee = null;
    let q1Fee = 0;
    
    let targetSchoolId = applicationData.school_id || school_id;

    if (targetSchoolId && applicationData.grade_applied) {
      let classLevel = applicationData.grade_applied.replace(/class\s+/i, '').trim().toUpperCase();
      
      const romanToArabic = { 'I': '1', 'II': '2', 'III': '3', 'IV': '4', 'V': '5', 'VI': '6', 'VII': '7', 'VIII': '8', 'IX': '9', 'X': '10', 'XI': '11', 'XII': '12' };
      const arabicToRoman = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V', '6': 'VI', '7': 'VII', '8': 'VIII', '9': 'IX', '10': 'X', '11': 'XI', '12': 'XII' };
      
      let altClassLevel = classLevel;
      if (romanToArabic[classLevel]) altClassLevel = romanToArabic[classLevel];
      else if (arabicToRoman[classLevel]) altClassLevel = arabicToRoman[classLevel];

      const { data: feeStructure } = await supabase
        .from('fee_structures')
        .select('admission_fee, base_tuition_fee')
        .eq('school_id', targetSchoolId)
        .or(`class_level.eq."${classLevel}",class_level.eq."${altClassLevel}"`)
        .maybeSingle();
      
      if (feeStructure) {
        if (feeStructure.admission_fee) admissionFee = feeStructure.admission_fee;
        if (feeStructure.base_tuition_fee) q1Fee = parseFloat(feeStructure.base_tuition_fee) / 4;
      }
    }

    // Apply 100% discount to Admission Fee if prospectus code was used
    if (applicationData.prospectus_code) {
      admissionFee = 0;
    }

    if (applicationData.is_readmission) {
      admissionFee = 0;
    }

    // Also check if an admission transaction exists in transactions table
    let latestTx = null;
    try {
      const refToSearch = sanitizeFilterValue(applicationData.reference_number || q.trim());
      const safeUpiTx = sanitizeFilterValue(applicationData.upi_transaction_id || 'NONE') || 'NONE';
      const { data: txData } = await supabase
        .from('transactions')
        .select('*')
        .or(`fee_record_id.eq.ADMISSION-${refToSearch},sbi_reference_id.eq.${safeUpiTx}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      latestTx = txData;
    } catch (e) {
      console.warn('Could not query transactions for admission:', e.message);
    }

    const isVerified = latestTx 
      ? ['Success', 'completed', 'Verified'].includes(latestTx.status) 
      : (applicationData.payment_status === 'paid' || (student && student.admission_fee_paid));
    const isPending = latestTx 
      ? ['pending', 'Pending', 'pending_verification'].includes(latestTx.status) 
      : (applicationData.payment_status === 'pending');

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ 
      ...applicationData, 
      dynamic_admission_fee: admissionFee, 
      dynamic_q1_fee: 0,
      transaction: latestTx,
      is_paid: Boolean(isVerified),
      is_pending: Boolean(isPending),
      payment_status: isVerified ? 'Paid' : isPending ? 'Pending' : (latestTx?.status === 'rejected' ? 'Rejected' : 'Unpaid'),
      sla: (isPending && latestTx?.created_at) ? calculate48HourSLA(latestTx.created_at) : null
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ============================================
// SHARED: Build the database record from input
// ============================================
const buildAdmissionRecord = (input, filesData = {}) => {
  return {
    reference_number: `HNS-${new Date().getFullYear()}-${require('crypto').randomBytes(3).toString('hex').toUpperCase()}`,
    student_name: (input.studentName || '').toUpperCase().trim(),
    date_of_birth: input.dateOfBirth,
    place_of_birth: (input.placeOfBirth || '').toUpperCase().trim(),
    gender: (input.gender || '').toUpperCase(),
    religion: (input.religion || '').toUpperCase().trim(),
    blood_group: (input.bloodGroup || '').toUpperCase().trim(),
    caste: (input.caste || '').toUpperCase().trim(),
    previous_school: (input.previousSchool || '').toUpperCase().trim(),
    prev_marks_obtained: input.prevMarksObtained,
    last_attended_exam: (input.lastAttendedExam || '').toUpperCase().trim(),
    prev_percentage: input.prevPercentage,
    father_name: (input.fatherName || '').toUpperCase().trim(),
    father_occupation: (input.fatherOccupation || '').toUpperCase().trim(),
    mother_name: (input.motherName || '').toUpperCase().trim(),
    mother_occupation: (input.motherOccupation || '').toUpperCase().trim(),
    guardian_name: (input.guardianName || '').toUpperCase().trim(),
    relationship: (input.relationship || '').toUpperCase().trim(),
    contact_number: input.contactNumber,
    email: (input.email || '').toLowerCase().trim(),
    address: (input.address || '').toUpperCase().trim(),
    po: (input.po || '').toUpperCase().trim(),
    ps: (input.ps || '').toUpperCase().trim(),
    pincode: input.pincode,
    aadhar_number: input.AadhaarNumber || input.aadharNumber,
    pen_number: (input.penNumber || '').toUpperCase().trim(),
    grade_applied: (input.gradeApplied || '').toUpperCase(),
    stream: (input.stream || '').toUpperCase(),
    elective: (input.elective || '').toUpperCase(),
    selected_subjects: Array.isArray(input.selectedSubjects)
      ? input.selectedSubjects.map(s => s.toUpperCase())
      : input.selectedSubjects,
    mil: (input.mil || '').toUpperCase(),
    darpan_id: (input.darpanId || '').toUpperCase().trim(),
    board_marks: input.boardMarks,
    board_percentage: input.boardPercentage,
    board_division: (input.boardDivision || '').toUpperCase().trim(),
    ncc_interest: input.nccInterest === 'true' || input.nccInterest === true,
    sports_active: input.sportsActive === 'true' || input.sportsActive === true,
    sports_type: (input.sportsType || '').toUpperCase().trim(),
    upi_transaction_id: (input.upiTransactionId || '').toUpperCase().trim(),
    status: 'pending',
    school_id: input.schoolId || null,
    prospectus_code: input.prospectusCode || null,
    // Merge file URLs (from either multipart or direct-upload)
    ...filesData
  };
};

// Validate required admission fields
const validateAdmissionInput = (input) => {
  const missingFields = [];
  if (!input.studentName) missingFields.push('studentName');
  if (!input.dateOfBirth) missingFields.push('dateOfBirth');
  if (!input.gender) missingFields.push('gender');
  if (!input.gradeApplied) missingFields.push('gradeApplied');
  if (!input.contactNumber) missingFields.push('contactNumber');
  if (!input.email) missingFields.push('email');
  if (!input.address) missingFields.push('address');
  return missingFields;
};

// POST /api/admissions — public, submit an application
// Supports TWO modes:
//   1. multipart/form-data (legacy) — files uploaded through server → Cloudinary
//   2. application/json (new) — files pre-uploaded to Cloudinary by frontend, URLs sent as JSON
router.post(
  '/',
  submissionLimiter,
  (req, res, next) => {
    // If the request is JSON (direct-upload flow), skip multer entirely
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
      return next();
    }

    // Legacy multipart flow: wrap multer to catch upload errors gracefully
    const uploadFields = upload.fields([
      { name: 'transferCertificate', maxCount: 1 },
      { name: 'marksheet', maxCount: 1 },
      { name: 'AadhaarVidOrReceipt', maxCount: 1 },
      { name: 'studentPhoto', maxCount: 1 },
      { name: 'birthCertificate', maxCount: 1 },
      { name: 'casteCertificate', maxCount: 1 },
      { name: 'paymentReceipt', maxCount: 1 },
      { name: 'admitCard', maxCount: 1 },
      { name: 'registrationCard', maxCount: 1 }
    ]);
    uploadFields(req, res, (err) => {
      if (err) {
        console.error('[Upload Error]:', err.message);
        if (err.name === 'MulterError') {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ message: 'File too large. Please ensure files are under 5MB each.' });
          }
          return res.status(400).json({ message: `File upload error: ${err.message}` });
        }
        return res.status(400).json({ message: `Document upload failed: ${err.message}` });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const input = req.body;

      // Validate required fields
      const missingFields = validateAdmissionInput(input);
      if (missingFields.length > 0) {
        return res.status(400).json({ message: `Missing required fields: ${missingFields.join(', ')}`, fields: missingFields });
      }

      // Validate prospectus code if provided
      if (input.prospectusCode) {
        const { data: prospectusDoc, error: pdError } = await supabase
          .from('prospectus_downloads')
          .select('id, payment_status, is_used')
          .eq('reference_number', input.prospectusCode)
          .maybeSingle();

        if (pdError || !prospectusDoc) {
          return res.status(400).json({ message: 'Invalid prospectus code. Please check your reference number.' });
        }
        if (prospectusDoc.payment_status !== 'Paid') {
          return res.status(400).json({ message: 'The provided prospectus code is not marked as paid.' });
        }
        if (prospectusDoc.is_used) {
          return res.status(400).json({ message: 'This prospectus code has already been used for another application.' });
        }
      }

      // Build file URLs map
      const filesData = {};

      // Check if this is a JSON request with pre-uploaded Cloudinary URLs
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        // Direct-upload flow: extract URLs from the JSON body
        const urlFieldMap = {
          'transferCertificateUrl': 'transfer_certificate',
          'marksheetUrl': 'marksheet',
          'AadhaarVidOrReceiptUrl': 'aadhar_vid_or_receipt',
          'studentPhotoUrl': 'student_photo',
          'birthCertificateUrl': 'birth_certificate',
          'casteCertificateUrl': 'caste_certificate',
          'paymentReceiptUrl': 'payment_receipt',
          'admitCardUrl': 'admit_card',
          'registrationCardUrl': 'registration_card'
        };
        Object.entries(urlFieldMap).forEach(([jsonKey, dbKey]) => {
          if (input[jsonKey]) {
            filesData[dbKey] = input[jsonKey];
          }
        });
      } else if (req.files) {
        // Legacy multipart flow: upload files through server to Cloudinary
        const uploadPromises = Object.keys(req.files).map(async (key) => {
          const file = req.files[key][0];
          const publicUrl = await uploadToCloudinary(file, undefined, 'admissions');
          const mappedKey = {
            'transferCertificate': 'transfer_certificate',
            'marksheet': 'marksheet',
            'AadhaarVidOrReceipt': 'aadhar_vid_or_receipt',
            'studentPhoto': 'student_photo',
            'birthCertificate': 'birth_certificate',
            'casteCertificate': 'caste_certificate',
            'paymentReceipt': 'payment_receipt',
            'admitCard': 'admit_card',
            'registrationCard': 'registration_card'
          }[key] || key;
          filesData[mappedKey] = publicUrl;
        });
        await Promise.all(uploadPromises);
      }

      // Build and insert the record
      const data = buildAdmissionRecord(input, filesData);

      const { data: admission, error: insertError } = await supabase
        .from('admissions')
        .insert(data)
        .select()
        .single();

      if (insertError) {
        console.error('[SUPABASE INSERT ERROR]:', insertError);
        return res.status(500).json({ 
          message: 'Failed to save application to database', 
          error: insertError.message,
          details: insertError.details 
        });
      }

      // Mark prospectus code as used
      if (input.prospectusCode) {
        await supabase
          .from('prospectus_downloads')
          .update({ is_used: true })
          .eq('reference_number', input.prospectusCode);
      }

      // Notifications (fire-and-forget, non-blocking)
      const runNotifications = async () => {
        try {
          await sendSubmissionEmail(admission);
        } catch (e) {
          console.error('Admin notification email failed:', e.message);
        }
        
        try {
          await sendApplicantConfirmationEmail(admission);
        } catch (e) {
          console.error('Applicant confirmation email failed:', e.message);
        }
      };
      
      runNotifications(); // Don't await, respond to user immediately

      res.status(201).json({
        message: 'Application submitted successfully',
        id: admission.id,
        referenceNumber: admission.reference_number
      });
    } catch (error) {
      console.error('CRITICAL Submission Error:', error);
      res.status(500).json({ 
        message: 'An unexpected error occurred during submission', 
        error: error.message 
      });
    }
  }
);

// PATCH /api/admissions/:id/status — protected, update application status
router.patch('/:id/status', protect, async (req, res) => {
  try {
    const { status, statusRemark, statusDate } = req.body;
    const { data: admission, error } = await supabase
      .from('admissions')
      .update({ 
        status, 
        status_remark: statusRemark, 
        status_date: statusDate 
      })
      .eq('id', req.params.id)
      .select()
      .single();

    if (error || !admission) {
      return res.status(404).json({ message: 'Application not found' });
    }

    sendStatusUpdateEmail(admission, status);

    if (status === 'accepted') {
      const { data: existingStudent } = await supabase
        .from('students')
        .select('id')
        .eq('admission_id', admission.reference_number)
        .maybeSingle();

      if (!existingStudent) {
        // Generate a random 8-character password
        const crypto = require('crypto');
        const bcrypt = require('bcryptjs');
        const tempPassword = crypto.randomBytes(4).toString('hex').toLowerCase();
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(tempPassword, salt);

        // ---------------- Section Assignment Logic ----------------
        let assignedSection = null;
        if (admission.school_id && admission.grade_applied) {
          try {
            // Normalize class_level to match school_class_configs
            let classLevel = admission.grade_applied.replace(/class\s+/i, '').trim().toUpperCase();
            const romanToArabic = { 'I': '1', 'II': '2', 'III': '3', 'IV': '4', 'V': '5', 'VI': '6', 'VII': '7', 'VIII': '8', 'IX': '9', 'X': '10', 'XI': '11', 'XII': '12' };
            const arabicToRoman = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V', '6': 'VI', '7': 'VII', '8': 'VIII', '9': 'IX', '10': 'X', '11': 'XI', '12': 'XII' };
            let altClassLevel = classLevel;
            if (romanToArabic[classLevel]) altClassLevel = romanToArabic[classLevel];
            else if (arabicToRoman[classLevel]) altClassLevel = arabicToRoman[classLevel];

            // 1. Fetch class config
            const { data: config } = await supabase
              .from('school_class_configs')
              .select('has_sections, sections_data')
              .eq('school_id', admission.school_id)
              .or(`class_level.eq."${classLevel}",class_level.eq."${altClassLevel}"`)
              .maybeSingle();

            if (config && config.has_sections && Array.isArray(config.sections_data) && config.sections_data.length > 0) {
              // 2. Fetch current active students for this class and school to count section capacities
              const { data: studentsInSection, error: stdErr } = await supabase
                .from('students')
                .select('section')
                .eq('school_id', admission.school_id)
                .eq('grade', admission.grade_applied)
                .eq('enrollment_status', 'active');
                
              if (!stdErr) {
                // Count students per section
                const counts = {};
                studentsInSection.forEach(st => {
                  if (st.section) {
                    counts[st.section] = (counts[st.section] || 0) + 1;
                  }
                });

                // 3. Find first section with available capacity
                for (const sec of config.sections_data) {
                  const currentCount = counts[sec.name] || 0;
                  const capacity = sec.capacity || 0;
                  if (currentCount < capacity) {
                    assignedSection = sec.name;
                    break;
                  }
                }

                // 4. If all are full, spillover to the last section
                if (!assignedSection) {
                  assignedSection = config.sections_data[config.sections_data.length - 1].name;
                }
              }
            }
          } catch (sectionErr) {
            console.error('Error assigning section dynamically:', sectionErr);
            // Continue without section if error
          }
        }
        // ---------------- End Section Assignment ----------------

        try {
          await createCentralStudent(supabase, {
            student_name: admission.student_name,
            date_of_birth: admission.date_of_birth,
            gender: admission.gender,
            grade: admission.grade_applied,
            guardian_name: admission.guardian_name,
            contact_number: admission.contact_number,
            email: admission.email,
            address: admission.address,
            admission_id: admission.reference_number,
            pen_number: admission.pen_number,
            aadhar_number: admission.aadhar_number,
            school_id: admission.school_id || null,
            password: hashedPassword,
            section: assignedSection,
            enrollment_status: 'active',
          }, {
            schoolId: admission.school_id || null,
          });
        } catch (insertError) {
          console.error('Failed to create student record:', insertError);
          return res.status(500).json({ message: 'Failed to create student account during approval.' });
        }

        // Send email with the login credentials + payment instructions
        const { data: siteSettings } = await supabase.from('site_settings').select('school_name, school_logo, school_tagline').single();
        const emailSchoolName = siteSettings?.school_name || 'Our School';
        const emailSchoolLogo = siteSettings?.school_logo || '';
        const emailSchoolTagline = siteSettings?.school_tagline || 'Excellence in Education';
        const portalUrl = 'https://student.vidyabarta.com/login';

        const mailOptions = {
          from: `"${emailSchoolName} Admissions" <${process.env.EMAIL_USER}>`,
          to: admission.email,
          subject: `🎉 Admission Approved! Complete Your Enrollment - ${emailSchoolName}`,
          html: `
            <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #444; max-width: 600px; margin: auto; border: 1px solid #1e3a8a; padding: 0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
              <div style="background-color: #1e3a8a; color: white; padding: 30px; text-align: center;">
                ${emailSchoolLogo ? `<img src="${emailSchoolLogo}" alt="${emailSchoolName}" style="max-height: 80px; margin-bottom: 15px; border-radius: 8px;">` : ''}
                <h1 style="margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 1px;">${emailSchoolName}</h1>
                <p style="margin: 5px 0 0 0; opacity: 0.9; font-style: italic;">${emailSchoolTagline}</p>
              </div>
              
              <div style="padding: 30px; background-color: white;">
                <div style="background-color: #ecfdf5; border: 2px solid #10b981; padding: 20px; border-radius: 10px; text-align: center; margin-bottom: 25px;">
                  <p style="margin: 0; font-size: 28px;">🎉</p>
                  <h2 style="color: #059669; margin: 10px 0 5px 0;">Admission Approved!</h2>
                  <p style="margin: 0; color: #4b5563;">Welcome to the ${emailSchoolName} family</p>
                </div>

                <p>Dear <strong>${admission.student_name}</strong>,</p>
                <p>Congratulations! Your admission application (Ref: <strong>${admission.reference_number}</strong>) for <strong>${(admission.grade_applied || '').toUpperCase()}</strong> has been officially approved.</p>
                
                <h3 style="color: #1e3a8a; border-bottom: 2px solid #f1f5f9; padding-bottom: 10px;">Your Student Portal Login Credentials</h3>
                <div style="background-color: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #1e3a8a;">
                  <p style="margin: 0 0 10px 0;"><strong>Login Email:</strong> <span style="font-family: monospace; font-size: 16px; color: #1e3a8a;">${admission.email}</span></p>
                  <p style="margin: 0;"><strong>Password:</strong> <span style="font-family: monospace; font-size: 16px; color: #1e3a8a;">${tempPassword}</span></p>
                </div>

                <h3 style="color: #1e3a8a; border-bottom: 2px solid #f1f5f9; padding-bottom: 10px;">📋 Steps to Complete Your Enrollment</h3>
                <ol style="padding-left: 20px; line-height: 2;">
                  <li><strong>Log in</strong> to the Student Portal using the credentials above.</li>
                  <li>You will see a <strong>payment banner</strong> prompting you to complete your admission fees.</li>
                  <li>Click <strong>"Continue to Payment"</strong> to review your details and admission kit.</li>
                  <li><strong>Verify</strong> your personal information on the verification screen.</li>
                  <li><strong>Review the Admission Kit</strong> — compulsory items are pre-selected, optional items can be added/removed.</li>
                  <li><strong>Complete the payment</strong> to finalize your enrollment.</li>
                  <li><strong>Download your receipts</strong> (Payment Proof + Kit Invoice) after successful payment.</li>
                </ol>

                <div style="text-align: center; margin: 30px 0;">
                  <a href="${portalUrl}" style="display: inline-block; background-color: #1e3a8a; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">Go to Student Portal →</a>
                </div>

                <div style="background-color: #fefce8; border: 1px solid #fbbf24; padding: 15px; border-radius: 8px; margin-top: 20px;">
                  <p style="margin: 0; font-size: 13px; color: #92400e;"><strong>⚠️ Important:</strong> Please complete the admission fee payment within 7 days to secure your seat. Failure to do so may result in the seat being offered to another applicant.</p>
                </div>

                <p style="margin-top: 30px;">Warm regards,<br/><strong>Admissions Office</strong><br/>${emailSchoolName}</p>
              </div>
              
              <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #f1f5f9;">
                <p style="font-size: 12px; color: #64748b; margin: 0;">
                  This is an automated message. Please do not reply to this email.<br/>
                  &copy; ${new Date().getFullYear()} ${emailSchoolName}. All rights reserved.
                </p>
              </div>
            </div>
          `
        };

        try {
          await transporter.sendMail(mailOptions);
        } catch (err) {
          console.error('Failed to send student credential email:', err.message);
        }
      }
    }
    res.json(admission);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// GET /api/admissions — protected, list all applications
router.get('/', protect, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const skip = (page - 1) * limit;
    const status = req.query.status;
    const search = req.query.search;

    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let query = supabase.from('admissions').select('*', { count: 'exact' });

    if (schoolId) query = query.eq('school_id', schoolId);
    if (status) query = query.eq('status', status);
    if (search) {
      const safeSearch = sanitizeFilterValue(search);
      if (safeSearch) {
        query = query.or(`student_name.ilike.%${safeSearch}%,reference_number.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,contact_number.ilike.%${safeSearch}%`);
      }
    }
    
    const { data: admissions, count, error } = await query
      .order('created_at', { ascending: false })
      .range(skip, skip + limit - 1);

    if (error) throw error;

    // Summary Stats
    let accQ = supabase.from('admissions').select('id', { count: 'exact', head: true }).eq('status', 'accepted');
    let pendQ = supabase.from('admissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (schoolId) {
      accQ = accQ.eq('school_id', schoolId);
      pendQ = pendQ.eq('school_id', schoolId);
    }
    const { count: acceptedCount } = await accQ;
    const { count: pendingCount } = await pendQ;
    
    res.json({
      data: admissions,
      pagination: {
        page,
        limit,
        total: count,
        pages: Math.ceil(count / limit)
      },
      stats: {
        total: count,
        accepted: acceptedCount || 0,
        pending: pendingCount || 0
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// DELETE /api/admissions/bulk — protected, delete multiple applications
router.delete('/bulk', protect, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'No IDs provided' });
    }
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let delQ = supabase.from('admissions').delete().in('id', ids);
    if (schoolId) delQ = delQ.eq('school_id', schoolId);
    const { error } = await delQ;
    if (error) throw error;
    res.json({ message: `${ids.length} applications deleted successfully` });
  } catch (error) {
    res.status(500).json({ message: 'Bulk deletion failed', error: error.message });
  }
});

router.post('/checkout/:refNum', async (req, res) => {
  try {
    const { refNum } = req.params;
    const { 
      purchasedItems, 
      paymentTotal, 
      transactionId, 
      paymentMethod = 'UPI',
      paymentDate 
    } = req.body;

    if (!purchasedItems || typeof paymentTotal === 'undefined') {
      return res.status(400).json({ message: 'purchasedItems and paymentTotal are required.' });
    }

    if (!transactionId || String(transactionId).trim().length < 6) {
      return res.status(400).json({ 
        message: 'A valid Transaction ID / UTR number (at least 6 characters) is required.' 
      });
    }

    const cleanTxId = cleanUtr(transactionId);

    // 1. UNIQUE CHECK: Prevent duplicate transaction ID across database
    const safeCleanTx = sanitizeFilterValue(cleanTxId);
    const safeRawTx = sanitizeFilterValue(transactionId.trim());
    const { data: existingTxns } = await supabase
      .from('transactions')
      .select('id, sbi_reference_id, status')
      .or(`sbi_reference_id.eq.${safeCleanTx},sbi_reference_id.eq.${safeRawTx}`)
      .limit(1);

    if (existingTxns && existingTxns.length > 0) {
      return res.status(400).json({
        message: `This Transaction ID (${transactionId}) has already been recorded in the database. Each payment reference can only be submitted once.`
      });
    }

    // 2. Fetch admission application and/or student
    const { data: adminData } = await supabase
      .from('admissions')
      .select('*')
      .eq('reference_number', refNum)
      .maybeSingle();

    const { data: student } = await supabase
      .from('students')
      .select('*')
      .eq('admission_id', refNum)
      .maybeSingle();

    if (!adminData && !student) {
      return res.status(404).json({ message: 'Admission or Student record not found with reference: ' + refNum });
    }

    const schoolId = adminData?.school_id || student?.school_id || 1;
    const studentId = student?.id || null;
    const studentName = adminData?.student_name || student?.student_name || 'Applicant';
    const gradeApplied = adminData?.grade_applied || student?.grade || 'Admission';
    const contactNumber = adminData?.contact_number || student?.contact_number || '';

    // 3. Record pending transaction in transactions table for bank statement reconciliation
    const { data: newTx, error: txError } = await supabase
      .from('transactions')
      .insert({
        school_id: schoolId,
        student_id: studentId,
        fee_record_id: `ADMISSION-${refNum}`,
        gross_amount: Number(paymentTotal),
        platform_fee_amount: 0,
        transaction_fee_amount: 0,
        net_to_school: Number(paymentTotal),
        status: 'pending',
        payment_method: paymentMethod || 'UPI',
        sbi_reference_id: cleanTxId,
        order_id: cleanTxId,
        sbi_response: {
          fee_type: 'Admission & Kit Fee',
          ref_num: refNum,
          student_name: studentName,
          grade: gradeApplied,
          contact_number: contactNumber,
          purchased_items: purchasedItems,
          payment_date: paymentDate || new Date().toISOString()
        }
      })
      .select()
      .maybeSingle();

    if (txError) {
      console.warn('Warning: Could not insert into transactions table:', txError.message);
    }

    // 4. Update admissions record
    const checkoutData = JSON.stringify({ 
      purchasedItems, 
      paymentTotal, 
      transactionId: cleanTxId,
      submittedAt: new Date().toISOString() 
    });

    if (adminData) {
      await supabase
        .from('admissions')
        .update({
          status_remark: checkoutData,
          upi_transaction_id: cleanTxId,
          payment_status: 'pending'
        })
        .eq('id', adminData.id);
    }

    res.json({ 
      success: true,
      message: 'Admission payment details submitted successfully. Verification will be completed within 48 hours via bank statement reconciliation.', 
      admission: adminData || student, 
      transactionId: cleanTxId,
      transaction: newTx,
      isPending: true
    });
  } catch (error) {
    console.error('Checkout error:', error);
    res.status(500).json({ message: 'Server error during checkout', error: error.message });
  }
});

// DELETE /api/admissions/:id — protected, delete application
router.delete('/:id', protect, async (req, res) => {
  try {
    const { error } = await supabase.from('admissions').delete().eq('id', req.params.id);
    if (error) {
      return res.status(404).json({ message: 'Application not found' });
    }
    res.json({ message: 'Application deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
