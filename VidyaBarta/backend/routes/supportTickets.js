const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect, protectStudent } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');

const VALID_CATEGORIES = [
  'UPI / Payment Dispute',
  'Attendance Correction',
  'Fee / Receipt Query',
  'Profile / Certificate Request',
  'General Support',
];

const VALID_STATUSES = ['Open', 'In Review', 'Resolved', 'Closed'];

// Student: fetch own helpdesk tickets
router.get('/my', protectStudent, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('student_support_tickets')
      .select('*')
      .eq('student_id', req.student.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Error fetching student tickets:', err);
    res.status(500).json({ message: 'Failed to load support tickets' });
  }
});

// Student: create a helpdesk / dispute ticket
router.post('/', protectStudent, async (req, res) => {
  try {
    const { category = 'General Support', subject, description, reference_code } = req.body;
    if (!subject || !String(subject).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ message: 'Subject and description are required' });
    }

    const cleanCategory = VALID_CATEGORIES.includes(category) ? category : 'General Support';
    const ticketNumber = `TKT-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const { data, error } = await supabase
      .from('student_support_tickets')
      .insert([{
        school_id: req.student.school_id || null,
        student_id: req.student.id,
        ticket_number: ticketNumber,
        category: cleanCategory,
        subject: String(subject).trim(),
        description: String(description).trim(),
        reference_code: reference_code ? String(reference_code).trim() : null,
        status: 'Open',
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error creating support ticket:', err);
    res.status(500).json({ message: err.message || 'Failed to submit support ticket' });
  }
});

// Admin: list school support tickets
router.get('/', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { status, category } = req.query;

    let query = supabase
      .from('student_support_tickets')
      .select('*, students(id, student_name, admission_id, grade, section, contact_number)')
      .order('created_at', { ascending: false });

    if (schoolId) query = query.eq('school_id', schoolId);
    if (status && status !== 'All') query = query.eq('status', status);
    if (category && category !== 'All') query = query.eq('category', category);

    const { data, error } = await query;
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Error listing support tickets:', err);
    res.status(500).json({ message: 'Failed to load tickets' });
  }
});

// Admin: respond / update ticket status
router.patch('/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { status, admin_reply } = req.body;

    const updates = {
      updated_at: new Date().toISOString(),
    };
    if (status && VALID_STATUSES.includes(status)) {
      updates.status = status;
      if (status === 'Resolved' || status === 'Closed') {
        updates.resolved_at = new Date().toISOString();
        if (/^[0-9a-f-]{36}$/i.test(String(req.user?.id || ''))) {
          updates.resolved_by = req.user.id;
        }
      }
    }
    if (admin_reply !== undefined) {
      updates.admin_reply = String(admin_reply || '').trim();
    }

    let query = supabase
      .from('student_support_tickets')
      .update(updates)
      .eq('id', req.params.id);

    if (schoolId) query = query.eq('school_id', schoolId);

    const { data, error } = await query.select().single();
    if (error || !data) {
      return res.status(404).json({ message: 'Support ticket not found' });
    }
    res.json(data);
  } catch (err) {
    console.error('Error updating ticket:', err);
    res.status(500).json({ message: 'Failed to update support ticket' });
  }
});

module.exports = router;
