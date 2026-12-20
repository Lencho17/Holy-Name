const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');

const EXPENSE_CATEGORIES = [
  'Salaries & Allowances',
  'Utilities & Electricity',
  'Maintenance & Repairs',
  'Stationery & Supplies',
  'Transport & Fuel',
  'Events & Activities',
  'IT & Equipment',
  'Petty Cash',
  'Other',
];

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card'];

// @desc    List school expenses + cash-flow summary against verified fee collections
// @route   GET /api/expenses
// @access  Private (Admin)
router.get('/', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { from, to, category } = req.query;

    let expQuery = supabase
      .from('school_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (schoolId) expQuery = expQuery.eq('school_id', schoolId);
    if (from) expQuery = expQuery.gte('expense_date', from);
    if (to) expQuery = expQuery.lte('expense_date', to);
    if (category && category !== 'All') expQuery = expQuery.eq('category', category);

    const { data: expenses, error } = await expQuery;
    if (error) throw error;

    // Fetch verified fee collections for cash-flow comparison
    let txQuery = supabase
      .from('transactions')
      .select('net_to_school, gross_amount, status, created_at');
    if (schoolId) txQuery = txQuery.eq('school_id', schoolId);
    const { data: transactions } = await txQuery;

    const totalFeeCollections = (transactions || [])
      .filter((t) => ['completed', 'Success', 'verified'].includes(String(t.status || '')))
      .filter((t) => {
        const d = t.created_at ? String(t.created_at).slice(0, 10) : '';
        if (from && d && d < from) return false;
        if (to && d && d > to) return false;
        return true;
      })
      .reduce((sum, t) => sum + Number(t.net_to_school ?? t.gross_amount ?? 0), 0);

    const expenseList = expenses || [];
    const totalExpenses = expenseList.reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const byCategory = {};
    expenseList.forEach((e) => {
      byCategory[e.category] = (byCategory[e.category] || 0) + Number(e.amount || 0);
    });

    res.json({
      expenses: expenseList,
      summary: {
        totalExpenses: Number(totalExpenses.toFixed(2)),
        totalFeeCollections: Number(totalFeeCollections.toFixed(2)),
        netCashFlow: Number((totalFeeCollections - totalExpenses).toFixed(2)),
        entryCount: expenseList.length,
        byCategory,
      },
    });
  } catch (err) {
    console.error('Error fetching expenses:', err);
    res.status(500).json({ message: 'Failed to load expenses ledger' });
  }
});

// @desc    Record a school expense / petty cash entry
// @route   POST /api/expenses
// @access  Private (Admin)
router.post('/', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const {
      expense_date,
      category = 'Petty Cash',
      title,
      vendor_name,
      amount,
      payment_mode = 'Cash',
      reference_no,
      notes,
    } = req.body;

    const numAmount = Number(amount);
    if (!title || !String(title).trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ message: 'Valid title and positive amount are required' });
    }

    const cleanCategory = EXPENSE_CATEGORIES.includes(category) ? category : 'Other';
    const cleanMode = PAYMENT_MODES.includes(payment_mode) ? payment_mode : 'Cash';

    const { data, error } = await supabase
      .from('school_expenses')
      .insert([{
        school_id: schoolId || null,
        expense_date: expense_date || new Date().toISOString().split('T')[0],
        category: cleanCategory,
        title: String(title).trim(),
        vendor_name: vendor_name ? String(vendor_name).trim() : null,
        amount: numAmount,
        payment_mode: cleanMode,
        reference_no: reference_no ? String(reference_no).trim() : null,
        notes: notes ? String(notes).trim() : null,
        recorded_by: /^[0-9a-f-]{36}$/i.test(String(req.user?.id || '')) ? req.user.id : null,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error recording expense:', err);
    res.status(500).json({ message: err.message || 'Failed to record expense' });
  }
});

// @desc    Delete an expense entry
// @route   DELETE /api/expenses/:id
// @access  Private (Admin)
router.delete('/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let query = supabase.from('school_expenses').delete().eq('id', req.params.id);
    if (schoolId) query = query.eq('school_id', schoolId);

    const { error } = await query;
    if (error) throw error;
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    console.error('Error deleting expense:', err);
    res.status(500).json({ message: 'Failed to delete expense' });
  }
});

module.exports = router;
