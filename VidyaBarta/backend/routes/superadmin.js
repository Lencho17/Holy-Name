const express = require('express');
const supabase = require('../config/supabase');
const bcrypt = require('bcryptjs');
const { protect, authorize } = require('../middleware/auth');
const { upload, uploadToCloudinary } = require('../middleware/upload');
const { CANONICAL_CLASSES, seedDefaultSubjectsForSchool } = require('../utils/defaultClassSubjects');
const { listCentralStudents } = require('../services/centralStudentService');

const router = express.Router();

// GET /api/superadmin/dashboard-stats
router.get('/dashboard-stats', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const { data: schools, error } = await supabase.from('schools').select('status');
    if (error) throw error;

    const totalSchools = schools.length;
    const activeSchools = schools.filter(s => s.status === 'Active').length;
    const inactiveSchools = schools.filter(s => s.status !== 'Active').length;
    
    // For now, totalPackages can be mocked or calculated from unique packages
    const totalPackages = [...new Set(schools.map(s => s.package).filter(Boolean))].length;

    res.json({
      totalSchools,
      activeSchools,
      inactiveSchools,
      totalPackages
    });
  } catch (error) {
    console.error('[GET STATS ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// GET /api/superadmin/schools
router.get('/schools', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const { data: schools, error } = await supabase
      .from('schools')
      .select('*, admins(id, first_name, last_name, email, image_url, role)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(schools);
  } catch (error) {
    console.error('[GET SCHOOLS ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// POST /api/superadmin/schools
router.post('/schools', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const {
      name, logo_url, email, phone, tagline, address, 
      subdomain, custom_domain, package, status,
      admin_first_name, admin_last_name, admin_email, admin_contact, admin_image_url, admin_password,
      principal_first_name, principal_last_name, principal_email, principal_contact, principal_password
    } = req.body;

    if (!name || !subdomain || !admin_email || !principal_email) {
      return res.status(400).json({ message: 'School name, subdomain, admin email, and principal email are required' });
    }

    // Insert School
    const { data: newSchool, error: schoolError } = await supabase
      .from('schools')
      .insert({
        name, logo_url, email, phone, tagline, address,
        subdomain, custom_domain: custom_domain || null, package, status: status || 'Active'
      })
      .select()
      .single();

    if (schoolError) {
      console.error('[CREATE SCHOOL ERROR]:', schoolError);
      return res.status(400).json({ message: 'Failed to create school. Subdomain might be taken.', error: schoolError.message });
    }

    // Insert Admin for the school
    const salt = await bcrypt.genSalt(10);
    const adminPasswordToHash = admin_password && admin_password.trim() !== '' ? admin_password : 'School@123';
    const principalPasswordToHash = principal_password && principal_password.trim() !== '' ? principal_password : 'School@123';
    const adminHashedPassword = await bcrypt.hash(adminPasswordToHash, salt);
    const principalHashedPassword = await bcrypt.hash(principalPasswordToHash, salt);

    const { data: insertedAdmins, error: adminsError } = await supabase
      .from('admins')
      .insert([
        {
          name: `${admin_first_name} ${admin_last_name}`,
          first_name: admin_first_name,
          last_name: admin_last_name,
          email: admin_email.toLowerCase(),
          phone: admin_contact || phone || '0000000000',
          password: adminHashedPassword,
          role: 'admin',
          is_approved: true,
          school_id: newSchool.id,
          image_url: admin_image_url
        },
        {
          name: `${principal_first_name} ${principal_last_name}`,
          first_name: principal_first_name,
          last_name: principal_last_name,
          email: principal_email.toLowerCase(),
          phone: principal_contact || phone || '0000000000',
          password: principalHashedPassword,
          role: 'principal',
          is_approved: true,
          school_id: newSchool.id
        }
      ])
      .select();

    if (adminsError) {
      console.error('[CREATE ADMINS ERROR]:', adminsError);
      return res.status(400).json({ message: 'School created but failed to create admin or principal accounts. Emails might be taken.', error: adminsError.message });
    }

    // Clone Holy Name template data (school_id IS NULL)
    const cloneTableData = async (tableName, newSchoolId) => {
      try {
        const { data, error } = await supabase.from(tableName).select('*').is('school_id', null);
        if (error || !data || data.length === 0) return;
        
        const newRecords = data.map(record => {
          const { id, created_at, ...rest } = record;
          return { ...rest, school_id: newSchoolId };
        });
        
        await supabase.from(tableName).insert(newRecords);
      } catch (err) {
        console.error(`[CLONE ${tableName} ERROR]:`, err);
      }
    };

    const tablesToClone = [
      'notices', 'gallery', 'events', 'highlights', 'faculty', 
      'alumni', 'stats', 'faqs', 'courses', 'messages', 
      'emeritus', 'center_of_excellence'
    ];
    
    for (const table of tablesToClone) {
      await cloneTableData(table, newSchool.id);
    }

    // Initialize site_settings for this school (cloned from Holy Name)
    const { data: settingsData } = await supabase.from('site_settings').select('*').is('school_id', null).single();
    
    if (settingsData) {
      const { id, created_at, ...settingsRest } = settingsData;
      const { error: settingsError } = await supabase
        .from('site_settings')
        .insert({
          ...settingsRest,
          school_id: newSchool.id,
          school_name: name,
          logo: logo_url || settingsRest.logo,
          punch_line: tagline || settingsRest.punch_line,
          email: email || settingsRest.email,
          phone: phone || settingsRest.phone,
          office_address: address || settingsRest.office_address
        });
      if (settingsError) console.error('[CREATE SETTINGS ERROR]:', settingsError);
    } else {
      const { error: settingsError } = await supabase
        .from('site_settings')
        .insert({
          school_id: newSchool.id,
          school_name: name,
          logo: logo_url,
          punch_line: tagline,
          email: email,
          phone: phone,
          office_address: address
        });
    }
    // Provision default classes and subjects from Holy Name template
    try {
      const classRows = CANONICAL_CLASSES.map(clsName => ({
        school_id: newSchool.id,
        class_level: clsName,
        medium: 'English',
        has_semester: false,
        has_sections: true,
        sections: 'A,B,C',
        sections_data: [{ name: 'A', capacity: 40 }, { name: 'B', capacity: 40 }, { name: 'C', capacity: 40 }]
      }));
      await supabase.from('school_class_configs').upsert(classRows, { onConflict: 'school_id, class_level' });
      await seedDefaultSubjectsForSchool(supabase, newSchool.id);
    } catch (clsErr) {
      console.error('[PROVISION DEFAULT CLASSES & SUBJECTS ERROR]:', clsErr);
    }

    res.status(201).json({ school: newSchool, admin: newAdmin });
  } catch (error) {
    console.error('[CREATE SCHOOL SERVER ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// PATCH /api/superadmin/schools/:id/status
router.patch('/schools/:id/status', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const { status } = req.body;
    const { error } = await supabase
      .from('schools')
      .update({ status })
      .eq('id', req.params.id);

    if (error) throw error;
    res.json({ message: 'Status updated' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// PUT /api/superadmin/schools/:id
router.put('/schools/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const { name, subdomain, custom_domain, package: schoolPackage, phone, email, tagline, address, logo_url, platform_fee, transaction_fee, allowed_features, package_id } = req.body;
    const { error } = await supabase
      .from('schools')
      .update({ name, subdomain, custom_domain, package: schoolPackage, phone, email, tagline, address, logo_url, platform_fee, transaction_fee, allowed_features, package_id })
      .eq('id', req.params.id);

    if (error) throw error;
    res.json({ message: 'School updated' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// PATCH /api/superadmin/schools/:id/admin
router.patch('/schools/:id/admin', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }
    
    const { admin_id, first_name, last_name, email, phone, password, image_url, role } = req.body;
    const updateData = { first_name, last_name, email: email?.toLowerCase(), phone, image_url, name: `${first_name} ${last_name}` };
    
    if (password) {
      const salt = await bcrypt.genSalt(10);
      updateData.password = await bcrypt.hash(password, salt);
    }

    if (admin_id) {
      // Update existing admin
      const { error } = await supabase
        .from('admins')
        .update(updateData)
        .eq('id', admin_id)
        .eq('school_id', req.params.id);

      if (error) throw error;
      res.json({ message: 'Admin updated' });
    } else {
      // Insert new admin/principal
      if (!password) {
        const salt = await bcrypt.genSalt(10);
        updateData.password = await bcrypt.hash('School@123', salt);
      }
      updateData.role = role || 'principal';
      updateData.school_id = req.params.id;
      updateData.is_approved = true;

      const { error } = await supabase
        .from('admins')
        .insert(updateData);

      if (error) throw error;
      res.json({ message: 'Admin created' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// DELETE /api/superadmin/schools/:id
router.delete('/schools/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    // Delete associated admins first
    await supabase.from('admins').delete().eq('school_id', req.params.id);
    
    // Delete school settings
    await supabase.from('site_settings').delete().eq('school_id', req.params.id);
    
    // Delete the school
    const { error } = await supabase.from('schools').delete().eq('id', req.params.id);

    if (error) throw error;
    res.json({ message: 'School deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// GET /api/superadmin/schools/:id/settings
router.get('/schools/:id/settings', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const { data: settings, error } = await supabase
      .from('site_settings')
      .select('*')
      .eq('school_id', req.params.id)
      .single();

    if (error && error.code !== 'PGRST116') throw error; // ignore no rows
    res.json(settings || {});
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

const contentRouter = require('./content');

// PUT /api/superadmin/schools/:id/settings
router.put('/schools/:id/settings', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const { services_visibility } = req.body;
    const { error } = await supabase
      .from('site_settings')
      .update({ services_visibility })
      .eq('school_id', req.params.id);

    if (error) throw error;
    
    // Invalidate the content cache for this school so the frontend reflects changes instantly
    contentRouter.clearCache(req.params.id);

    res.json({ message: 'Settings updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// --- PACKAGES MANAGEMENT ---
// GET /api/superadmin/packages
router.get('/packages', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') return res.status(403).json({ message: 'Forbidden' });
    const { data, error } = await supabase.from('packages').select('*').order('created_at', { ascending: true });
    if (error) throw error;
    res.json(data);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
});

// POST /api/superadmin/packages
router.post('/packages', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') return res.status(403).json({ message: 'Forbidden' });
    const { name, features, max_students, max_staff, monthly_price, annual_price, gst_percentage } = req.body;
    const payload = {
      name,
      features,
      ...(max_students !== undefined && { max_students: Number(max_students) || 500 }),
      ...(max_staff !== undefined && { max_staff: Number(max_staff) || 50 }),
      ...(monthly_price !== undefined && { monthly_price: Number(monthly_price) || 0 }),
      ...(annual_price !== undefined && { annual_price: Number(annual_price) || 0 }),
      ...(gst_percentage !== undefined && { gst_percentage: Number(gst_percentage) ?? 18 }),
    };
    const { data, error } = await supabase.from('packages').insert(payload).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
});

// PUT /api/superadmin/packages/:id
router.put('/packages/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') return res.status(403).json({ message: 'Forbidden' });
    const { name, features, max_students, max_staff, monthly_price, annual_price, gst_percentage } = req.body;
    const updates = { name, features };
    if (max_students !== undefined) updates.max_students = Number(max_students) || 500;
    if (max_staff !== undefined) updates.max_staff = Number(max_staff) || 50;
    if (monthly_price !== undefined) updates.monthly_price = Number(monthly_price) || 0;
    if (annual_price !== undefined) updates.annual_price = Number(annual_price) || 0;
    if (gst_percentage !== undefined) updates.gst_percentage = Number(gst_percentage) ?? 18;
    const { data, error } = await supabase.from('packages').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
});

// DELETE /api/superadmin/packages/:id
router.delete('/packages/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') return res.status(403).json({ message: 'Forbidden' });
    const { error } = await supabase.from('packages').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Package deleted' });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
});

// --- BULK ID CARD DATA ---
// GET /api/superadmin/schools/:id/id-cards-data
router.get('/schools/:id/id-cards-data', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') return res.status(403).json({ message: 'Forbidden' });
    const { id } = req.params;
    
    // Fetch students from unified 3-part centralized directory
    const { data: rawStudents } = await listCentralStudents(supabase, {
      schoolId: id,
      status: 'all',
      all: true,
    });

    const students = (rawStudents || []).map((s) => ({
      id: s.id,
      student_name: s.student_name,
      admission_id: s.admission_id,
      roll_number: s.roll_number,
      grade: s.grade,
      section: s.section,
      blood_group: s.blood_group,
      guardian_name: s.guardian_name,
      contact_number: s.contact_number,
      address: s.address,
      date_of_birth: s.date_of_birth,
      class_name: s.grade,
      dob: s.date_of_birth,
      photo_url: s.photo_url || null,
    }));

    // Fetch staff
    const { data: rawStaff, error: staffError } = await supabase
      .from('staff')
      .select('id, name, role, job_profile, blood_group, phone, address, dob, photo_url');
    if (staffError) throw staffError;

    const staff = (rawStaff || []).map(st => ({
      ...st,
      department: st.job_profile || st.role || 'General',
      employee_id: st.id
    }));

    // Fetch school settings for the ID card header/logo
    const { data: settings, error: settingsError } = await supabase
      .from('site_settings')
      .select('school_name, logo, phone, email, office_address')
      .eq('school_id', id)
      .single();

    res.json({ students: students || [], staff: staff || [], schoolProfile: settings || {} });
  } catch (error) {
    console.error('ID Card Data Error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ================= DOMAIN REQUESTS =================

router.get('/domains', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('domain_purchases')
      .select('*, schools(name, subdomain)')
      .order('purchased_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to fetch domain requests' });
  }
});

// @desc    Approve Domain Request & Upload Invoice
// @route   POST /api/superadmin/domains/:id/approve
router.post('/domains/:id/approve', protect, authorize('superadmin'), upload.single('invoice'), async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Fetch domain request
    const { data: request, error: requestError } = await supabase
      .from('domain_purchases')
      .select('*')
      .eq('id', id)
      .single();

    if (requestError || !request) return res.status(404).json({ message: 'Domain request not found' });
    if (request.status === 'Active') return res.status(400).json({ message: 'Domain already approved' });

    // 2. Fetch school wallet
    const { data: wallet, error: walletError } = await supabase
      .from('school_wallets')
      .select('*')
      .eq('school_id', request.school_id)
      .single();

    if (walletError || !wallet) return res.status(404).json({ message: 'School wallet not found' });

    if (wallet.balance < request.cost) {
      return res.status(400).json({ message: 'Not enough wallet balance' });
    }

    // 3. Upload invoice to Cloudinary if provided
    let invoiceUrl = null;
    if (req.file) {
      invoiceUrl = await uploadToCloudinary(req.file, null, 'domain_invoices');
    }

    const newBalance = wallet.balance - request.cost;

    // 4. Update Wallet, Ledger & Domain Status
    const { error: updateWalletError } = await supabase
      .from('school_wallets')
      .update({ balance: newBalance, last_updated: new Date() })
      .eq('id', wallet.id);
    if (updateWalletError) throw updateWalletError;

    const { error: ledgerError } = await supabase
      .from('wallet_ledger')
      .insert([{
        school_id: request.school_id,
        type: 'debit',
        amount: request.cost,
        balance_after: newBalance,
        reference_type: 'domain_purchase',
        reference_id: request.id,
        description: `Domain Purchase: ${request.domain_name}`
      }]);
    if (ledgerError) throw ledgerError;

    const { error: updateDomainError } = await supabase
      .from('domain_purchases')
      .update({ status: 'Active', invoice_url: invoiceUrl })
      .eq('id', request.id)
      .select()
      .single();
    if (updateDomainError) throw updateDomainError;

    // 5. Email Notification
    const { data: admin, error: adminError } = await supabase
      .from('admins')
      .select('email, name')
      .eq('school_id', request.school_id)
      .limit(1)
      .single();

    if (!adminError && admin && admin.email) {
      const { sendEmail } = require('../utils/mailer');
      const invoiceHtml = `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
          <h2 style="color: #6366F1;">Domain Purchase Approved</h2>
          <p>Hello ${admin.name},</p>
          <p>Your request for the custom domain <strong>${request.domain_name}</strong> has been approved and activated.</p>
          <hr />
          <h3>Invoice Details</h3>
          <table style="width: 100%; text-align: left; margin-bottom: 20px;">
            <tr><th>Domain</th><td>${request.domain_name}</td></tr>
            <tr><th>Amount Deducted</th><td>₹${request.cost}</td></tr>
            <tr><th>Wallet Balance After</th><td>₹${newBalance}</td></tr>
          </table>
          ${invoiceUrl ? `<p><a href="${invoiceUrl}" target="_blank" style="background-color: #6366F1; color: white; padding: 10px 15px; text-decoration: none; border-radius: 5px; display: inline-block;">View Official Invoice</a></p>` : ''}
          <p>Thank you for using VidyaBarta SaaS!</p>
        </div>
      `;
      
      const attachments = [];
      if (req.file) {
        attachments.push({
          filename: req.file.originalname,
          content: req.file.buffer
        });
      }

      try {
        await sendEmail({
          from: process.env.EMAIL_USER,
          to: admin.email,
          subject: `Invoice: Domain Approved - ${request.domain_name}`,
          html: invoiceHtml,
          attachments: attachments.length > 0 ? attachments : undefined
        });
      } catch(emailErr) {
        console.error('Failed to send invoice email:', emailErr);
      }
    }

    res.json(updateDomainError ? {} : updateDomainError); // Send success response
  } catch (err) {
    console.error('Domain approval error:', err);
    res.status(500).json({ message: 'Failed to approve domain request' });
  }
});

// @desc    Reject Domain Request
// @route   POST /api/superadmin/domains/:id/reject
router.post('/domains/:id/reject', protect, authorize('superadmin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason) return res.status(400).json({ message: 'Rejection reason is required' });

    const { data: request, error: requestError } = await supabase
      .from('domain_purchases')
      .select('*')
      .eq('id', id)
      .single();

    if (requestError || !request) return res.status(404).json({ message: 'Domain request not found' });
    if (request.status === 'Active') return res.status(400).json({ message: 'Domain already approved' });

    // Update the request status to Rejected instead of deleting
    const { error: updateError } = await supabase
      .from('domain_purchases')
      .update({ status: 'Rejected' })
      .eq('id', id);

    if (updateError) throw updateError;


    // Email Notification
    const { data: admin, error: adminError } = await supabase
      .from('admins')
      .select('email, name')
      .eq('school_id', request.school_id)
      .limit(1)
      .single();

    if (!adminError && admin && admin.email) {
      const { sendEmail } = require('../utils/mailer');
      const html = `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
          <h2 style="color: #EF4444;">Domain Request Rejected</h2>
          <p>Hello ${admin.name},</p>
          <p>Your request for the custom domain <strong>${request.domain_name}</strong> was rejected.</p>
          <p><strong>Reason:</strong> ${reason}</p>
          <p>Your wallet has not been charged. If you need assistance, please contact support.</p>
        </div>
      `;
      try {
        await sendEmail({
          from: process.env.EMAIL_USER,
          to: admin.email,
          subject: `Domain Request Rejected - ${request.domain_name}`,
          html: html
        });
      } catch(emailErr) {
        console.error('Failed to send rejection email:', emailErr);
      }
    }

    res.json({ message: 'Domain request rejected successfully' });
  } catch (err) {
    console.error('Domain rejection error:', err);
    res.status(500).json({ message: 'Failed to reject domain request' });
  }
});

// ==========================================
// DEFAULT EXAMS & TIMETABLES (SUPER ADMIN)
// ==========================================

// Fixed System Exam Templates
const FIXED_EXAM_TEMPLATES = [
  { name: 'Periodic Assessment', type: 'Offline', category: 'periodic_assessment', default_start_time: '08:30:00', default_end_time: '10:30:00' },
  { name: 'Terminal Assessment', type: 'Offline', category: 'terminal_examination', default_start_time: '08:30:00', default_end_time: '11:30:00' }
];

const DEFAULT_PERIODIC_PLACEHOLDERS = [
  { subject: 'Core 1', day_offset: 0, order_index: 0, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Core 2', day_offset: 1, order_index: 1, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Core 3', day_offset: 2, order_index: 2, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Core 4', day_offset: 3, order_index: 3, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'MIL', day_offset: 4, order_index: 4, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Elective 1', day_offset: 5, order_index: 5, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Core 5', day_offset: 6, order_index: 6, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 },
  { subject: 'Elective 2', day_offset: 7, order_index: 7, start_time: '08:30:00', end_time: '10:30:00', total_marks: 50, passing_marks: 20 }
];

const DEFAULT_TERMINAL_PLACEHOLDERS = [
  { subject: 'Grading 1', day_offset: 0, order_index: 0, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Grading 2', day_offset: 1, order_index: 1, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Core 1', day_offset: 2, order_index: 2, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Core 2', day_offset: 3, order_index: 3, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Core 3', day_offset: 4, order_index: 4, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Core 4', day_offset: 5, order_index: 5, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'MIL', day_offset: 6, order_index: 6, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Elective 1', day_offset: 7, order_index: 7, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Core 5', day_offset: 8, order_index: 8, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Elective 2', day_offset: 9, order_index: 9, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 },
  { subject: 'Minor', day_offset: 10, order_index: 10, start_time: '08:30:00', end_time: '11:30:00', total_marks: 100, passing_marks: 40 }
];

// Helper to ensure strictly the 2 fixed templates exist in DB
const ensureFixedDefaultExams = async () => {
  try {
    const { data: existing } = await supabase.from('default_exams').select('*');
    if (!existing || existing.length === 0) {
      const { data: created } = await supabase.from('default_exams').insert(FIXED_EXAM_TEMPLATES).select();
      if (created) {
        for (const ex of created) {
          const placeholders = ex.category === 'periodic_assessment' ? DEFAULT_PERIODIC_PLACEHOLDERS : DEFAULT_TERMINAL_PLACEHOLDERS;
          await supabase.from('default_exam_timetables').insert(
            placeholders.map(p => ({ ...p, default_exam_id: ex.id, has_practical: false }))
          );
        }
      }
    } else {
      // Sync names and enforce type 'Offline'
      for (const fixed of FIXED_EXAM_TEMPLATES) {
        const found = existing.find(e => e.category === fixed.category);
        if (found) {
          if (found.name !== fixed.name || found.type !== 'Offline') {
            await supabase.from('default_exams').update({ name: fixed.name, type: 'Offline' }).eq('id', found.id);
          }
          // Verify if timetables exist
          const { data: tt } = await supabase.from('default_exam_timetables').select('id').eq('default_exam_id', found.id).limit(1);
          if (!tt || tt.length === 0) {
            const placeholders = found.category === 'periodic_assessment' ? DEFAULT_PERIODIC_PLACEHOLDERS : DEFAULT_TERMINAL_PLACEHOLDERS;
            await supabase.from('default_exam_timetables').insert(
              placeholders.map(p => ({ ...p, default_exam_id: found.id, has_practical: false }))
            );
          }
        } else {
          const { data: newExam } = await supabase.from('default_exams').insert([fixed]).select().single();
          if (newExam) {
            const placeholders = newExam.category === 'periodic_assessment' ? DEFAULT_PERIODIC_PLACEHOLDERS : DEFAULT_TERMINAL_PLACEHOLDERS;
            await supabase.from('default_exam_timetables').insert(
              placeholders.map(p => ({ ...p, default_exam_id: newExam.id, has_practical: false }))
            );
          }
        }
      }
    }
  } catch (err) {
    console.warn('[ENSURE FIXED DEFAULT EXAMS ERROR]:', err.message);
  }
};

// GET /api/superadmin/default-exams
router.get('/default-exams', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    await ensureFixedDefaultExams();

    const { data: defaultExams, error } = await supabase
      .from('default_exams')
      .select('*, default_exam_timetables(*)')
      .in('name', ['Periodic Assessment', 'Terminal Assessment'])
      .order('order_index', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) throw error;
    res.json(defaultExams || []);
  } catch (error) {
    console.error('[GET DEFAULT EXAMS ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// POST /api/superadmin/default-exams - LOCKED to strictly the two fixed templates
router.post('/default-exams', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    return res.status(400).json({ 
      message: "Exam templates are strictly fixed to 'Periodic Assessment' and 'Terminal Assessment' (Offline). Custom template creation is disabled." 
    });
  } catch (error) {
    console.error('[CREATE DEFAULT EXAM ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// PUT /api/superadmin/default-exams/:id
router.put('/default-exams/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const { description, class_levels, default_start_time, default_end_time, is_active } = req.body;

    // Check existing exam
    const { data: currentExam, error: fetchErr } = await supabase
      .from('default_exams')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchErr || !currentExam) {
      return res.status(404).json({ message: 'Default exam template not found' });
    }

    // Name is locked to the fixed canonical template names
    const canonicalName = currentExam.category === 'periodic_assessment' ? 'Periodic Assessment' : 'Terminal Assessment';

    const updatePayload = {
      name: canonicalName,
      type: 'Offline',
      description: description || null,
      class_levels: class_levels || [],
      default_start_time: default_start_time || '08:30',
      default_end_time: default_end_time || (currentExam.category === 'periodic_assessment' ? '10:30' : '11:30'),
      is_active: is_active ?? true,
      updated_at: new Date().toISOString()
    };

    const { data: updatedExam, error } = await supabase
      .from('default_exams')
      .update(updatePayload)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) throw error;
    res.json(updatedExam);
  } catch (error) {
    console.error('[UPDATE DEFAULT EXAM ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// DELETE /api/superadmin/default-exams/:id - DISABLED for fixed templates
router.delete('/default-exams/:id', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    return res.status(400).json({ 
      message: "Default exam templates ('Periodic Assessment' and 'Terminal Assessment') are fixed system templates and cannot be deleted." 
    });
  } catch (error) {
    console.error('[DELETE DEFAULT EXAM ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// GET /api/superadmin/default-exams/:id/timetable
router.get('/default-exams/:id/timetable', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const { data: timetables, error } = await supabase
      .from('default_exam_timetables')
      .select('*')
      .eq('default_exam_id', req.params.id)
      .order('order_index', { ascending: true });

    if (error) throw error;
    res.json(timetables || []);
  } catch (error) {
    console.error('[GET DEFAULT EXAM TIMETABLE ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// POST /api/superadmin/default-exams/:id/timetable (save routine)
router.post('/default-exams/:id/timetable', protect, async (req, res) => {
  try {
    if (req.user.role !== 'developer' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Forbidden: Superadmin access only' });
    }

    const { timetableData } = req.body;
    const defaultExamId = req.params.id;

    // Fetch exam category to enforce proper default marks (50 for periodic, 100 for terminal)
    const { data: examData } = await supabase
      .from('default_exams')
      .select('category, default_start_time, default_end_time')
      .eq('id', defaultExamId)
      .single();

    const isPeriodic = examData?.category === 'periodic_assessment';
    const categoryDefaultTotal = isPeriodic ? 50 : 100;
    const categoryDefaultPass = isPeriodic ? 20 : 40;

    // Delete existing items for this default exam
    await supabase.from('default_exam_timetables').delete().eq('default_exam_id', defaultExamId);

    if (timetableData && Array.isArray(timetableData) && timetableData.length > 0) {
      const inserts = timetableData.map((t, idx) => ({
        default_exam_id: defaultExamId,
        subject: t.subject,
        sub_subject: t.sub_subject || null,
        class_level: t.class_level || null,
        order_index: t.order_index ?? idx,
        day_offset: t.day_offset ?? idx,
        start_time: t.start_time || examData?.default_start_time || '08:30',
        end_time: t.end_time || examData?.default_end_time || '10:30',
        total_marks: t.total_marks || categoryDefaultTotal,
        passing_marks: t.passing_marks || categoryDefaultPass,
        has_practical: t.has_practical || false,
        theory_marks: t.theory_marks || null,
        theory_passing_marks: t.theory_passing_marks || null,
        practical_marks: t.practical_marks || null,
        practical_passing_marks: t.practical_passing_marks || null
      }));

      const { error } = await supabase.from('default_exam_timetables').insert(inserts);
      if (error) throw error;
    }

    const { data: updatedList, error: fetchError } = await supabase
      .from('default_exam_timetables')
      .select('*')
      .eq('default_exam_id', defaultExamId)
      .order('order_index', { ascending: true });

    if (fetchError) throw fetchError;
    res.json({ message: 'Default exam timetable saved successfully', timetable: updatedList });
  } catch (error) {
    console.error('[SAVE DEFAULT EXAM TIMETABLE ERROR]:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
