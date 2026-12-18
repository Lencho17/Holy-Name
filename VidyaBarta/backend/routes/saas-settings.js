const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect, authorize } = require('../middleware/auth');
const { transporter } = require('../utils/mailer');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_LEAD_STATUSES = new Set(['New', 'Contacted', 'Scheduled', 'Closed']);

const isMissingTableError = (err) => err && (err.code === '42P01' || err.code === 'PGRST205');

const escapeHtml = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const sendDemoNotificationEmails = async (lead, adminEmail) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;

  const fullName = `${lead.first_name} ${lead.last_name}`.trim();
  const tasks = [];

  if (adminEmail) {
    tasks.push(
      transporter.sendMail({
        from: `"VidyaBarta Onboarding" <${process.env.EMAIL_USER}>`,
        to: adminEmail,
        replyTo: lead.email,
        subject: `New VidyaBarta Demo Request [${lead.tracking_number}] — ${lead.organization}`,
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px;">
            <h2 style="margin: 0 0 12px; color: #1d4ed8;">New Demo &amp; Consultation Request</h2>
            <p><strong>Reference:</strong> ${escapeHtml(lead.tracking_number)}</p>
            <p><strong>Name:</strong> ${escapeHtml(fullName)}</p>
            <p><strong>Email:</strong> ${escapeHtml(lead.email)}</p>
            <p><strong>Institution:</strong> ${escapeHtml(lead.organization)}</p>
            ${lead.phone ? `<p><strong>Phone:</strong> ${escapeHtml(lead.phone)}</p>` : ''}
            <p><strong>Message:</strong></p>
            <div style="padding: 12px; background: #f8fafc; border-left: 3px solid #2563eb;">
              ${escapeHtml(lead.message).replace(/\n/g, '<br/>')}
            </div>
          </div>
        `,
      })
    );
  }

  tasks.push(
    transporter.sendMail({
      from: `"VidyaBarta" <${process.env.EMAIL_USER}>`,
      to: lead.email,
      subject: `Demo Request Received (${lead.tracking_number}) — VidyaBarta`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px;">
          <h2 style="margin: 0 0 12px; color: #0f172a;">Thank you, ${escapeHtml(lead.first_name)}!</h2>
          <p>We received your demo and consultation request for <strong>${escapeHtml(lead.organization)}</strong>.</p>
          <p><strong>Reference ID:</strong> ${escapeHtml(lead.tracking_number)}</p>
          <p>Our onboarding team will contact you shortly.</p>
        </div>
      `,
    })
  );

  const results = await Promise.allSettled(tasks);
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.error('Demo notification email failed:', result.reason?.message || result.reason);
    }
  });
};

// Public route to fetch saas settings
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('saas_global_settings')
      .select('*')
      .eq('id', 1)
      .single();

    if (error && error.code !== 'PGRST116') throw error;
    res.json(data || { contact_email: 'sales@vidyabarta.com', contact_phone: '+91 98765 43210', contact_address: '' });
  } catch (error) {
    console.error('Error fetching saas settings:', error.message);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// Update saas settings (SuperAdmin / Developer only)
router.put('/', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { contact_email, contact_phone, contact_address } = req.body;

    const { data, error } = await supabase
      .from('saas_global_settings')
      .update({ contact_email, contact_phone, contact_address, updated_at: new Date().toISOString() })
      .eq('id', 1)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Settings updated successfully', data });
  } catch (error) {
    console.error('Error updating saas settings:', error.message);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// Get all SaaS FAQs
router.get('/faqs', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('saas_faqs')
      .select('*')
      .order('order_index', { ascending: true });
    
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error fetching FAQs:', error.message);
    res.status(500).json({ error: 'Failed to fetch FAQs' });
  }
});

// Add FAQ (SuperAdmin / Developer only)
router.post('/faqs', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { question, answer, order_index } = req.body;
    const { data, error } = await supabase
      .from('saas_faqs')
      .insert([{ question, answer, order_index: order_index || 0 }])
      .select()
      .single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (error) {
    console.error('Error adding FAQ:', error.message);
    res.status(500).json({ error: 'Failed to add FAQ' });
  }
});

// Update FAQ (SuperAdmin / Developer only)
router.put('/faqs/:id', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { question, answer, order_index } = req.body;
    const { data, error } = await supabase
      .from('saas_faqs')
      .update({ question, answer, order_index, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error updating FAQ:', error.message);
    res.status(500).json({ error: 'Failed to update FAQ' });
  }
});

// Delete FAQ (SuperAdmin / Developer only)
router.delete('/faqs/:id', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { error } = await supabase
      .from('saas_faqs')
      .delete()
      .eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Deleted successfully' });
  } catch (error) {
    console.error('Error deleting FAQ:', error.message);
    res.status(500).json({ error: 'Failed to delete FAQ' });
  }
});

// Get all SaaS Features
router.get('/features', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('saas_features')
      .select('*')
      .order('order_index', { ascending: true });
    
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error fetching features:', error.message);
    res.status(500).json({ error: 'Failed to fetch features' });
  }
});

// Add Feature (SuperAdmin / Developer only)
router.post('/features', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { icon, title, description, order_index } = req.body;
    const { data, error } = await supabase
      .from('saas_features')
      .insert([{ icon: icon || 'FiMonitor', title, description, order_index: order_index || 0 }])
      .select()
      .single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (error) {
    console.error('Error adding feature:', error.message);
    res.status(500).json({ error: 'Failed to add feature' });
  }
});

