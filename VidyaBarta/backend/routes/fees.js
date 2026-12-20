const express = require('express');
const router = express.Router();
const multer = require('multer');
const supabase = require('../config/supabase');
const { protect } = require('../middleware/auth');
const { calculateStudentFee } = require('../utils/feeCalculator');
const { getEquivalentClasses, parseStudentClass } = require('../utils/classMapping');
const {
  listSchoolFines,
  createStudentFines,
  updateStudentFineStatus,
  deleteStudentFine,
  getUnpaidStudentFines,
} = require('../utils/studentFinesStore');
const {
  updateCentralStudentFeeState,
  syncCentralStudentFeeSummary,
} = require('../services/centralStudentService');
const { sanitizeFilterValue } = require('../utils/sanitizeFilter');
const { 
  parseBankStatementCsv, 
  matchTransactionsWithStatement, 
  calculate48HourSLA,
  cleanUtr 
} = require('../utils/bankStatementReconciler');

// In-memory multer storage for bank statement CSV upload
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// @desc    Get Fee Structures for School
// @route   GET /api/fees/structures
// @access  Private (Admin)
router.get('/structures', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) return res.status(403).json({ message: 'Forbidden' });
    const { data, error } = await supabase.from('fee_structures').select('*').eq('school_id', req.user.school_id);
    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Update Fee Structure
// @route   PUT /api/fees/structures/:class_level
// @access  Private (Admin)
router.put('/structures/:class_level', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) return res.status(403).json({ message: 'Forbidden' });
    const { base_tuition_fee, admission_fee, subject_fees, semester_fees, fee_components, semesters_count } = req.body;
    
    // Prepare combined subject_fees JSONB
    let combinedSubjectFees = (typeof subject_fees === 'object' && subject_fees !== null) ? { ...subject_fees } : {};
    if (semester_fees) {
      combinedSubjectFees.semester_fees = semester_fees;
    }
    if (fee_components) {
      combinedSubjectFees.fee_components = fee_components;
    }
    if (semesters_count) {
      combinedSubjectFees.semesters_count = semesters_count;
    }

    // Default base tuition & admission from semester 1 if not explicitly provided
    const tuition = base_tuition_fee !== undefined && base_tuition_fee !== '' 
      ? parseFloat(base_tuition_fee) || 0
      : (parseFloat(semester_fees?.['1']?.tuition_fee) || 0);

    const admission = admission_fee !== undefined && admission_fee !== ''
      ? parseFloat(admission_fee) || 0
      : (parseFloat(semester_fees?.['1']?.new_admission_fees) || 0);

    const schoolId = req.user.school_id || 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a';

    // Upsert structure
    const { data, error } = await supabase.from('fee_structures').upsert({
      school_id: schoolId,
      class_level: req.params.class_level,
      base_tuition_fee: tuition,
      admission_fee: admission,
      subject_fees: combinedSubjectFees,
      updated_at: new Date()
    }, { onConflict: 'school_id, class_level' }).select().single();

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Copy Fee Structure to Other Classes
// @route   POST /api/fees/structures/copy
// @access  Private (Admin)
router.post('/structures/copy', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) return res.status(403).json({ message: 'Forbidden' });
    const { source_class_level, target_class_levels, structure } = req.body;
    const schoolId = req.user.school_id || 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a';

    if (!Array.isArray(target_class_levels) || target_class_levels.length === 0) {
      return res.status(400).json({ message: 'Target class levels array is required' });
    }

    let sourceData = structure;
    if (!sourceData && source_class_level) {
      const { data: found } = await supabase
        .from('fee_structures')
        .select('*')
        .eq('school_id', schoolId)
        .eq('class_level', source_class_level)
        .maybeSingle();
      sourceData = found;
    }

    if (!sourceData) {
      return res.status(404).json({ message: 'Source fee structure not found' });
    }

    const rows = target_class_levels.map(targetClass => ({
      school_id: schoolId,
      class_level: targetClass,
      base_tuition_fee: sourceData.base_tuition_fee || 0,
      admission_fee: sourceData.admission_fee || 0,
      subject_fees: sourceData.subject_fees || {},
      updated_at: new Date()
    }));

    const { data, error } = await supabase
      .from('fee_structures')
      .upsert(rows, { onConflict: 'school_id, class_level' })
      .select();

    if (error) throw error;
    res.json({ message: `Fee structure copied to ${rows.length} class(es) successfully`, data });
  } catch (error) {
    res.status(500).json({ message: 'Server error copying fee structure', error: error.message });
  }
});

