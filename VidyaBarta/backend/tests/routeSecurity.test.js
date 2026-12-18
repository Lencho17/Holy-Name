const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const FormData = require('form-data');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_for_route_security_suite';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';
process.env.SUPERADMIN_EMAIL = process.env.SUPERADMIN_EMAIL || 'superadmin@test.local';
process.env.SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || 'super-pass-123';
process.env.CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'test_cloud';
process.env.CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY || 'test_key';
process.env.CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET || 'test_cloudinary_secret';

const supabase = require('../config/supabase');
const cloudinary = require('../config/cloudinary');
const { ENV_SUPERADMIN_ID } = require('../utils/envAuth');

function createSupabaseStub() {
  const db = {
    admins: [
      {
        id: 'school-admin-1',
        name: 'School Admin',
        email: 'schooladmin@school.local',
        role: 'admin',
        is_approved: true,
        school_id: 'school-1',
      },
      {
        id: 'dev-admin-1',
        name: 'Developer Admin',
        email: 'dev@vidyabarta.local',
        role: 'developer',
        is_approved: true,
        school_id: null,
      },
    ],
    staff: [
      {
        id: 'staff-teacher-1',
        name: 'Teacher One',
        email: 'teacher@school.local',
        role: 'Teacher',
        school_id: 'school-1',
      },
    ],
    saas_pricing_plans: [{ id: 1, name: 'Starter', price: 999 }],
    saas_global_settings: [{ id: 1, contact_email: 'sales@vidyabarta.com' }],
    saas_faqs: [{ id: 1, question: 'Q1', answer: 'A1', order_index: 0 }],
    saas_features: [{ id: 1, title: 'F1', description: 'D1', order_index: 0 }],
    school_wallets: [],
    wallet_ledger: [],
  };

  const makeQuery = (table) => {
    const filters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;

    const getTable = () => {
      if (!db[table]) db[table] = [];
      return db[table];
    };

    const applyFilters = (rows) => rows.filter((r) => filters.every((fn) => fn(r)));

    const execute = async () => {
      const rows = getTable();
      if (pendingAction === 'update') {
        const matched = applyFilters(rows);
        const updated = matched.map((row) => Object.assign(row, pendingUpdate));
        return { data: updated, error: null };
      }
      if (pendingAction === 'delete') {
        db[table] = rows.filter((r) => !filters.every((fn) => fn(r)));
        return { data: null, error: null };
      }
      return { data: applyFilters(rows), error: null };
    };

    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '') === String(val ?? ''));
        return builder;
      },
      insert: (payload) => {
        const rows = getTable();
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = items.map((item, idx) => ({ id: `${table}-${rows.length + idx + 1}`, ...item }));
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
      delete: () => {
        pendingAction = 'delete';
        return builder;
      },
      single: async () => {
        const { data } = await execute();
        const row = Array.isArray(data) ? data[0] || null : data;
        if (!row && pendingAction === 'select') {
          return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
        }
        return { data: row, error: null };
      },
      then: (resolve, reject) => execute().then(resolve, reject),
    };

    return builder;
  };

  return {
    db,
    from: (table) => makeQuery(table),
  };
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
  const origUploadStream = cloudinary.uploader.upload_stream;
  const stub = createSupabaseStub();
  supabase.from = stub.from;
  cloudinary.uploader.upload_stream = (opts, cb) => ({
    end: () => cb(null, { secure_url: 'https://res.cloudinary.com/demo/raw/upload/sample.pdf', format: 'pdf', public_id: 'sample' }),
  });

  const saasPricingRoutes = require('../routes/saas-pricing');
  const saasSettingsRoutes = require('../routes/saas-settings');
  const walletRoutes = require('../routes/wallet');
  const uploadRoutes = require('../routes/upload');

  const app = express();
  app.use(express.json());
  app.use('/api/saas-pricing', saasPricingRoutes);
  app.use('/api/saas-settings', saasSettingsRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/upload', uploadRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const client = axios.create({ baseURL: baseUrl, validateStatus: () => true });

  const superadminToken = jwt.sign(
    { id: ENV_SUPERADMIN_ID, role: 'superadmin', email: process.env.SUPERADMIN_EMAIL, envSuperadmin: true },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const developerToken = jwt.sign(
    { id: 'dev-admin-1', role: 'developer', school_id: null },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const schoolAdminToken = jwt.sign(
    { id: 'school-admin-1', role: 'admin', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const staffToken = jwt.sign(
    { id: 'staff-teacher-1', role: 'Teacher', type: 'staff', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const studentToken = jwt.sign(
    { id: 'student-1', role: 'student', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  try {
    await test('Public GET endpoints on saas-pricing and saas-settings remain accessible', async () => {
      const pricingGet = await client.get('/saas-pricing');
      assert.strictEqual(pricingGet.status, 200);
      assert(Array.isArray(pricingGet.data));

      const settingsGet = await client.get('/saas-settings');
      assert.strictEqual(settingsGet.status, 200);

      const faqsGet = await client.get('/saas-settings/faqs');
      assert.strictEqual(faqsGet.status, 200);

      const featuresGet = await client.get('/saas-settings/features');
      assert.strictEqual(featuresGet.status, 200);
    });

    await test('Unauthenticated write requests to saas-pricing return 401', async () => {
      assert.strictEqual((await client.post('/saas-pricing', { name: 'Hack' })).status, 401);
      assert.strictEqual((await client.put('/saas-pricing/1', { name: 'Hack' })).status, 401);
      assert.strictEqual((await client.delete('/saas-pricing/1')).status, 401);
    });

    await test('School admin cannot write to saas-pricing (403); SuperAdmin succeeds', async () => {
      const adminHeaders = { Authorization: `Bearer ${schoolAdminToken}` };
      assert.strictEqual((await client.post('/saas-pricing', { name: 'X' }, { headers: adminHeaders })).status, 403);
      assert.strictEqual((await client.put('/saas-pricing/1', { name: 'X' }, { headers: adminHeaders })).status, 403);
      assert.strictEqual((await client.delete('/saas-pricing/1', { headers: adminHeaders })).status, 403);

      const superHeaders = { Authorization: `Bearer ${superadminToken}` };
      const created = await client.post('/saas-pricing', { name: 'Pro', price: 1999 }, { headers: superHeaders });
      assert.strictEqual(created.status, 201);
      const devHeaders = { Authorization: `Bearer ${developerToken}` };
      const updated = await client.put('/saas-pricing/1', { name: 'Starter Updated' }, { headers: devHeaders });
      assert.strictEqual(updated.status, 200);
      const deleted = await client.delete('/saas-pricing/1', { headers: superHeaders });
      assert.strictEqual(deleted.status, 200);
    });

    await test('All saas-settings write routes reject anonymous (401) & school admin (403) and allow SuperAdmin', async () => {
      const writeOps = [
        ['put', '/saas-settings', { contact_email: 'a@b.c' }],
        ['post', '/saas-settings/faqs', { question: 'Q', answer: 'A' }],
        ['put', '/saas-settings/faqs/1', { question: 'Q2', answer: 'A2' }],
        ['delete', '/saas-settings/faqs/1'],
        ['post', '/saas-settings/features', { title: 'T', description: 'D' }],
        ['put', '/saas-settings/features/1', { title: 'T2', description: 'D2' }],
        ['delete', '/saas-settings/features/1'],
      ];

      for (const [method, url, body] of writeOps) {
        const anonRes = body
          ? await client[method](url, body)
          : await client[method](url);
        assert.strictEqual(anonRes.status, 401, `Expected 401 on anon ${method.toUpperCase()} ${url}`);

        const cfg = { headers: { Authorization: `Bearer ${schoolAdminToken}` } };
        const adminRes = body
          ? await client[method](url, body, cfg)
          : await client[method](url, cfg);
        assert.strictEqual(adminRes.status, 403, `Expected 403 on school admin ${method.toUpperCase()} ${url}`);
      }

      const superCfg = { headers: { Authorization: `Bearer ${superadminToken}` } };
      assert.strictEqual((await client.put('/saas-settings', { contact_email: 'hello@vidyabarta.com' }, superCfg)).status, 200);
      assert.strictEqual((await client.post('/saas-settings/faqs', { question: 'Q', answer: 'A' }, superCfg)).status, 201);
      assert.strictEqual((await client.post('/saas-settings/features', { title: 'Feat', description: 'Desc' }, superCfg)).status, 201);
    });

    await test('POST /api/wallet/add-funds requires SuperAdmin and validates school_id & positive finite amount', async () => {
      assert.strictEqual((await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 100 })).status, 401);
      assert.strictEqual(
        (await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 100 }, { headers: { Authorization: `Bearer ${schoolAdminToken}` } })).status,
        403
      );

      const superCfg = { headers: { Authorization: `Bearer ${superadminToken}` } };
      assert.strictEqual((await client.post('/wallet/add-funds', { amount: 100 }, superCfg)).status, 400);
      assert.strictEqual((await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 0 }, superCfg)).status, 400);
      assert.strictEqual((await client.post('/wallet/add-funds', { school_id: 'school-1', amount: -50 }, superCfg)).status, 400);
      assert.strictEqual((await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 'not-a-number' }, superCfg)).status, 400);

      const firstTopup = await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 250 }, superCfg);
      assert.strictEqual(firstTopup.status, 200);
      assert.strictEqual(firstTopup.data.balance, 250);

      const secondTopup = await client.post('/wallet/add-funds', { school_id: 'school-1', amount: 150 }, superCfg);
      assert.strictEqual(secondTopup.status, 200);
      assert.strictEqual(secondTopup.data.balance, 400);
      assert.strictEqual(stub.db.wallet_ledger.length, 2);
    });

    await test('POST /api/upload requires staff/admin auth and enforces MIME allowlist', async () => {
      assert.strictEqual((await client.post('/upload')).status, 401);
      assert.strictEqual(
        (await client.post('/upload', null, { headers: { Authorization: `Bearer ${studentToken}` } })).status,
        401
      );

      const badForm = new FormData();
      badForm.append('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.html',
        contentType: 'text/html',
      });
      const badUpload = await client.post('/upload', badForm, {
        headers: {
          ...badForm.getHeaders(),
          Authorization: `Bearer ${staffToken}`,
        },
      });
      assert.strictEqual(badUpload.status, 400);
      assert.match(badUpload.data.message, /Unsupported file type/i);

      const goodForm = new FormData();
      goodForm.append('file', Buffer.from('%PDF-1.4 sample'), {
        filename: 'notes.pdf',
        contentType: 'application/pdf',
      });
      const goodUpload = await client.post('/upload', goodForm, {
        headers: {
          ...goodForm.getHeaders(),
          Authorization: `Bearer ${staffToken}`,
        },
      });
      assert.strictEqual(goodUpload.status, 200);
      assert.strictEqual(goodUpload.data.success, true);
      assert(goodUpload.data.url.includes('https://res.cloudinary.com'));
    });

    await test('GET /api/upload/sign allows admissions/recruitment and blocks disallowed or traversal folders', async () => {
      const admRes = await client.get('/upload/sign?folder=admissions');
      assert.strictEqual(admRes.status, 200);
      assert.strictEqual(admRes.data.folder, 'admissions');
      assert(admRes.data.signature);

      const recRes = await client.get('/upload/sign?folder=recruitment');
      assert.strictEqual(recRes.status, 200);
      assert.strictEqual(recRes.data.folder, 'recruitment');

      const defaultRes = await client.get('/upload/sign');
      assert.strictEqual(defaultRes.status, 200);
      assert.strictEqual(defaultRes.data.folder, 'admissions');

      assert.strictEqual((await client.get('/upload/sign?folder=admin-private')).status, 400);
      assert.strictEqual((await client.get('/upload/sign?folder=../secret')).status, 400);
      assert.strictEqual((await client.get('/upload/sign?folder=admissions/../secret')).status, 400);
    });
  } finally {
    supabase.from = origFrom;
    cloudinary.uploader.upload_stream = origUploadStream;
    server.close();
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