// Update Feature (SuperAdmin / Developer only)
router.put('/features/:id', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { icon, title, description, order_index } = req.body;
    const { data, error } = await supabase
      .from('saas_features')
      .update({ icon, title, description, order_index, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error updating feature:', error.message);
    res.status(500).json({ error: 'Failed to update feature' });
  }
});

// Delete Feature (SuperAdmin / Developer only)
router.delete('/features/:id', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { error } = await supabase
      .from('saas_features')
      .delete()
      .eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Deleted successfully' });
  } catch (error) {
    console.error('Error deleting feature:', error.message);
    res.status(500).json({ error: 'Failed to delete feature' });
  }
});

// Public route to persist SaaS demo & consultation requests and email onboarding team
router.post('/inquiries', async (req, res) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const organization = String(req.body.organization || '').trim();
    const phone = String(req.body.phone || '').trim();
    const message = String(req.body.message || '').trim();

    if (!firstName || !email || !organization || !message) {
      return res.status(400).json({
        error: 'First name, work email, institution name, and message are required.',
      });
    }

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid work email address.' });
    }

    const trackingNumber = `VB/DEMO/${new Date().getFullYear()}/${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    let savedLead = null;
    const { data: primaryLead, error: primaryErr } = await supabase
      .from('saas_inquiries')
      .insert([{
        tracking_number: trackingNumber,
        first_name: firstName,
        last_name: lastName,
        email,
        organization,
        phone,
        message,
        status: 'New',
      }])
      .select()
      .single();

    if (!primaryErr) {
      savedLead = primaryLead;
    } else if (isMissingTableError(primaryErr)) {
      // Fallback to shared inquiries table when saas_inquiries migration has not been applied yet
      const fullName = `${firstName} ${lastName}`.trim();
      const { data: fallbackLead, error: fallbackErr } = await supabase
        .from('inquiries')
        .insert([{
          name: fullName,
          email,
          phone,
          type: 'Demo Request',
          subject: `SaaS Demo: ${organization}`,
          user_type: 'Institution',
          is_anonymous: false,
          class_name: organization,
          message,
          tracking_number: trackingNumber,
          status: 'Submitted',
        }])
        .select()
        .single();

      if (fallbackErr) throw fallbackErr;
      savedLead = {
        id: fallbackLead.id,
        tracking_number: fallbackLead.tracking_number,
        first_name: firstName,
        last_name: lastName,
        email: fallbackLead.email,
        organization: fallbackLead.class_name || organization,
        phone: fallbackLead.phone || phone,
        message: fallbackLead.message,
        status: 'New',
        created_at: fallbackLead.created_at,
      };
    } else {
      throw primaryErr;
    }

    const { data: globalSettings } = await supabase
      .from('saas_global_settings')
      .select('contact_email')
      .eq('id', 1)
      .maybeSingle();

    const notifyTo = globalSettings?.contact_email || process.env.SUPERADMIN_EMAIL || process.env.EMAIL_USER;
    sendDemoNotificationEmails(savedLead, notifyTo).catch((err) => {
      console.error('Demo notification dispatch failed:', err.message);
    });

    res.status(201).json({
      message: 'Demo request recorded successfully.',
      inquiry: savedLead,
    });
  } catch (error) {
    console.error('Error submitting SaaS inquiry:', error.message);
    res.status(500).json({ error: 'Failed to submit demo request' });
  }
});

// Get persisted SaaS demo requests (SuperAdmin / Developer only)
router.get('/inquiries', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('saas_inquiries')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error) {
      return res.json(data || []);
    }

    if (isMissingTableError(error)) {
      const { data: fallbackRows, error: fallbackErr } = await supabase
        .from('inquiries')
        .select('*')
        .eq('type', 'Demo Request')
        .order('created_at', { ascending: false });

      if (fallbackErr) throw fallbackErr;
      return res.json((fallbackRows || []).map((row) => ({
        id: row.id,
        tracking_number: row.tracking_number,
        first_name: row.name || '',
        last_name: '',
        email: row.email,
        organization: row.class_name || row.subject || '',
        phone: row.phone || '',
        message: row.message,
        status: row.status === 'Submitted' ? 'New' : row.status,
        created_at: row.created_at,
      })));
    }

    throw error;
  } catch (error) {
    console.error('Error fetching SaaS inquiries:', error.message);
    res.status(500).json({ error: 'Failed to fetch demo requests' });
  }
});

// Update demo request lead status (SuperAdmin / Developer only)
router.patch('/inquiries/:id/status', protect, authorize('superadmin'), async (req, res) => {
  try {
    const status = String(req.body.status || '').trim();
    if (!VALID_LEAD_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }

    const { data, error } = await supabase
      .from('saas_inquiries')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();

    if (!error) {
      return res.json(data);
    }

    if (isMissingTableError(error)) {
      const { data: fallbackRow, error: fallbackErr } = await supabase
        .from('inquiries')
        .update({ status })
        .eq('id', req.params.id)
        .eq('type', 'Demo Request')
        .select()
        .single();

      if (fallbackErr) throw fallbackErr;
      return res.json({ ...fallbackRow, status });
    }

    throw error;
  } catch (error) {
    console.error('Error updating SaaS inquiry status:', error.message);
    res.status(500).json({ error: 'Failed to update inquiry status' });
  }
});

module.exports = router;
