const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect, protectStudent } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { createStudentFines } = require('../utils/studentFinesStore');
const { syncCentralStudentFeeSummary } = require('../services/centralStudentService');

const calculateOverdueInfo = (dueDateStr, returnedDateStr, dailyRate = 5) => {
  if (!dueDateStr) return { overdueDays: 0, fineAmount: 0 };
  const due = new Date(`${String(dueDateStr).slice(0, 10)}T00:00:00Z`);
  const end = returnedDateStr
    ? new Date(`${String(returnedDateStr).slice(0, 10)}T00:00:00Z`)
    : new Date(`${new Date().toISOString().split('T')[0]}T00:00:00Z`);
  if (isNaN(due.getTime()) || isNaN(end.getTime()) || end <= due) {
    return { overdueDays: 0, fineAmount: 0 };
  }
  const days = Math.floor((end.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
  const rate = Math.max(0, Number(dailyRate || 0));
  return { overdueDays: days, fineAmount: Number((days * rate).toFixed(2)) };
};

// Student: view own library book loans
router.get('/my-books', protectStudent, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('library_issues')
      .select('*, book:library_books(id, title, author, isbn, daily_fine_rate)')
      .eq('student_id', req.student.id)
      .order('issue_date', { ascending: false });

    if (error && error.code !== '42P01') throw error;
    const enriched = (data || []).map((row) => {
      const calc = row.status === 'Issued'
        ? calculateOverdueInfo(row.due_date, null, row.book?.daily_fine_rate ?? 5)
        : { overdueDays: 0, fineAmount: Number(row.fine_amount || 0) };
      return {
        ...row,
        overdueDays: calc.overdueDays,
        accruedFine: row.status === 'Issued' ? calc.fineAmount : Number(row.fine_amount || 0),
      };
    });
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching student library books:', err);
    res.status(500).json({ message: 'Failed to load library books' });
  }
});

// Admin: list books catalog
router.get('/books', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase.from('library_books').select('*').order('title', { ascending: true });
    if (schoolId) q = q.eq('school_id', schoolId);

    const { data, error } = await q;
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Error fetching books:', err);
    res.status(500).json({ message: 'Failed to load library catalog' });
  }
});

// Admin: add a book
router.post('/books', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { isbn, title, author, category = 'General', shelf_location, total_copies = 1, daily_fine_rate = 5 } = req.body;
    const copies = Math.max(0, parseInt(total_copies, 10) || 1);
    const rate = Math.max(0, Number(daily_fine_rate ?? 5));

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Book title is required' });
    }

    const { data, error } = await supabase
      .from('library_books')
      .insert([{
        school_id: schoolId || null,
        isbn: isbn ? String(isbn).trim() : null,
        title: String(title).trim(),
        author: author ? String(author).trim() : null,
        category: String(category || 'General').trim(),
        shelf_location: shelf_location ? String(shelf_location).trim() : null,
        total_copies: copies,
        available_copies: copies,
        daily_fine_rate: Number.isFinite(rate) ? rate : 5,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error adding book:', err);
    res.status(500).json({ message: err.message || 'Failed to add book' });
  }
});

// Admin: delete book
router.delete('/books/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase.from('library_books').delete().eq('id', req.params.id);
    if (schoolId) q = q.eq('school_id', schoolId);
    const { error } = await q;
    if (error) throw error;
    res.json({ message: 'Book removed from catalog' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete book' });
  }
});

