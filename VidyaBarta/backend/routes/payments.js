const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { protect } = require('../middleware/auth');
const supabase = require('../config/supabase');

const getSbiEpayConfig = () => {
  const enabled = process.env.PAYMENTS_SBI_ENABLED === 'true';
  const merchantId = process.env.SBI_MERCHANT_ID?.trim() || '';
  const encryptionKey = process.env.SBI_ENCRYPTION_KEY || '';
  const paymentUrl = process.env.SBI_PAYMENT_URL?.trim() || '';
  const frontendUrl = (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

  const hasValidKey = Buffer.byteLength(encryptionKey, 'utf8') === 16;
  const isConfigured = enabled && Boolean(merchantId && hasValidKey && paymentUrl);

  return {
    enabled,
    isConfigured,
    merchantId,
    encryptionKey,
    paymentUrl,
    frontendUrl,
  };
};

// Helper function to encrypt payload as per SBI ePay AES-128-ECB format
const encryptSbiPayload = (payloadString, key) => {
  if (!key || Buffer.byteLength(key, 'utf8') !== 16) {
    throw new Error('Invalid SBI encryption key length');
  }
  const cipher = crypto.createCipheriv('aes-128-ecb', Buffer.from(key, 'utf8'), null);
  let encrypted = cipher.update(payloadString, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  return encrypted;
};

// Helper function to decrypt payload
const decryptSbiPayload = (encryptedString, key) => {
  if (!key || Buffer.byteLength(key, 'utf8') !== 16) {
    throw new Error('Invalid SBI encryption key length');
  }
  const decipher = crypto.createDecipheriv('aes-128-ecb', Buffer.from(key, 'utf8'), null);
  let decrypted = decipher.update(encryptedString, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};

// @desc    Initiate SBI ePay Transaction
// @route   POST /api/payments/initiate
// @access  Private (Admin/Authenticated Portal)
router.post('/initiate', protect, async (req, res) => {
  try {
    const config = getSbiEpayConfig();
    if (!config.isConfigured) {
      return res.status(503).json({
        message: 'SBI ePay gateway is disabled or not configured. Use UPI / bank statement verification instead.',
      });
    }

    const { fee_record_id, amount, student_id, school_id: requestedSchoolId } = req.body;
    const numericAmount = Number(amount);

    if (!fee_record_id || !student_id || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ message: 'Valid fee_record_id, student_id, and positive amount are required' });
    }

    const userSchoolId = req.user?.school_id;
    if (userSchoolId && requestedSchoolId && String(userSchoolId) !== String(requestedSchoolId)) {
      return res.status(403).json({ message: 'Forbidden: school scope mismatch' });
    }
    const effectiveSchoolId = userSchoolId || requestedSchoolId || null;

    // 1. Create a unique Order ID
    const orderNo = `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const formattedAmount = numericAmount.toFixed(2);

    // 2. Create the transaction record in the database as 'pending'
    const { error: txError } = await supabase
      .from('transactions')
      .insert([{
        school_id: effectiveSchoolId,
        student_id,
        fee_record_id,
        gross_amount: numericAmount,
        net_to_school: numericAmount,
        status: 'pending',
        order_id: orderNo,
        sbi_reference_id: orderNo,
        payment_method: 'SBI_EPAY',
      }])
      .select()
      .single();

    if (txError) throw txError;

    // 3. Format payload: merchantId|operatingMode|country|currency|amount|orderNo|successUrl|failUrl
    const successUrl = `${config.frontendUrl}/payment-success?order_no=${orderNo}`;
    const failUrl = `${config.frontendUrl}/payment-failure?order_no=${orderNo}`;
    const payloadString = `${config.merchantId}|DOM|IN|INR|${formattedAmount}|${orderNo}|${successUrl}|${failUrl}`;

    // 4. Encrypt the payload
    const encData = encryptSbiPayload(payloadString, config.encryptionKey);

    res.json({
      paymentUrl: config.paymentUrl,
      merchantId: config.merchantId,
      encData,
    });
  } catch (err) {
    console.error('Payment initiation error:', err.message);
    res.status(500).json({ message: 'Server Error during payment initiation' });
  }
});

// @desc    Webhook / Callback for SBI ePay response
// @route   POST /api/payments/callback
// @access  Public (Verified via configured AES-128 key + order/amount checks)
router.post('/callback', async (req, res) => {
  try {
    const config = getSbiEpayConfig();
    if (!config.isConfigured) {
      return res.status(503).json({ message: 'SBI ePay gateway is disabled' });
    }

    const { encdata, merchant_id } = req.body;
    if (!encdata || typeof encdata !== 'string') {
      return res.status(400).send('Invalid Response');
    }

    if (merchant_id && String(merchant_id).trim() !== config.merchantId) {
      return res.status(403).send('Merchant Mismatch');
    }

    // Decrypt the response from bank
    let decryptedString;
    try {
      decryptedString = decryptSbiPayload(encdata, config.encryptionKey);
    } catch {
      return res.status(400).send('Invalid Encrypted Payload');
    }

    // Format: orderNo|sbiRefNo|amount|status|...
    const responseParts = decryptedString.split('|');
    const orderNo = responseParts[0]?.trim();
    const sbiRefNo = responseParts[1]?.trim();
    const callbackAmount = Number(responseParts[2]);
    const status = responseParts[3]?.trim()?.toUpperCase();

    if (!orderNo || !status || !['SUCCESS', 'FAIL'].includes(status)) {
      return res.status(400).send('Malformed Response Payload');
    }

    // Verify existing pending SBI ePay order before transitioning state
    const { data: existingTx, error: fetchError } = await supabase
      .from('transactions')
      .select('id, gross_amount, status, payment_method')
      .eq('sbi_reference_id', orderNo)
      .eq('payment_method', 'SBI_EPAY')
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existingTx) {
      return res.status(404).send('Order Not Found');
    }
    if (existingTx.status !== 'pending') {
      return res.status(200).send('OK');
    }

    if (status === 'SUCCESS' && Number.isFinite(callbackAmount)) {
      if (Math.abs(callbackAmount - Number(existingTx.gross_amount)) > 0.01) {
        return res.status(400).send('Amount Mismatch');
      }
    }

    const { error: updateError } = await supabase
      .from('transactions')
      .update({
        status: status === 'SUCCESS' ? 'completed' : 'failed',
        sbi_reference_id: sbiRefNo || orderNo,
        sbi_response: {
          orderNo,
          sbiRefNo: sbiRefNo || null,
          amount: Number.isFinite(callbackAmount) ? callbackAmount : null,
          status,
        },
      })
      .eq('id', existingTx.id)
      .eq('status', 'pending');

    if (updateError) throw updateError;

    res.send('OK');
  } catch (err) {
    console.error('SBI Webhook Error:', err.message);
    res.status(500).send('Internal Error');
  }
});

module.exports = router;
