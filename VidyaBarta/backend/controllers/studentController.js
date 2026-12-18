const supabase = require('../config/supabase');
const {
  listCentralStudents,
  computeCentralStudentStats,
  getCentralStudentById,
  createCentralStudent,
  updateCentralStudent,
  issueCentralReadmissionCampaign,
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

// @desc    Update student profile across Common, Academic, and Fee databases
// @route   PUT /api/students/:id
// @access  Private (Admin)
exports.updateStudent = async (req, res) => {
  try {
    const unified = await updateCentralStudent(supabase, req.params.id, req.body, {
      schoolId: req.user?.school_id,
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

    const payload = {
      ...req.body,
      student_name: (req.body.name || req.body.studentName || req.body.student_name || '').trim(),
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
    });

    res.status(201).json({
      ...unified.merged,
      common: unified.common,
      academic: unified.academic,
      fees: unified.fees,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Update student enrollment status
// @route   PUT /api/students/:id/status
// @access  Private (Admin)
exports.updateStudentStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'not_progressed', 'dropbox', 'prev_session'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const unified = await updateCentralStudent(
      supabase,
      req.params.id,
      { enrollment_status: status },
      { schoolId: req.user?.school_id }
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

// @desc    Import a dropboxed student into current school
// @route   POST /api/students/:id/import
// @access  Private (Admin)
exports.importStudent = async (req, res) => {
  try {
    if (!req.user || !req.user.school_id) {
      return res.status(403).json({ message: 'School ID required for import' });
    }

    const { data: studentCheck, error: checkError } = await supabase
      .from('students')
      .select('id, enrollment_status')
      .eq('id', req.params.id)
      .single();

    if (checkError || !studentCheck) {
      return res.status(404).json({ message: 'Student not found' });
    }

    if (studentCheck.enrollment_status !== 'dropbox') {
      return res.status(400).json({ message: 'Only dropboxed students can be imported' });
    }

    const unified = await updateCentralStudent(supabase, req.params.id, {
      school_id: req.user.school_id,
      enrollment_status: 'active',
    });

    res.json({ message: 'Student successfully imported', student: unified.merged });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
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
