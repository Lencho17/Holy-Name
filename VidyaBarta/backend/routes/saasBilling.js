const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect, authorize } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { getSchoolSubscriptionStatus } = require('../utils/subscriptionQuota');

// School Admin: check current subscription quota, usage, and own SaaS invoices
router.get('/my-plan', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    if (!schoolId) {
      return res.status(400).json({ message: 'school_id is required' });
    }

    const [planStatus, invoicesRes] = await Promise.all([
      getSchoolSubscriptionStatus(supabase, schoolId),
      supabase
        .from('saas_invoices')
        .select('*')
        .eq('school_id', schoolId)
        .order('issued_at', { ascending: false }),
    ]);

    res.json({
      ...planStatus,
      invoices: invoicesRes.data || [],
    });
  } catch (err) {
    console.error('Error loading school subscription status:', err);
    res.status(500).json({ message: 'Failed to load subscription details' });
  }
});

// SuperAdmin / School Admin: list SaaS invoices
router.get('/invoices', protect, async (req, res) => {
  try {
    const isSuper = req.user.role === 'superadmin' || req.user.role === 'developer';
    const targetSchoolId = isSuper
      ? req.query.school_id || null
      : await resolveSchoolIdFromAuth(req, supabase);

    let query = supabase
      .from('saas_invoices')
      .select('*, schools(id, name, email, address, gst_number, package)')
      .order('issued_at', { ascending: false });

    if (targetSchoolId) {
      query = query.eq('school_id', targetSchoolId);
    } else if (!isSuper) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { data, error } = await query;
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Error listing SaaS invoices:', err);
    res.status(500).json({ message: 'Failed to list SaaS invoices' });
  }
});

// SuperAdmin / Developer: update school quota overrides & billing cycle
router.put('/schools/:id/subscription', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { max_students, max_staff, subscription_start, subscription_end, trial_ends_at, billing_cycle, gst_number } = req.body;
    const updates = {};

    if (max_students !== undefined) updates.max_students = max_students === '' || max_students === null ? null : Number(max_students);
    if (max_staff !== undefined) updates.max_staff = max_staff === '' || max_staff === null ? null : Number(max_staff);
    if (subscription_start !== undefined) updates.subscription_start = subscription_start || null;
    if (subscription_end !== undefined) updates.subscription_end = subscription_end || null;
    if (trial_ends_at !== undefined) updates.trial_ends_at = trial_ends_at || null;
    if (billing_cycle !== undefined) updates.billing_cycle = billing_cycle || 'monthly';
    if (gst_number !== undefined) updates.gst_number = gst_number || null;

    const { data, error } = await supabase
      .from('schools')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Subscription quota updated', school: data });
  } catch (err) {
    console.error('Error updating school subscription:', err);
    res.status(500).json({ message: err.message || 'Failed to update subscription quotas' });
  }
});

// SuperAdmin / Developer: generate monthly/annual GST SaaS invoice for a school
router.post('/invoices', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { school_id, billing_month, plan_name, subtotal, gst_rate = 18, due_date, notes } = req.body;
    const numericSubtotal = Number(subtotal);
    const numericGstRate = Number(gst_rate);

    if (!school_id || !billing_month || !Number.isFinite(numericSubtotal) || numericSubtotal < 0) {
      return res.status(400).json({ message: 'school_id, billing_month, and non-negative subtotal are required' });
    }

    const { data: school } = await supabase
      .from('schools')
      .select('id, name, package, address, email, gst_number')
      .eq('id', school_id)
      .maybeSingle();

    if (!school) {
      return res.status(404).json({ message: 'School not found' });
    }

    const gstAmount = Number(((numericSubtotal * numericGstRate) / 100).toFixed(2));
    const totalAmount = Number((numericSubtotal + gstAmount).toFixed(2));
    const ym = String(billing_month).replace(/[^0-9A-Za-z]/g, '').slice(0, 8) || new Date().toISOString().slice(0, 7).replace('-', '');
    const invoiceNumber = `INV-VB-${ym}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const { data, error } = await supabase
      .from('saas_invoices')
      .insert([{
        school_id,
        invoice_number: invoiceNumber,
        billing_month: String(billing_month).trim(),
        plan_name: plan_name || school.package || 'Standard',
        subtotal: numericSubtotal,
        gst_rate: numericGstRate,
        gst_amount: gstAmount,
        total_amount: totalAmount,
        status: 'Pending',
        due_date: due_date || null,
        notes: notes || null,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ ...data, schools: school });
  } catch (err) {
    console.error('Error generating SaaS invoice:', err);
    res.status(500).json({ message: err.message || 'Failed to generate SaaS invoice' });
  }
});

// SuperAdmin / Developer: mark SaaS invoice status
router.patch('/invoices/:id/status', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['Pending', 'Paid', 'Overdue', 'Cancelled'].includes(status)) {
      return res.status(400).json({ message: 'Invalid invoice status' });
    }

    const updates = {
      status,
      paid_at: status === 'Paid' ? new Date().toISOString() : null,
    };

    const { data, error } = await supabase
      .from('saas_invoices')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ message: 'Invoice not found' });
    }
    res.json(data);
  } catch (err) {
    console.error('Error updating SaaS invoice status:', err);
    res.status(500).json({ message: 'Failed to update invoice status' });
  }
});

module.exports = router;
