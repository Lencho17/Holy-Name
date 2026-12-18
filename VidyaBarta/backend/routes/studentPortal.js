const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { protectStudent } = require('../middleware/auth');
const { getEquivalentClasses, parseStudentClass } = require('../utils/classMapping');
const { readBreakConfig } = require('../utils/timetableBreakConfig');


function getRoman(numStr) {
  const map = {
    '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V',
    '6': 'VI', '7': 'VII', '8': 'VIII', '9': 'IX', '10': 'X',
    '11': 'XI', '12': 'XII'
  };
  return map[numStr] || numStr;
}


// @route   GET /api/student-portal/grades
// @desc    Get grades for the logged in student
// @access  Private (Student)
router.get('/grades', protectStudent, async (req, res) => {
  try {
    // Fetch from marks table where exam is published
    const { data: grades, error } = await supabase
      .from('marks')
      .select('*, exams(*)')
      .eq('student_id', req.student.id);

    if (error) { 
      console.error('Supabase query error:', error);
    }
    
    // Filter only published exams
    const publishedGrades = (grades || []).filter(g => g.exams?.workflow_status === 'Published');
    
    res.json(publishedGrades);
  } catch (error) {
    console.error('Error fetching grades:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/notices
// @desc    Get notices
// @access  Private (Student)
router.get('/notices', protectStudent, async (req, res) => {
  try {
    const { data: notices, error } = await supabase
      .from('notices')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);
      
    if (error) throw error;
    
    res.json(notices || []);
  } catch (error) {
    console.error('Error fetching notices:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/courses
// @desc    Get courses/subjects for the logged in student
// @access  Private (Student)
router.get('/courses', protectStudent, async (req, res) => {
  try {
    const student = req.student;
    const parsed = parseStudentClass(student);
    
    const d = new Date();
    const year = d.getFullYear();
    const currentSession = d.getMonth() >= 3 ? `${year}-${year + 1}` : `${year - 1}-${year}`;

    // 1. Get Class Teacher
    let classTeacher = 'Not Assigned';
    const { data: assignmentData } = await supabase
      .from('class_assignments')
      .select('class_teacher_id, staff:class_teacher_id(name)')
      .in('class_name', [parsed.classLevel, getRoman(parsed.classLevel)])
      .eq('section', parsed.section)
      .single();
      
    if (assignmentData && assignmentData.staff) {
      classTeacher = assignmentData.staff.name;
    }
    
    // 2. Get Subjects configured by admin for this class
    const { data: configuredSubjects } = await supabase
      .from('school_subjects')
      .select('subjects(name)')
      .in('class_level', [parsed.classLevel, getRoman(parsed.classLevel)]);
      
    // 3. Get Unique Subjects and their Teachers from Timetable
    const { data: timetableData } = await supabase
      .from('class_timetable')
      .select('subject, staff:staff_id(name)')
      .in('class_level', [parsed.classLevel, getRoman(parsed.classLevel)])
      .eq('section', parsed.section)
      .eq('is_published', true);
      
    const subjectsMap = new Map();
    
    // First, populate all configured subjects with "Not Assigned"
    if (configuredSubjects) {
      configuredSubjects.forEach(entry => {
        if (entry.subjects && entry.subjects.name) {
          subjectsMap.set(entry.subjects.name, 'Not Assigned');
        }
      });
    }

    // Then, overlay teachers from timetable
    if (timetableData) {
      timetableData.forEach(entry => {
        if (entry.subject && entry.subject !== 'Recess' && entry.staff?.name) {
          const current = subjectsMap.get(entry.subject);
          if (!current || current === 'Not Assigned') {
            subjectsMap.set(entry.subject, entry.staff.name);
          } else if (!current.split(', ').includes(entry.staff.name)) {
            subjectsMap.set(entry.subject, `${current}, ${entry.staff.name}`);
          }
        }
      });
    }
    
    const subjectsList = Array.from(subjectsMap, ([name, teacher]) => ({ name, teacher }));
    
    res.json({
      currentClass: parsed.classLevel,
      section: parsed.section,
      session: currentSession,
      classTeacher,
      subjects: subjectsList
    });
  } catch (error) {
    console.error('Error fetching courses:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/assignments
// @desc    Get assignments
// @access  Private (Student)
router.get('/assignments', protectStudent, async (req, res) => {
  try {
    const { data: assignments, error } = await supabase
      .from('assignments')
      .select('*')
      .order('created_at', { ascending: false });
      
    if (error && error.code !== '42P01') {
      console.error('Supabase query error:', error);
    }
    
    res.json(assignments || []);
  } catch (error) {
    console.error('Error fetching assignments:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/fees
// @desc    Get fee records for the logged in student
// @access  Private (Student)
router.get('/fees', protectStudent, async (req, res) => {
  try {
    const { data: fees, error } = await supabase
      .from('fee_records')
      .select('*')
      .eq('student_id', req.student.id);
      
    if (error && error.code !== '42P01') {
      console.error('Supabase query error:', error);
    }
    
    res.json(fees || []);
  } catch (error) {
    console.error('Error fetching fees:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/transactions
// @desc    Get transaction history
// @access  Private (Student)
router.get('/transactions', protectStudent, async (req, res) => {
  try {
    const { data: transactions, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('student_id', req.student.id)
      .order('created_at', { ascending: false });
      
    if (error && error.code !== '42P01') {
      console.error('Supabase query error:', error);
    }
    
    res.json(transactions || []);
  } catch (error) {
    console.error('Error fetching transactions:', error);
    res.status(500).json({ message: 'Server error' });
  }
});


// @route   GET /api/student-portal/timetable/break-config
// @desc    Get synced recess / tiffin break config for student's school
// @access  Private (Student)
router.get('/timetable/break-config', protectStudent, async (req, res) => {
  try {
    const breakConfig = await readBreakConfig(supabase, req.student?.school_id);
    res.json({ breakConfig });
  } catch (error) {
    console.error('Error fetching timetable break config:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/timetable
// @desc    Get student's class timetable
// @access  Private (Student)
router.get('/timetable', protectStudent, async (req, res) => {
  try {
    const student = req.student;
    const parsed = parseStudentClass(student);
    const equivClasses = getEquivalentClasses(parsed.classLevel);
    const secVariants = [String(parsed.section || 'A').toUpperCase(), String(parsed.section || 'A').toLowerCase()];

    const { data: timetable, error } = await supabase
      .from('class_timetable')
      .select('*, staff:staff_id(name)')
      .in('class_level', equivClasses)
      .in('section', secVariants)
      .eq('is_published', true)
      .order('day_of_week', { ascending: true })
      .order('period_number', { ascending: true });

    if (error && error.code !== '42P01') {
      console.error('Supabase query error:', error);
    }
    
    res.json(timetable || []);
  } catch (error) {
    console.error('Error fetching timetable:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/upcoming-exams
// @desc    Get upcoming scheduled exams
// @access  Private (Student)
router.get('/upcoming-exams', protectStudent, async (req, res) => {
  try {
    const student = req.student;
    const parsed = parseStudentClass(student);
    const equivClasses = getEquivalentClasses(parsed.classLevel);
    
    const { data: upcomingExams, error } = await supabase
      .from('exam_timetable')
      .select('*, exams(name)')
      .in('class_level', equivClasses)
      .eq('is_finalized', true)
      .gte('exam_date', new Date().toISOString().split('T')[0])
      .order('exam_date', { ascending: true });
      
    if (error && error.code !== '42P01') {
      console.error('Supabase query error:', error);
    }
    
    // Format the response for the frontend
    const formattedExams = (upcomingExams || []).map(et => ({
      ...et,
      exam_name: et.exams ? et.exams.name : 'Unknown Exam'
    }));
    
    res.json(formattedExams);
  } catch (error) {
    console.error('Error fetching upcoming exams:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT /api/student-portal/verify-readmission
// @desc    Update student details and mark readmission as verified
// @access  Private (Student)
router.put('/verify-readmission', protectStudent, async (req, res) => {
  try {
    const { contact_number, email, address, guardian_name, blood_group } = req.body;

    const { data, error } = await supabase
      .from('students')
      .update({
        contact_number,
        email,
        address,
        guardian_name,
        blood_group,
        readmission_verified: true,
        updated_at: new Date().toISOString()
      })
      .eq('id', req.student.id)
      .select()
      .single();

    if (error) {
      return res.status(400).json({ message: 'Failed to verify readmission', error: error.message });
    }

    res.json({ message: 'Readmission verified successfully', student: data });
  } catch (error) {
    console.error('Error verifying readmission:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/student-portal/udise
// @desc    Get UDISE profile for the logged in student
// @access  Private (Student)
router.get('/udise', protectStudent, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('udise_profiles')
      .select('profile_data')
      .eq('student_id', req.student.id)
      .single();
      
    if (error) {
      if (error.code === 'PGRST116') return res.status(404).json({ message: 'UDISE profile not found' });
      throw error;
    }
    
    res.json(data.profile_data);
  } catch (error) {
    console.error('Error fetching UDISE profile:', error);
    res.status(500).json({ message: 'Server error fetching UDISE profile' });
  }
});

// @route   POST /api/student-portal/udise
// @desc    Save or update UDISE profile for the logged in student
// @access  Private (Student)
router.post('/udise', protectStudent, async (req, res) => {
  try {
    const profile_data = req.body;
    
    // Check if exists
    const { data: existing } = await supabase
      .from('udise_profiles')
      .select('id')
      .eq('student_id', req.student.id)
      .single();
      
    if (existing) {
      // Update
      const { error } = await supabase
        .from('udise_profiles')
        .update({ profile_data, updated_at: new Date() })
        .eq('student_id', req.student.id);
      if (error) throw error;
    } else {
      // Insert
      const { error } = await supabase
        .from('udise_profiles')
        .insert({ student_id: req.student.id, profile_data });
      if (error) throw error;
    }
    
    res.json({ message: 'UDISE profile saved successfully' });
  } catch (error) {
    console.error('Error saving UDISE profile:', error);
    res.status(500).json({ message: 'Server error saving UDISE profile' });
  }
});

// ==================== IN-SITE NOTIFICATIONS ====================

// @route   GET /api/student-portal/notifications
// @desc    Get student in-site announcements & notifications with unread count (lifetime)
// @access  Private (Student)
router.get('/notifications', protectStudent, async (req, res) => {
  try {
    const { data: notifications, error } = await supabase
      .from('student_notifications')
      .select('*')
      .eq('student_id', req.student.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    let schoolInfo = null;
    const targetSchoolId = req.student.school_id;
    if (targetSchoolId) {
      const { data: school } = await supabase
        .from('schools')
        .select('id, name, logo_url')
        .eq('id', targetSchoolId)
        .maybeSingle();
      if (school) {
        schoolInfo = {
          id: school.id,
          name: school.name,
          logo: school.logo_url
        };
      }
    }

    const unreadCount = (notifications || []).filter(n => !n.is_read).length;

    res.json({
      notifications: notifications || [],
      unreadCount,
      school: schoolInfo
    });
  } catch (error) {
    console.error('Error fetching student notifications:', error);
    res.status(500).json({ message: 'Server error fetching notifications' });
  }
});

// @route   PUT /api/student-portal/notifications/:id/read
// @desc    Mark single notification as read
// @access  Private (Student)
router.put('/notifications/:id/read', protectStudent, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('student_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('student_id', req.student.id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Marked as read', notification: data });
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.status(500).json({ message: 'Server error marking notification read' });
  }
});

// @route   PUT /api/student-portal/notifications/mark-all-read
// @desc    Mark all notifications for this student as read
// @access  Private (Student)
router.put('/notifications/mark-all-read', protectStudent, async (req, res) => {
  try {
    const { error } = await supabase
      .from('student_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('student_id', req.student.id)
      .eq('is_read', false);

    if (error) throw error;
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    res.status(500).json({ message: 'Server error marking all read' });
  }
});

// @route   DELETE /api/student-portal/notifications/:id
// @desc    Disallow deleting official school announcements (kept for lifetime)
// @access  Private (Student)
router.delete('/notifications/:id', protectStudent, async (req, res) => {
  return res.status(403).json({ 
    message: 'Official school announcements remain in your portal for lifetime and cannot be removed.' 
  });
});

module.exports = router;
