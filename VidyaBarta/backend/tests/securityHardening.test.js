const assert = require('assert');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'security_hardening_test_secret_0123456789abcdef';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');
const { protect } = require('../middleware/auth');
const { employeeAuth } = require('../middleware/employeeAuth');
const authRoutes = require('../routes/auth');
const filesRoutes = require('../routes/files');
const paymentsRoutes = require('../routes/payments');

function createSupabaseStub() {
  const db = {
    admins: [
      {
        id: 'admin-approved-1',
        name: 'Approved Admin',
        email: 'approved@school.local',
        phone: '9999999999',
        role: 'admin',
        is_approved: true,
        school_id: 'school-1',
      },
      {
        id: 'admin-pending-1',
        name: 'Pending Admin',
        email: 'pending@school.local',
        phone: '8888888888',
        role: 'admin',
        is_approved: false,
        school_id: 'school-1',
      },
    ],
    admin_activity: [],
    transactions: [],
  };

  const makeQuery = (table) => {
    const filters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;
    let orderCol = null;
    let orderAsc = true;
    let rowLimit = null;

    const getRows = () => {
      if (!db[table]) db[table] = [];
      return db[table];
    };

    const runQuery = async () => {
      let rows = getRows().filter((r) => filters.every((fn) => fn(r)));
      if (pendingAction === 'update') {
        const updated = rows.map((row) => Object.assign(row, pendingUpdate));
        return { data: updated, error: null };
      }
      if (orderCol) {
        rows = [...rows].sort((a, b) => {
          const av = new Date(a[orderCol] || 0).getTime();
          const bv = new Date(b[orderCol] || 0).getTime();
          return orderAsc ? av - bv : bv - av;
        });
      }
      if (rowLimit != null) {
        rows = rows.slice(0, rowLimit);
      }
      return { data: rows, error: null };
    };

    const builder = {
      select: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '').toLowerCase() === String(val ?? '').toLowerCase());
        return builder;
      },
      in: (col, vals) => {
        const set = new Set((vals || []).map((v) => String(v)));
        filters.push((r) => set.has(String(r[col] ?? '')));
        return builder;
      },
      order: (col, opts = {}) => {
        orderCol = col;
        orderAsc = opts.ascending !== false;
        return builder;
      },
      limit: (n) => {
        rowLimit = n;
        return builder;
      },
      insert: (payload) => {
        const items = Array.isArray(payload) ? payload : [payload];
        const rows = getRows();
        const inserted = items.map((item, idx) => ({
          id: `${table}-${rows.length + idx + 1}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        rows.push(...inserted);
        return {
          select: () => ({
            single: async () => ({ data: inserted[0], error: null }),
          }),
          then: (resolve) => resolve({ data: inserted, error: null }),
        };
      },
      update: (payload) => {
        pendingAction = 'update';
        pendingUpdate = payload;
        return builder;
      },
      maybeSingle: async () => {
        const { data } = await runQuery();
        return { data: data[0] || null, error: null };
      },
      single: async () => {
        const { data } = await runQuery();
        if (!data[0]) {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: data[0], error: null };
      },
      then: (resolve, reject) => runQuery().then(resolve, reject),
    };

    return builder;
  };

  return {
    db,
    from: (table) => makeQuery(table),
  };
}

function encryptAes128Ecb(text, key) {
  const cipher = crypto.createCipheriv('aes-128-ecb', Buffer.from(key, 'utf8'), null);
  let enc = cipher.update(text, 'utf8', 'base64');
  enc += cipher.final('base64');
  return enc;
}

async function run() {
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`PASS: ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${name}\n`, err.stack || err.message);
      failed += 1;
    }
  }

  const origFrom = supabase.from;
  const stub = createSupabaseStub();
  supabase.from = stub.from;

  const prevSbiEnv = {
    PAYMENTS_SBI_ENABLED: process.env.PAYMENTS_SBI_ENABLED,
    SBI_MERCHANT_ID: process.env.SBI_MERCHANT_ID,
    SBI_ENCRYPTION_KEY: process.env.SBI_ENCRYPTION_KEY,
    SBI_PAYMENT_URL: process.env.SBI_PAYMENT_URL,
    JWT_REFRESH_MAX_AGE_SECONDS: process.env.JWT_REFRESH_MAX_AGE_SECONDS,
  };

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/files', filesRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.get('/api/protected-check', protect, (req, res) => res.json({ id: req.user.id, role: req.user.role }));
  app.get('/api/employee-check', employeeAuth, (req, res) => res.json({ id: req.user.id }));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const client = axios.create({
    baseURL: `http://127.0.0.1:${server.address().port}/api`,
    validateStatus: () => true,
  });

  try {
    await test('Unapproved admin tokens are rejected on both protect and /auth/refresh', async () => {
      const pendingToken = jwt.sign({ id: 'admin-pending-1', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '2h' });

      const protectRes = await client.get('/protected-check', {
        headers: { Authorization: `Bearer ${pendingToken}` },
      });
      assert.strictEqual(protectRes.status, 403);

      const refreshRes = await client.post('/auth/refresh', { token: pendingToken });
      assert.strictEqual(refreshRes.status, 403);
    });

    await test('JWT refresh enforces bounded max-age window and rejects cross-role tokens', async () => {
      process.env.JWT_REFRESH_MAX_AGE_SECONDS = '3600';

      const freshExpiredToken = jwt.sign(
        { id: 'admin-approved-1', iat: Math.floor(Date.now() / 1000) - 600, exp: Math.floor(Date.now() / 1000) - 60 },
        process.env.JWT_SECRET
      );
      const okRefresh = await client.post('/auth/refresh', { token: freshExpiredToken });
      assert.strictEqual(okRefresh.status, 200);
      assert.ok(okRefresh.data.token);

      const staleToken = jwt.sign(
        { id: 'admin-approved-1', iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 },
        process.env.JWT_SECRET
      );
      const staleRefresh = await client.post('/auth/refresh', { token: staleToken });
      assert.strictEqual(staleRefresh.status, 401);

      const employeeToken = jwt.sign({ employee: { id: 'emp-1', role: 'ops' } }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const empRefresh = await client.post('/auth/refresh', { token: employeeToken });
      assert.strictEqual(empRefresh.status, 401);

      const studentToken = jwt.sign({ id: 'admin-approved-1', rollNumber: 'R001' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const stuRefresh = await client.post('/auth/refresh', { token: studentToken });
      assert.strictEqual(stuRefresh.status, 401);
    });

    await test('Suspended and force-logged-out admins are blocked immediately on protect and /auth/refresh', async () => {
      const issuedSec = Math.floor(Date.now() / 1000) - 10;
      const adminToken = jwt.sign({ id: 'admin-approved-1', iat: issuedSec, exp: issuedSec + 7200 }, process.env.JWT_SECRET);

      // Force logout after token issuance
      stub.db.admin_activity.push({
        id: 'act-1',
        email: 'approved@school.local',
        action: 'force_logout',
        created_at: new Date((issuedSec + 5) * 1000).toISOString(),
      });

      assert.strictEqual(
        (await client.get('/protected-check', { headers: { Authorization: `Bearer ${adminToken}` } })).status,
        401
      );
      assert.strictEqual((await client.post('/auth/refresh', { token: adminToken })).status, 401);

      // Fresh login token after force_logout works, until block_user is logged
      const newIssuedSec = issuedSec + 20;
      const freshToken = jwt.sign({ id: 'admin-approved-1', iat: newIssuedSec, exp: newIssuedSec + 7200 }, process.env.JWT_SECRET);
      assert.strictEqual(
        (await client.get('/protected-check', { headers: { Authorization: `Bearer ${freshToken}` } })).status,
        200
      );

      stub.db.admin_activity.push({
        id: 'act-2',
        email: 'approved@school.local',
        action: 'block_user',
        created_at: new Date((newIssuedSec + 5) * 1000).toISOString(),
      });

      assert.strictEqual(
        (await client.get('/protected-check', { headers: { Authorization: `Bearer ${freshToken}` } })).status,
        403
      );
      assert.strictEqual((await client.post('/auth/refresh', { token: freshToken })).status, 403);

      // Unblocking restores access
      stub.db.admin_activity.push({
        id: 'act-3',
        email: 'approved@school.local',
        action: 'unblock_user',
        created_at: new Date((newIssuedSec + 10) * 1000).toISOString(),
      });
      assert.strictEqual(
        (await client.get('/protected-check', { headers: { Authorization: `Bearer ${freshToken}` } })).status,
        200
      );
    });

    await test('employeeAuth rejects admin tokens missing decoded.employee', async () => {
      const adminToken = jwt.sign({ id: 'admin-approved-1', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const res = await client.get('/employee-check', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 401);
    });

    await test('/auth/reset-password rejects short passwords (< 6 chars)', async () => {
      const res = await client.post('/auth/reset-password', {
        email: 'approved@school.local',
        otp: '123456',
        newPassword: '123',
      });
      assert.strictEqual(res.status, 400);
    });

    await test('GET /api/files/proxy blocks SSRF substring spoofing and non-HTTPS hosts', async () => {
      const badUrls = [
        'http://169.254.169.254/latest/meta-data/?cloudinary.com',
        'https://evil.example.com/cloudinary.com/file.pdf',
        'https://supabase.co.evil.org/storage/v1/object/test.pdf',
        'http://res.cloudinary.com/demo/image/upload/sample.jpg',
        'https://user:pass@res.cloudinary.com/demo/image/upload/sample.jpg',
      ];
      for (const badUrl of badUrls) {
        const res = await client.get('/files/proxy', { params: { url: badUrl } });
        assert.strictEqual(res.status, 403, `Expected 403 for ${badUrl}`);
      }
    });

    await test('SBI ePay routes stay disabled (503) without explicit config and validate callbacks when enabled', async () => {
      delete process.env.PAYMENTS_SBI_ENABLED;
      delete process.env.SBI_MERCHANT_ID;
      delete process.env.SBI_ENCRYPTION_KEY;
      delete process.env.SBI_PAYMENT_URL;

      const adminToken = jwt.sign({ id: 'admin-approved-1', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const disabledInit = await client.post(
        '/payments/initiate',
        { fee_record_id: 'Q1', student_id: 'stu-1', amount: 500 },
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      assert.strictEqual(disabledInit.status, 503);

      const disabledCb = await client.post('/payments/callback', { encdata: 'abc' });
      assert.strictEqual(disabledCb.status, 503);

      // Enable with real test config (no hardcoded fallback key allowed)
      process.env.PAYMENTS_SBI_ENABLED = 'true';
      process.env.SBI_MERCHANT_ID = 'MERCHANT_LIVE_99';
      process.env.SBI_ENCRYPTION_KEY = '0123456789abcdef';
      process.env.SBI_PAYMENT_URL = 'https://epay.example.test/pay';

      const initRes = await client.post(
        '/payments/initiate',
        { fee_record_id: 'Q1', student_id: 'stu-1', amount: 1250 },
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      assert.strictEqual(initRes.status, 200);
      assert.strictEqual(stub.db.transactions.length, 1);
      const pendingTx = stub.db.transactions[0];
      assert.strictEqual(pendingTx.status, 'pending');

      // Forged callback encrypted with old hardcoded default key fails
      const forgedWithDefaultKey = encryptAes128Ecb(`${pendingTx.sbi_reference_id}|SBI999|1250.00|SUCCESS`, '1234567890123456');
      assert.strictEqual((await client.post('/payments/callback', { encdata: forgedWithDefaultKey })).status, 400);

      // Wrong merchant_id fails
      const validEnc = encryptAes128Ecb(`${pendingTx.sbi_reference_id}|SBI999|1250.00|SUCCESS`, process.env.SBI_ENCRYPTION_KEY);
      assert.strictEqual(
        (await client.post('/payments/callback', { merchant_id: 'OTHER_MERCHANT', encdata: validEnc })).status,
        403
      );

      // Amount mismatch fails
      const tamperedAmountEnc = encryptAes128Ecb(`${pendingTx.sbi_reference_id}|SBI999|1.00|SUCCESS`, process.env.SBI_ENCRYPTION_KEY);
      assert.strictEqual((await client.post('/payments/callback', { encdata: tamperedAmountEnc })).status, 400);
      assert.strictEqual(stub.db.transactions[0].status, 'pending');

      // Genuine callback completes transaction cleanly
      const okCb = await client.post('/payments/callback', {
        merchant_id: 'MERCHANT_LIVE_99',
        encdata: validEnc,
      });
      assert.strictEqual(okCb.status, 200);
      assert.strictEqual(stub.db.transactions[0].status, 'completed');
      assert.strictEqual(stub.db.transactions[0].sbi_reference_id, 'SBI999');
    });
  } finally {
    supabase.from = origFrom;
    Object.entries(prevSbiEnv).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
    server.close();
  }

  console.log(`\nSUMMARY: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