// @desc    Get School Bank Details (Admin)
// @route   GET /api/fees/bank-details
// @access  Private (Admin)
router.get('/bank-details', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) return res.status(403).json({ message: 'Forbidden' });
    const { data, error } = await supabase.from('school_bank_details').select('*').eq('school_id', req.user.school_id).maybeSingle();
    if (error) throw error;
    res.json(data || {});
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Get Public School Bank & UPI Details (For Student Dues Payment)
// @route   GET /api/fees/public-bank-details
// @access  Public
router.get('/public-bank-details', async (req, res) => {
  try {
    let school_id = req.query.school_id;
    if (!school_id && req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      try {
        const jwt = require('jsonwebtoken');
        const token = req.headers.authorization.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { data: stu } = await supabase.from('students').select('school_id').eq('id', decoded.id).single();
        if (stu) school_id = stu.school_id;
      } catch (e) {}
    }

    let query = supabase.from('school_bank_details').select('*');
    if (school_id) {
      query = query.eq('school_id', school_id);
    }
    const { data: bankData } = await query.maybeSingle();

    let schoolName = 'Holy Name Higher Secondary School';
    if (school_id) {
      const { data: school } = await supabase.from('schools').select('name').eq('id', school_id).maybeSingle();
      if (school?.name) schoolName = school.name;
    }

    const upiId = bankData?.upi_id || 'holyname.fees@sbi';

    res.json({
      school_name: schoolName,
      account_holder_name: bankData?.account_holder_name || schoolName,
      account_number: bankData?.account_number || '',
      ifsc_code: bankData?.ifsc_code || '',
      bank_name: bankData?.bank_name || 'State Bank of India',
      upi_id: upiId,
      instructions: 'Pay via any UPI app (GPay, PhonePe, Paytm, BHIM) or Net Banking / IMPS. Copy your 12-digit UPI Reference / UTR Number and paste it to submit for bank statement verification (verified within 48 hours).'
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Update School Bank Details
// @route   PUT /api/fees/bank-details
// @access  Private (Admin)
router.put('/bank-details', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) return res.status(403).json({ message: 'Forbidden' });
    const { account_number, ifsc_code, account_holder_name, upi_id, bank_name } = req.body;
    
    const { data, error } = await supabase.from('school_bank_details').upsert({
      school_id: req.user.school_id,
      account_number,
      ifsc_code,
      account_holder_name,
      upi_id: upi_id || null,
      bank_name: bank_name || null,
      updated_at: new Date()
    }, { onConflict: 'school_id' }).select().single();

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Get Student Dues (For Student Portal)
// @route   GET /api/fees/my-dues
// @access  Public (Student)
router.get('/my-dues', async (req, res) => {
  try {
    const { quarter, isNewAdmission, admissionId, contactNumber } = req.query;
    let studentId, studentName, schoolId;

    // Check for auth header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      try {
        const jwt = require('jsonwebtoken');
        const token = req.headers.authorization.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        const { data: stu } = await supabase.from('students').select('id, student_name, school_id').eq('id', decoded.id).single();
        if (stu) {
          studentId = stu.id;
          studentName = stu.student_name;
          schoolId = stu.school_id;
        }
      } catch (e) {
        // Fallback to query
      }
    }

    if (!studentId) {
      if (!admissionId || !contactNumber) {
        return res.status(400).json({ message: 'Admission ID and Contact Number are required' });
      }

      // Verify student
      const { data: student, error } = await supabase
        .from('students')
        .select('id, student_name, school_id')
        .eq('admission_id', admissionId)
        .eq('contact_number', contactNumber)
        .maybeSingle();

      if (error || !student) {
        return res.status(404).json({ message: 'Student not found with provided credentials' });
      }

      studentId = student.id;
      studentName = student.student_name;
      schoolId = student.school_id;
    }

    const fee_record_id = `QUARTER-${quarter}`;

    // Check recent transaction status (paid or pending verification)
    const { data: txList } = await supabase
      .from('transactions')
      .select('*')
      .eq('student_id', studentId)
      .eq('fee_record_id', fee_record_id)
      .order('created_at', { ascending: false })
      .limit(1);

    const latestTx = txList && txList.length > 0 ? txList[0] : null;

    const feeDetails = await calculateStudentFee(studentId, parseInt(quarter) || 1, isNewAdmission === 'true');
    feeDetails.student_name = studentName;
    feeDetails.fee_record_id = fee_record_id;
    feeDetails.school_id = schoolId;
    feeDetails.student_id = studentId;

    if (latestTx && ['Success', 'completed', 'Verified'].includes(latestTx.status)) {
      feeDetails.isPaid = true;
      feeDetails.isPending = false;
      feeDetails.paymentStatus = 'Paid';
      feeDetails.transaction = latestTx;
    } else if (latestTx && ['pending', 'Pending', 'pending_verification'].includes(latestTx.status)) {
      feeDetails.isPaid = false;
      feeDetails.isPending = true;
      feeDetails.paymentStatus = 'Pending Verification';
      const sla = calculate48HourSLA(latestTx.created_at);
      feeDetails.transaction = {
        ...latestTx,
        sla
      };
    } else if (latestTx && ['rejected', 'Failed', 'failed'].includes(latestTx.status)) {
      feeDetails.isPaid = false;
      feeDetails.isPending = false;
      feeDetails.paymentStatus = 'Rejected';
      feeDetails.transaction = latestTx;
    } else {
      feeDetails.isPaid = false;
      feeDetails.isPending = false;
      feeDetails.paymentStatus = 'Unpaid';
      feeDetails.transaction = null;
    }
    
    res.json(feeDetails);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Create SBI Epay Order (Mock)
// @route   POST /api/fees/checkout
// @access  Public (Student)
router.post('/checkout', async (req, res) => {
  try {
    const { admissionId, contactNumber, quarter, isNewAdmission } = req.body;
    if (!admissionId || !contactNumber) {
      return res.status(400).json({ message: 'Admission ID and Contact Number are required' });
    }

    // Verify student
    const { data: student, error: studentError } = await supabase
      .from('students')
      .select('id, school_id')
      .eq('admission_id', admissionId)
      .eq('contact_number', contactNumber)
      .maybeSingle();

    if (studentError || !student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    
    // 1. Calculate actual dues from backend
    const feeDetails = await calculateStudentFee(student.id, quarter, isNewAdmission);
    
    if (feeDetails.total <= 0) {
      return res.status(400).json({ message: 'No dues to pay' });
    }

    // 2. Calculate splits
    const gross_amount = feeDetails.total;
    const platform_fee_amount = (gross_amount * (feeDetails.platformFeePct || 0)) / 100;
    const transaction_fee_amount = (gross_amount * (feeDetails.transactionFeePct || 0)) / 100;
    const net_to_school = gross_amount - platform_fee_amount - transaction_fee_amount;

    // 3. Record transaction (Mocking the SBI Epay creation step and immediate success)
    const { data: transaction, error } = await supabase.from('transactions').insert({
      school_id: student.school_id,
      student_id: student.id,
      gross_amount,
      platform_fee_amount,
      transaction_fee_amount,
      net_to_school,
      status: 'Success', // Mocking success immediately for testing
      payment_method: 'UPI',
      sbi_reference_id: 'SBI' + Date.now()
    }).select().single();

    if (error) throw error;

    // ── Credit the school's escrow wallet ──
    let { data: wallet } = await supabase
      .from('school_wallets')
      .select('*')
      .eq('school_id', student.school_id)
      .single();

    if (wallet) {
      const newBalance = Number(wallet.balance) + net_to_school;
      await supabase
        .from('school_wallets')
        .update({ balance: newBalance, last_updated: new Date() })
        .eq('id', wallet.id);

      // Record credit in ledger
      await supabase.from('wallet_ledger').insert({
        school_id: student.school_id,
        type: 'credit',
        amount: net_to_school,
        balance_after: newBalance,
        reference_type: 'fee_payment',
        reference_id: transaction.id,
        description: `Fee payment received (₹${gross_amount} gross, ₹${net_to_school} net)`
      });
    } else {
      // Create wallet with initial balance
      await supabase
        .from('school_wallets')
        .insert([{ school_id: student.school_id, balance: net_to_school }]);

      await supabase.from('wallet_ledger').insert({
        school_id: student.school_id,
        type: 'credit',
        amount: net_to_school,
        balance_after: net_to_school,
        reference_type: 'fee_payment',
        reference_id: transaction.id,
        description: `Fee payment received — wallet created (₹${gross_amount} gross, ₹${net_to_school} net)`
      });
    }
    
    res.json({ message: 'Payment Successful', transaction });
  } catch (error) {
    res.status(500).json({ message: 'Checkout failed', error: error.message });
  }
});

// @desc    Submit Transaction ID for Manual / Bank Statement Verification
// @route   POST /api/fees/submit-transaction
// @access  Public (Student)
router.post('/submit-transaction', async (req, res) => {
  try {
    const { 
      admissionId, 
      contactNumber, 
      studentId: reqStudentId,
      quarter, 
      fee_record_id,
      transactionId, 
      paymentMethod = 'UPI',
      paymentDate,
      notes 
    } = req.body;

    if (!transactionId || String(transactionId).trim().length < 6) {
      return res.status(400).json({ 
        message: 'A valid Transaction ID / UTR number (at least 6 characters) is required.' 
      });
    }

    const cleanTxId = cleanUtr(transactionId);
    let studentId = reqStudentId;
    let student;

    // Check student token if present
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      try {
        const jwt = require('jsonwebtoken');
        const token = req.headers.authorization.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { data: stu } = await supabase.from('students').select('*').eq('id', decoded.id).single();
        if (stu) {
          studentId = stu.id;
          student = stu;
        }
      } catch (e) {}
    }

    if (!student) {
      if (!admissionId || !contactNumber) {
        return res.status(400).json({ message: 'Admission ID and Contact Number are required' });
      }

      const { data: foundStudent, error: sErr } = await supabase
        .from('students')
        .select('*')
        .eq('admission_id', admissionId)
        .eq('contact_number', contactNumber)
        .maybeSingle();

      if (sErr || !foundStudent) {
        return res.status(404).json({ message: 'Student not found with provided credentials' });
      }
      student = foundStudent;
      studentId = foundStudent.id;
    }

    const targetFeeRecordId = fee_record_id || `QUARTER-${quarter || 1}`;

    // 1. UNIQUE CHECK: Check if this transaction ID has already been recorded in the database
    // We check both raw and cleaned UTR in sbi_reference_id and order_id
    const safeCleanTx = sanitizeFilterValue(cleanTxId);
    const safeRawTx = sanitizeFilterValue(transactionId.trim());
    const { data: existingTxns } = await supabase
      .from('transactions')
      .select('id, sbi_reference_id, student_id, status, created_at')
      .or(`sbi_reference_id.eq.${safeCleanTx},sbi_reference_id.eq.${safeRawTx}`)
      .limit(1);

    if (existingTxns && existingTxns.length > 0) {
      return res.status(400).json({
        message: `This Transaction ID (${transactionId}) has already been recorded in the database. Each transaction ID can only be saved once. If you believe this is an error, please contact school administration.`
      });
    }

    // 2. DUPLICATE PENDING CHECK: Check if student already has a pending or completed transaction for this fee record
    const { data: currentFeeTxns } = await supabase
      .from('transactions')
      .select('id, sbi_reference_id, status, created_at')
      .eq('student_id', studentId)
      .eq('fee_record_id', targetFeeRecordId)
      .order('created_at', { ascending: false })
      .limit(1);

    const activeTx = currentFeeTxns && currentFeeTxns.length > 0 ? currentFeeTxns[0] : null;

    if (activeTx) {
      if (['Success', 'completed', 'Verified'].includes(activeTx.status)) {
        return res.status(400).json({
          message: 'This fee schedule has already been paid and verified.'
        });
      }
      if (['pending', 'Pending', 'pending_verification'].includes(activeTx.status)) {
        return res.status(400).json({
          message: `A payment with Transaction ID (${activeTx.sbi_reference_id}) is already pending verification for this fee. Verification is completed within 48 hours via bank statement reconciliation.`
        });
      }
    }

    // 3. Compute payable fee amount
    const feeDetails = await calculateStudentFee(studentId, parseInt(quarter) || 1, false);
    const gross_amount = feeDetails.total > 0 ? feeDetails.total : (Number(req.body.amount) || 0);

    if (gross_amount <= 0) {
      return res.status(400).json({ message: 'No dues found to pay for this schedule.' });
    }

    // 4. Record the pending transaction
    const insertPayload = {
      school_id: student.school_id,
      student_id: studentId,
      fee_record_id: targetFeeRecordId,
      gross_amount,
      platform_fee_amount: 0,
      transaction_fee_amount: 0,
      net_to_school: gross_amount,
      status: 'pending',
      payment_method: paymentMethod || 'UPI',
      sbi_reference_id: cleanTxId,
      order_id: cleanTxId
    };

    const { data: newTx, error: insertError } = await supabase
      .from('transactions')
      .insert(insertPayload)
      .select()
      .single();

    if (insertError) {
      console.error('Error inserting transaction:', insertError);
      throw insertError;
    }

    res.json({
      success: true,
      message: 'Transaction ID saved successfully! Payment is pending in your account and admin portal for up to 48 hours until verified against bank statement reconciliation.',
      transaction: newTx,
      slaNotice: '48-hour verification window initiated. Please check back after bank statement reconciliation.'
    });
  } catch (error) {
    console.error('Submit transaction error:', error);
    res.status(500).json({ message: 'Failed to submit transaction', error: error.message });
  }
});

// @desc    Get School Transactions
// @route   GET /api/fees/transactions
// @access  Private (Admin)
router.get('/transactions', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { status } = req.query;
    let query = supabase
      .from('transactions')
      .select('*, students(student_name, grade, admission_id, contact_number)')
      .eq('school_id', req.user.school_id)
      .order('created_at', { ascending: false });

    if (status === 'pending') {
      query = query.in('status', ['pending', 'Pending', 'pending_verification']);
    } else if (status === 'verified') {
      query = query.in('status', ['Success', 'completed', 'Verified']);
    } else if (status === 'rejected') {
      query = query.in('status', ['rejected', 'Failed', 'failed']);
    }

    const { data, error } = await query;
    if (error) throw error;

    // Decorate transactions with 48h SLA metrics and fallback student info
    const transactionsWithSLA = (data || []).map(tx => {
      const isPending = ['pending', 'Pending', 'pending_verification'].includes(tx.status);
      
      let studentObj = tx.students;
      if (!studentObj && tx.sbi_response) {
        studentObj = {
          student_name: tx.sbi_response.student_name || 'Admission Applicant',
          grade: tx.sbi_response.grade || 'New Admission',
          admission_id: tx.sbi_response.ref_num || (tx.fee_record_id?.startsWith('ADMISSION-') ? tx.fee_record_id.replace('ADMISSION-', '') : 'N/A'),
          contact_number: tx.sbi_response.contact_number || '-'
        };
      }

      return {
        ...tx,
        students: studentObj,
        is_pending: isPending,
        sla: isPending ? calculate48HourSLA(tx.created_at) : null
      };
    });

    res.json(transactionsWithSLA);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Reconcile Bank Statement CSV with Pending Payments
// @route   POST /api/fees/reconcile-statement
// @access  Private (Admin)
router.post('/reconcile-statement', protect, upload.single('statement'), async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    let csvContent = '';
    if (req.file) {
      csvContent = req.file.buffer.toString('utf-8');
    } else if (req.body.csvText) {
      csvContent = req.body.csvText;
    } else {
      return res.status(400).json({ message: 'Please upload a bank statement CSV file or provide csvText' });
    }

    // 1. Parse statement
    const { headers, entries } = parseBankStatementCsv(csvContent);

    if (entries.length === 0) {
      return res.status(400).json({ 
        message: 'No credit/deposit entries found in the statement. Please verify that the statement contains deposit rows.' 
      });
    }

    // 2. Fetch all pending transactions for this school
    let query = supabase
      .from('transactions')
      .select('*, students(student_name, grade, admission_id, contact_number)')
      .in('status', ['pending', 'Pending', 'pending_verification']);

    if (req.user.school_id) {
      query = query.eq('school_id', req.user.school_id);
    }

    const { data: pendingTxns, error: txError } = await query;
    if (txError) throw txError;

    // 3. Match transactions with statement
    const reconciliation = matchTransactionsWithStatement({
      pendingTransactions: pendingTxns || [],
      statementEntries: entries
    });

    // 4. Update matched transactions to 'Success' in DB and credit wallet
    let verifiedCount = 0;
    for (const match of reconciliation.matched) {
      try {
        const { error: updErr } = await supabase
          .from('transactions')
          .update({
            status: 'Success',
            sbi_response: {
              reconciled_at: new Date().toISOString(),
              verification_method: 'bank_statement_csv',
              statement_date: match.statementDate,
              statement_narration: match.statementNarration,
              statement_row: match.statementRow,
              verified_by: req.user.id || 'admin'
            }
          })
          .eq('id', match.transactionId);

        if (!updErr) {
          verifiedCount++;

          // Credit school escrow wallet
          if (match.schoolId) {
            let { data: wallet } = await supabase
              .from('school_wallets')
              .select('*')
              .eq('school_id', match.schoolId)
              .maybeSingle();

            const netAmount = Number(match.netToSchool) || Number(match.amount);
            if (wallet) {
              const newBalance = Number(wallet.balance) + netAmount;
              await supabase
                .from('school_wallets')
                .update({ balance: newBalance, last_updated: new Date() })
                .eq('id', wallet.id);

              await supabase.from('wallet_ledger').insert({
                school_id: match.schoolId,
                type: 'credit',
                amount: netAmount,
                balance_after: newBalance,
                reference_type: 'bank_reconciliation',
                reference_id: match.transactionId,
                description: `Bank statement auto-verified fee payment for ${match.studentName} (${match.admissionId}) - UTR: ${match.matchedUtr}`
              });
            }
          }

          // If this was an admission transaction, update admissions and student status
          if (match.feeRecordId && match.feeRecordId.startsWith('ADMISSION-')) {
            const refNum = match.feeRecordId.replace('ADMISSION-', '');
            await supabase
              .from('admissions')
              .update({ payment_status: 'paid', admission_fee_paid: true })
              .eq('reference_number', refNum);

            const { data: stu } = await supabase.from('students').select('*').eq('admission_id', refNum).maybeSingle();
            if (stu) {
              await updateCentralStudentFeeState(supabase, stu.id, { admission_fee_paid: true }, { schoolId: stu.school_id });
            }
          }
          const matchedTxn = (pendingTxns || []).find((t) => t.id === match.transactionId);
          const matchedStudentId = match.studentId || matchedTxn?.student_id;
          if (matchedStudentId) {
            await syncCentralStudentFeeSummary(supabase, matchedStudentId).catch(() => {});
          }
        }
      } catch (err) {
        console.error(`Error auto-verifying transaction ${match.transactionId}:`, err);
      }
    }

    res.json({
      success: true,
      message: `Reconciliation complete: ${verifiedCount} payment(s) successfully verified and credited!`,
      summary: {
        ...reconciliation.summary,
        verifiedCount
      },
      matched: reconciliation.matched,
      amountMismatches: reconciliation.amountMismatches,
      unmatchedPending: reconciliation.unmatchedPending,
      unclaimedBankCredits: reconciliation.unclaimedBankCredits
    });

  } catch (error) {
    console.error('Reconciliation error:', error);
    res.status(500).json({ message: error.message || 'Failed to process bank statement reconciliation' });
  }
});

// @desc    Manually Verify & Approve a Pending Transaction
// @route   PUT /api/fees/transactions/:id/verify
// @access  Private (Admin)
router.put('/transactions/:id/verify', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    const { data: tx, error: fErr } = await supabase.from('transactions').select('*').eq('id', id).single();
    if (fErr || !tx) return res.status(404).json({ message: 'Transaction not found' });

    const { data: updated, error: uErr } = await supabase
      .from('transactions')
      .update({
        status: 'Success',
        sbi_response: {
          reconciled_at: new Date().toISOString(),
          verification_method: 'admin_manual',
          verified_by: req.user.id || req.user.name || 'admin'
        }
      })
      .eq('id', id)
      .select()
      .single();

    if (uErr) throw uErr;

    // Credit school wallet
    const netAmount = Number(tx.net_to_school) || Number(tx.gross_amount);
    let { data: wallet } = await supabase.from('school_wallets').select('*').eq('school_id', tx.school_id).maybeSingle();
    if (wallet) {
      const newBal = Number(wallet.balance) + netAmount;
      await supabase.from('school_wallets').update({ balance: newBal, last_updated: new Date() }).eq('id', wallet.id);
      await supabase.from('wallet_ledger').insert({
        school_id: tx.school_id,
        type: 'credit',
        amount: netAmount,
        balance_after: newBal,
        reference_type: 'manual_verification',
        reference_id: tx.id,
        description: `Manual admin verification of payment - Ref: ${tx.sbi_reference_id}`
      });
    }

    // If this was an admission transaction, update admissions & student
    if (tx.fee_record_id && tx.fee_record_id.startsWith('ADMISSION-')) {
      const refNum = tx.fee_record_id.replace('ADMISSION-', '');
      await supabase
        .from('admissions')
        .update({ payment_status: 'paid', admission_fee_paid: true })
        .eq('reference_number', refNum);

      const { data: stu } = await supabase.from('students').select('*').eq('admission_id', refNum).maybeSingle();
      if (stu) {
        await updateCentralStudentFeeState(supabase, stu.id, { admission_fee_paid: true }, { schoolId: stu.school_id });
      }
    } else if (tx.fee_record_id && tx.fee_record_id.startsWith('QUARTER-') && tx.student_id) {
      const paidQuarter = parseInt(tx.fee_record_id.replace('QUARTER-', ''), 10) || null;
      const matchingFines = await getUnpaidStudentFines(supabase, tx.student_id, paidQuarter);
      for (const fine of matchingFines) {
        await updateStudentFineStatus(supabase, {
          schoolId: tx.school_id,
          id: fine.id,
          status: 'Paid',
          adminRemarks: `Settled with ${tx.fee_record_id} (Ref: ${tx.sbi_reference_id || tx.id})`,
        }).catch(() => {});
      }
    }

    if (tx.student_id) {
      await syncCentralStudentFeeSummary(supabase, tx.student_id).catch(() => {});
    }

    res.json({ success: true, message: 'Transaction verified successfully', transaction: updated });
  } catch (error) {
    res.status(500).json({ message: 'Verification failed', error: error.message });
  }
});

// @desc    Reject a Pending Transaction (e.g. invalid UTR)
// @route   PUT /api/fees/transactions/:id/reject
// @access  Private (Admin)
router.put('/transactions/:id/reject', protect, async (req, res) => {
  try {
    if (!['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user.role?.toLowerCase())) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    const { reason = 'Transaction ID not found in bank statement' } = req.body;

    const { data: updated, error } = await supabase
      .from('transactions')
      .update({
        status: 'rejected',
        sbi_response: {
          rejection_reason: reason,
          rejected_at: new Date().toISOString(),
          rejected_by: req.user.id || req.user.name || 'admin'
        }
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // If this was an admission transaction, update admissions status to rejected
    if (tx.fee_record_id && tx.fee_record_id.startsWith('ADMISSION-')) {
      const refNum = tx.fee_record_id.replace('ADMISSION-', '');
      await supabase
        .from('admissions')
        .update({ payment_status: 'rejected' })
        .eq('reference_number', refNum);
    }

    res.json({ success: true, message: 'Transaction marked as rejected', transaction: updated });
  } catch (error) {
    res.status(500).json({ message: 'Rejection failed', error: error.message });
  }
});

// @desc    Get Global Revenue (SaaS Superadmin)
// @route   GET /api/fees/global-revenue
// @access  Private (Superadmin)
router.get('/global-revenue', protect, async (req, res) => {
  try {
    if (req.user.role !== 'superadmin' && req.user.role !== 'developer') return res.status(403).json({ message: 'Forbidden' });
    const { data, error } = await supabase
      .from('transactions')
      .select('*, schools(name)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @desc    Initiate SBI ePay Payment
// @route   POST /api/fees/initiate-payment
// @access  Public (Student)
router.post('/initiate-payment', async (req, res) => {
  try {
    const { studentId, invoiceId, amount } = req.body;
    
    // In a real integration, you would construct the payload here
    // as per SBI ePay Merchant Integration Guide.
    // e.g., Merchant ID, Amount, Return URL, etc.
    const orderId = 'ORD' + Date.now();
    
    // Encrypt the payload using SBI ePay provided Encryption Key (AES-128/256)
    // const encryptedPayload = encrypt(payload, MERCHANT_KEY);
    
    // Create a pending transaction record
    const { data: transaction, error } = await supabase.from('transactions').insert({
      student_id: studentId,
      fee_record_id: invoiceId, // Linking to invoice
      gross_amount: amount,
      status: 'pending',
      payment_method: 'SBI_EPAY',
      order_id: orderId
    }).select().single();

    if (error) throw error;

    // Return the encrypted payload and URL to the frontend so it can submit the form to SBI ePay
    res.json({ 
      orderId, 
      paymentUrl: 'https://staging.sbiepay.sbi/pay', // Staging URL
      payload: 'mock_encrypted_payload' 
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to initiate payment', error: error.message });
  }
});

// @desc    Handle SBI ePay Callback
// @route   POST /api/fees/payment-callback
// @access  Public (SBI ePay Server)
router.post('/payment-callback', async (req, res) => {
  try {
    const { responsePayload } = req.body; // Encrypted response from SBI ePay

    // Decrypt the payload
    // const decrypted = decrypt(responsePayload, MERCHANT_KEY);
    // Parse the decrypted response
    const mockDecrypted = { orderId: req.body.orderId, status: 'SUCCESS', sbiRef: 'SBI' + Date.now() };

    // Update transaction
    const { error } = await supabase.from('transactions')
      .update({ 
        status: mockDecrypted.status, 
        sbi_reference_id: mockDecrypted.sbiRef,
        sbi_response: mockDecrypted 
      })
      .eq('order_id', mockDecrypted.orderId);

    if (error) throw error;

    // Optionally redirect back to frontend
    res.redirect(`${process.env.FRONTEND_URL}/payment-status?orderId=${mockDecrypted.orderId}`);
  } catch (error) {
    res.status(500).json({ message: 'Callback processing failed', error: error.message });
  }
});

// @desc    Double Verification for SBI ePay
// @route   POST /api/fees/verify-payment
// @access  Public
router.post('/verify-payment', async (req, res) => {
  try {
    const { orderId } = req.body;
    
    // Call SBI ePay Status Query API to verify final status
    // const response = await fetch('https://staging.sbiepay.sbi/statusQuery', { ... })
    const mockStatusResponse = { status: 'SUCCESS' }; // Mock response
    
    // Update our DB if needed
    await supabase.from('transactions')
      .update({ status: mockStatusResponse.status })
      .eq('order_id', orderId);

    res.json({ verified: true, status: mockStatusResponse.status });
  } catch (error) {
    res.status(500).json({ message: 'Verification failed', error: error.message });
  }
});

const isSchoolFinanceAdmin = (req) =>
  ['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(req.user?.role?.toLowerCase());

// @desc    Get individual late fees & disciplinary fines for the school
// @route   GET /api/fees/fines
// @access  Private (Admin)
router.get('/fines', protect, async (req, res) => {
  try {
    if (!isSchoolFinanceAdmin(req)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const { status = 'all', student_id: studentId } = req.query;
    const result = await listSchoolFines(supabase, req.user.school_id, { status, studentId });
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load student fines', error: error.message });
  }
});

// @desc    Issue late fee or disciplinary fine to a student or class
// @route   POST /api/fees/fines
// @access  Private (Admin)
router.post('/fines', protect, async (req, res) => {
  try {
    if (!isSchoolFinanceAdmin(req)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { student_id, student_ids, class_level, section, category, reason, amount, due_date, quarter } = req.body;
    const schoolId = req.user.school_id;
    let targetIds = [];

    if (Array.isArray(student_ids) && student_ids.length > 0) {
      targetIds = student_ids;
    } else if (student_id) {
      targetIds = [student_id];
    } else if (class_level) {
      let stuQuery = supabase
        .from('students')
        .select('id, grade, section, school_id')
        .eq('enrollment_status', 'active');

      if (schoolId) {
        stuQuery = stuQuery.or(`school_id.eq.${schoolId},school_id.is.null`);
      }

      const { data: activeStudents, error: stuErr } = await stuQuery;
      if (stuErr) throw stuErr;

      const equivSet = new Set(getEquivalentClasses(class_level).map((c) => c.toUpperCase()));
      const targetSec = section ? String(section).trim().toUpperCase() : '';

      targetIds = (activeStudents || [])
        .filter((stu) => {
          const parsed = parseStudentClass(stu);
          const classMatches = equivSet.has(String(parsed.classLevel || '').toUpperCase());
          const sectionMatches = !targetSec || String(parsed.section || '').toUpperCase() === targetSec;
          return classMatches && sectionMatches;
        })
        .map((stu) => stu.id);
    }

    if (targetIds.length === 0) {
      return res.status(400).json({ message: 'No matching active students found for this fine' });
    }

    // Verify all requested student IDs belong to this school when targeting explicit IDs
    let checkQuery = supabase.from('students').select('id').in('id', targetIds);
    if (schoolId) {
      checkQuery = checkQuery.or(`school_id.eq.${schoolId},school_id.is.null`);
    }
    const { data: validStudents, error: validErr } = await checkQuery;
    if (validErr) throw validErr;

    const authorizedIds = (validStudents || []).map((s) => s.id);
    if (authorizedIds.length === 0) {
      return res.status(404).json({ message: 'Target student(s) not found in this school' });
    }

    const created = await createStudentFines(supabase, {
      schoolId,
      studentIds: authorizedIds,
      category,
      reason,
      amount,
      dueDate: due_date,
      quarter,
      createdBy: req.user.email || req.user.name || req.user.id,
    });

    await Promise.all(authorizedIds.map((id) => syncCentralStudentFeeSummary(supabase, id).catch(() => {})));

    res.status(201).json({
      message: `Issued fine to ${created.length} student${created.length === 1 ? '' : 's'}`,
      fines: created,
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Failed to create fine' });
  }
});

// @desc    Update fine status (Paid / Waived / Unpaid)
// @route   PATCH /api/fees/fines/:id
// @access  Private (Admin)
router.patch('/fines/:id', protect, async (req, res) => {
  try {
    if (!isSchoolFinanceAdmin(req)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const updated = await updateStudentFineStatus(supabase, {
      schoolId: req.user.school_id,
      id: req.params.id,
      status: req.body.status,
      adminRemarks: req.body.admin_remarks,
    });
    if (updated?.student_id) {
      await syncCentralStudentFeeSummary(supabase, updated.student_id).catch(() => {});
    }
    res.json({ message: `Fine marked as ${updated.status}`, fine: updated });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Failed to update fine' });
  }
});

// @desc    Delete an erroneously issued fine
// @route   DELETE /api/fees/fines/:id
// @access  Private (Admin)
router.delete('/fines/:id', protect, async (req, res) => {
  try {
    if (!isSchoolFinanceAdmin(req)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    await deleteStudentFine(supabase, {
      schoolId: req.user.school_id,
      id: req.params.id,
    });
    res.json({ message: 'Fine deleted successfully' });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Failed to delete fine' });
  }
});

module.exports = router;