// Admin: list issued/returned library circulation log
router.get('/issues', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase
      .from('library_issues')
      .select(`
        *,
        book:library_books(id, title, author, isbn, daily_fine_rate),
        students(id, student_name, admission_id, grade, section, contact_number)
      `)
      .order('created_at', { ascending: false });

    if (schoolId) q = q.eq('school_id', schoolId);

    const { data, error } = await q;
    if (error) throw error;

    const todayStr = new Date().toISOString().split('T')[0];
    const enriched = (data || []).map((row) => {
      if (row.status === 'Issued') {
        const calc = calculateOverdueInfo(row.due_date, todayStr, row.book?.daily_fine_rate ?? 5);
        return {
          ...row,
          overdueDays: calc.overdueDays,
          accruedFine: calc.fineAmount,
        };
      }
      return {
        ...row,
        overdueDays: 0,
        accruedFine: Number(row.fine_amount || 0),
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error loading library issues:', err);
    res.status(500).json({ message: 'Failed to load circulation log' });
  }
});

// Admin: issue book to student
router.post('/issue', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { book_id, student_id, due_date, remarks } = req.body;
    if (!book_id || !student_id || !due_date) {
      return res.status(400).json({ message: 'book_id, student_id, and due_date are required' });
    }

    let bookQ = supabase.from('library_books').select('*').eq('id', book_id);
    if (schoolId) bookQ = bookQ.eq('school_id', schoolId);
    const { data: book, error: bookErr } = await bookQ.maybeSingle();

    if (bookErr || !book) {
      return res.status(404).json({ message: 'Book not found in school catalog' });
    }

    // Verify student belongs to this school (prevents cross-tenant issue & fine injection)
    let stuQ = supabase.from('students').select('id, school_id').eq('id', student_id);
    if (schoolId) stuQ = stuQ.eq('school_id', schoolId);
    const { data: targetStudent, error: stuErr } = await stuQ.maybeSingle();
    if (stuErr || !targetStudent) {
      return res.status(404).json({ message: 'Student not found in your school' });
    }
    if (Number(book.available_copies || 0) <= 0) {
      return res.status(400).json({ message: `No available copies left for "${book.title}"` });
    }

    const issueDate = new Date().toISOString().split('T')[0];
    const { data: issueRow, error: issueErr } = await supabase
      .from('library_issues')
      .insert([{
        school_id: schoolId || book.school_id || null,
        book_id,
        student_id,
        issued_by: /^[0-9a-f-]{36}$/i.test(String(req.user?.id || '')) ? req.user.id : null,
        issue_date: issueDate,
        due_date,
        status: 'Issued',
        remarks: remarks ? String(remarks).trim() : null,
      }])
      .select()
      .single();

    if (issueErr) throw issueErr;

    let updBookQ = supabase
      .from('library_books')
      .update({
        available_copies: Math.max(0, Number(book.available_copies) - 1),
        updated_at: new Date().toISOString(),
      })
      .eq('id', book.id);
    if (schoolId) updBookQ = updBookQ.eq('school_id', schoolId);
    await updBookQ;

    res.status(201).json(issueRow);
  } catch (err) {
    console.error('Error issuing book:', err);
    res.status(500).json({ message: err.message || 'Failed to issue book' });
  }
});

// Admin: return book and auto-post Library Fine to student_fines ledger when overdue
router.post('/issues/:id/return', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { returned_date, override_fine, waive_fine = false, remarks } = req.body || {};

    let issueQ = supabase
      .from('library_issues')
      .select('*, book:library_books(id, title, total_copies, available_copies, daily_fine_rate)')
      .eq('id', req.params.id);
    if (schoolId) issueQ = issueQ.eq('school_id', schoolId);

    const { data: issue, error: fetchErr } = await issueQ.maybeSingle();
    if (fetchErr || !issue) {
      return res.status(404).json({ message: 'Library issue record not found' });
    }
    if (issue.status === 'Returned') {
      return res.status(400).json({ message: 'Book has already been returned' });
    }

    const effectiveReturnDate = returned_date || new Date().toISOString().split('T')[0];
    const calc = calculateOverdueInfo(issue.due_date, effectiveReturnDate, issue.book?.daily_fine_rate ?? 5);

    let fineAmount = calc.fineAmount;
    if (waive_fine) {
      fineAmount = 0;
    } else if (override_fine !== undefined && override_fine !== '' && Number.isFinite(Number(override_fine))) {
      fineAmount = Math.max(0, Number(override_fine));
    }

    let createdFineId = null;
    let fineRecord = null;
    const effectiveSchoolId = schoolId || issue.school_id;

    if (fineAmount > 0) {
      const fines = await createStudentFines(supabase, {
        schoolId: effectiveSchoolId,
        studentIds: [issue.student_id],
        category: 'Library Fine',
        reason: `Overdue library book "${issue.book?.title || 'Book'}" returned ${calc.overdueDays} day(s) late`,
        amount: fineAmount,
        dueDate: effectiveReturnDate,
        createdBy: req.user?.email || req.user?.name || 'Library Desk',
      });
      fineRecord = fines[0] || null;
      createdFineId = fineRecord?.id || null;

      await syncCentralStudentFeeSummary(supabase, issue.student_id, {
        schoolId: effectiveSchoolId,
      });
    }

    const { data: updatedIssue, error: updErr } = await supabase
      .from('library_issues')
      .update({
        returned_date: effectiveReturnDate,
        status: 'Returned',
        fine_amount: fineAmount,
        fine_id: createdFineId,
        remarks: remarks ? String(remarks).trim() : issue.remarks,
        updated_at: new Date().toISOString(),
      })
      .eq('id', issue.id)
      .select()
      .single();

    if (updErr) throw updErr;

    if (issue.book) {
      const nextAvailable = Math.min(
        Number(issue.book.total_copies ?? 1),
        Number(issue.book.available_copies ?? 0) + 1
      );
      await supabase
        .from('library_books')
        .update({ available_copies: nextAvailable, updated_at: new Date().toISOString() })
        .eq('id', issue.book.id);
    }

    res.json({
      issue: updatedIssue,
      overdueDays: calc.overdueDays,
      fineAmount,
      fine: fineRecord,
      message:
        fineAmount > 0
          ? `Book returned (${calc.overdueDays}d overdue). Library Fine of Rs. ${fineAmount} added to student fee ledger.`
          : 'Book returned cleanly with no overdue fine.',
    });
  } catch (err) {
    console.error('Error returning library book:', err);
    res.status(500).json({ message: err.message || 'Failed to return book' });
  }
});

module.exports = router;
