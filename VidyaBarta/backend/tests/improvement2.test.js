const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const path = require('path');
const { pathToFileURL } = require('url');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_for_improvement2_suite';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';
process.env.SUPERADMIN_EMAIL = process.env.SUPERADMIN_EMAIL || 'superadmin@test.local';
process.env.SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || 'super-pass-123';

const supabase = require('../config/supabase');
const { transporter } = require('../utils/mailer');
const { ENV_SUPERADMIN_ID } = require('../utils/envAuth');
const { parseStudentClass } = require('../utils/classMapping');

function createSupabaseStub(options = {}) {
  const db = {
    admins: [
      { id: 'school-admin-1', name: 'School Admin', email: 'admin@school.local', role: 'admin', is_approved: true, school_id: 'school-1' },
    ],
    students: [
      { id: 'student-1', student_name: 'Riya Das', grade: 'Class IV', section: 'B', school_id: 'school-1', enrollment_status: 'active' },
    ],
    schools: [{ id: 'school-1', name: 'Holy Name School' }],
    site_settings: [{ id: 'ss-1', school_id: 'school-1', timetable_break_config: null }],
    saas_global_settings: [{ id: 1, contact_email: 'onboarding@vidyabarta.com' }],
    saas_inquiries: [],
    inquiries: [],
    class_timetable: [
      {
        id: 'tt-1',
        class_level: 'IV',
        section: 'B',
        day_of_week: 'Monday',
        period_number: 1,
        subject: 'Mathematics',
        staff_id: 'staff-1',
        start_time: '09:00',
        end_time: '09:40',
        is_published: true,
      },
    ],
  };

  const makeQuery = (table) => {
    const filters = [];
    const inFilters = [];
    const neqFilters = [];
    let selectedCols = '*';
    let pendingAction = 'select';
    let pendingUpdate = null;

    const columnMissingError = (colsOrObj) => {
      if (!options.missingBreakColumn || table !== 'site_settings') return null;
      const text = typeof colsOrObj === 'string' ? colsOrObj : Object.keys(colsOrObj || {}).join(',');
      if (text.includes('timetable_break_config')) {
        return { code: '42703', message: 'column site_settings.timetable_break_config does not exist' };
      }
      return null;
    };

    const tableMissingError = () => {
      if (options.missingSaasInquiriesTable && table === 'saas_inquiries') {
        return { code: '42P01', message: 'relation "saas_inquiries" does not exist' };
      }
      return null;
    };

    const applyFilters = (rows) =>
      rows.filter(
        (r) =>
          filters.every((fn) => fn(r)) &&
          inFilters.every((fn) => fn(r)) &&
          neqFilters.every((fn) => fn(r))
      );

    const execute = async () => {
      const tErr = tableMissingError();
      if (tErr) return { data: null, error: tErr };

      const cErr = columnMissingError(pendingAction === 'update' ? pendingUpdate : selectedCols);
      if (cErr) return { data: null, error: cErr };

      if (!db[table]) db[table] = [];
      const rows = db[table];

      if (pendingAction === 'update') {
        const matched = applyFilters(rows);
        const updated = matched.map((row) => Object.assign(row, pendingUpdate));
        return { data: updated, error: null };
      }
      if (pendingAction === 'delete') {
        db[table] = rows.filter((r) => !(filters.every((fn) => fn(r)) && inFilters.every((fn) => fn(r))));
        return { data: null, error: null };
      }
      return { data: applyFilters(rows), error: null };
    };

    const builder = {
      select: (cols = '*') => {
        selectedCols = cols;
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '') === String(val ?? ''));
        return builder;
      },
      is: (col, val) => {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      in: (col, vals) => {
        inFilters.push((r) => vals.map(String).includes(String(r[col] ?? '')));
        return builder;
      },
      neq: (col, val) => {
        neqFilters.push((r) => String(r[col] ?? '') !== String(val ?? ''));
        return builder;
      },
      insert: (payload) => {
        const tErr = tableMissingError();
        const items = Array.isArray(payload) ? payload : [payload];
        const cErr = columnMissingError(items[0]);
        const inserted = tErr || cErr
          ? []
          : items.map((item, idx) => ({
              id: `${table}-${(db[table]?.length || 0) + idx + 1}`,
              created_at: new Date().toISOString(),
              ...item,
            }));
        if (!tErr && !cErr) {
          if (!db[table]) db[table] = [];
          db[table].push(...inserted);
        }
        return {
          select: () => ({
            single: async () => (tErr || cErr ? { data: null, error: tErr || cErr } : { data: inserted[0], error: null }),
          }),
          then: (resolve) => resolve(tErr || cErr ? { data: null, error: tErr || cErr } : { data: inserted, error: null }),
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
        const res = await execute();
        if (res.error) return { data: null, error: res.error };
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
        if (!row && pendingAction === 'select') {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: row, error: null };
      },
      maybeSingle: async () => {
        const res = await execute();
        if (res.error) return { data: null, error: res.error };
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
        return { data: row, error: null };
      },
      then: (resolve, reject) => execute().then(resolve, reject),
    };

    return builder;
  };

  return { db, from: (table) => makeQuery(table) };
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
  const origSendMail = transporter.sendMail;
  const origEmailUser = process.env.EMAIL_USER;
  const origEmailPass = process.env.EMAIL_PASS;

  let stub = createSupabaseStub();
  supabase.from = stub.from;

  const sentMails = [];
  process.env.EMAIL_USER = 'noreply@vidyabarta.test';
  process.env.EMAIL_PASS = 'smtp-pass';
  transporter.sendMail = async (opts) => {
    sentMails.push(opts);
    return { messageId: `mock-${sentMails.length}` };
  };

  const saasSettingsRoutes = require('../routes/saas-settings');
  const timetablesRoutes = require('../routes/timetables');
  const studentPortalRoutes = require('../routes/studentPortal');

  const app = express();
  app.use(express.json());
  app.use('/api/saas-settings', saasSettingsRoutes);
  app.use('/api/timetables', timetablesRoutes);
  app.use('/api/student-portal', studentPortalRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const client = axios.create({
    baseURL: `http://127.0.0.1:${server.address().port}/api`,
    validateStatus: () => true,
  });

  const superadminToken = jwt.sign(
    { id: ENV_SUPERADMIN_ID, role: 'superadmin', email: process.env.SUPERADMIN_EMAIL, envSuperadmin: true },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const schoolAdminToken = jwt.sign(
    { id: 'school-admin-1', role: 'admin', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const studentToken = jwt.sign(
    { id: 'student-1', role: 'student', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  try {
    await test('parseStudentClass (backend & frontend) handles multi-word classes without misparsing section', async () => {
      const feModule = await import(pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/studentClass.js')).href);

      const cases = [
        [{ grade: 'Class IV', section: 'B' }, { classLevel: 'Class IV', section: 'B' }],
        [{ grade: 'Class IV', section: '' }, { classLevel: 'Class IV', section: 'A' }],
        [{ grade: 'Class V', section: 'C' }, { classLevel: 'Class V', section: 'C' }],
        [{ grade: 'Class X B', section: '' }, { classLevel: 'Class X', section: 'B' }],
        [{ grade: 'Class 4 (C)', section: '' }, { classLevel: 'Class 4', section: 'C' }],
        [{ grade: 'KG I', section: 'A' }, { classLevel: 'KG I', section: 'A' }],
        [{ grade: 'KG II B', section: '' }, { classLevel: 'KG II', section: 'B' }],
        [{ grade: 'XI Science', section: 'A' }, { classLevel: 'XI Science', section: 'A' }],
        [{ grade: '10-B', section: '' }, { classLevel: '10', section: 'B' }],
      ];

      for (const [input, expected] of cases) {
        assert.deepStrictEqual(parseStudentClass(input), expected, `Backend failed on ${JSON.stringify(input)}`);
        assert.deepStrictEqual(feModule.parseStudentClass(input.grade, input.section), expected, `Frontend failed on ${JSON.stringify(input)}`);
      }
      assert.strictEqual(feModule.formatStudentClassLabel('Class IV'), 'Class IV');
      assert.strictEqual(feModule.formatStudentClassLabel('IV'), 'Class IV');
    });

    await test('POST /api/saas-settings/inquiries validates input, saves lead, emails team & requester, and restricts GET/PATCH to SuperAdmin', async () => {
      assert.strictEqual((await client.post('/saas-settings/inquiries', { firstName: 'A' })).status, 400);
      assert.strictEqual(
        (await client.post('/saas-settings/inquiries', {
          firstName: 'Ananya',
          email: 'invalid-email',
          organization: 'Sunrise Academy',
          message: 'Need ERP',
        })).status,
        400
      );

      sentMails.length = 0;
      const createRes = await client.post('/saas-settings/inquiries', {
        firstName: 'Ananya',
        lastName: 'Sarma',
        email: 'ananya@sunrise.edu',
        organization: 'Sunrise Academy',
        message: 'Interested in <Timetable> & UPI fees',
      });

      assert.strictEqual(createRes.status, 201);
      assert.match(createRes.data.inquiry.tracking_number, /^VB\/DEMO\/\d{4}\/[0-9A-F]{4}$/);
      assert.strictEqual(stub.db.saas_inquiries.length, 1);

      // Give non-awaited email dispatch a tick to finish
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(sentMails.length, 2);
      assert.strictEqual(sentMails[0].to, 'onboarding@vidyabarta.com');
      assert(sentMails[0].html.includes('&lt;Timetable&gt;'), 'Expected HTML-escaped message in admin email');
      assert.strictEqual(sentMails[1].to, 'ananya@sunrise.edu');

      // Auth guards on GET & PATCH
      assert.strictEqual((await client.get('/saas-settings/inquiries')).status, 401);
      assert.strictEqual((await client.get('/saas-settings/inquiries', { headers: { Authorization: `Bearer ${schoolAdminToken}` } })).status, 403);

      const listRes = await client.get('/saas-settings/inquiries', { headers: { Authorization: `Bearer ${superadminToken}` } });
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.data.length, 1);

      const leadId = listRes.data[0].id;
      assert.strictEqual(
        (await client.patch(`/saas-settings/inquiries/${leadId}/status`, { status: 'Invalid' }, { headers: { Authorization: `Bearer ${superadminToken}` } })).status,
        400
      );
      const patchRes = await client.patch(
        `/saas-settings/inquiries/${leadId}/status`,
        { status: 'Contacted' },
        { headers: { Authorization: `Bearer ${superadminToken}` } }
      );
      assert.strictEqual(patchRes.status, 200);
      assert.strictEqual(patchRes.data.status, 'Contacted');
    });

    await test('POST /api/saas-settings/inquiries falls back cleanly to shared inquiries table when saas_inquiries is absent', async () => {
      stub = createSupabaseStub({ missingSaasInquiriesTable: true });
      supabase.from = stub.from;

      const createRes = await client.post('/saas-settings/inquiries', {
        firstName: 'Bimal',
        lastName: 'Kalita',
        email: 'bimal@hilltop.edu',
        organization: 'Hilltop High',
        message: 'Schedule demo',
      });
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(stub.db.inquiries.length, 1);
      assert.strictEqual(stub.db.inquiries[0].type, 'Demo Request');

      const listRes = await client.get('/saas-settings/inquiries', { headers: { Authorization: `Bearer ${superadminToken}` } });
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.data.length, 1);
      assert.strictEqual(listRes.data[0].organization, 'Hilltop High');
    });

    await test('Admin break config syncs via site_settings and reaches GET /api/student-portal/timetable/break-config', async () => {
      stub = createSupabaseStub();
      supabase.from = stub.from;

      const customBreak = {
        count: 2,
        break1: { afterPeriod: 2, label: 'Morning Snack', start: '10:20', end: '10:35' },
        break2: { afterPeriod: 5, label: 'Lunch Tiffin', start: '12:35', end: '13:05' },
      };

      const saveRes = await client.put(
        '/timetables/break-config',
        { breakConfig: customBreak },
        { headers: { Authorization: `Bearer ${schoolAdminToken}` } }
      );
      assert.strictEqual(saveRes.status, 200);
      assert.deepStrictEqual(saveRes.data.breakConfig, customBreak);

      const studentBreakRes = await client.get('/student-portal/timetable/break-config', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.strictEqual(studentBreakRes.status, 200);
      assert.deepStrictEqual(studentBreakRes.data.breakConfig, customBreak);
    });

    await test('Break config falls back safely when site_settings.timetable_break_config column does not exist yet', async () => {
      stub = createSupabaseStub({ missingBreakColumn: true });
      supabase.from = stub.from;

      const customBreak = {
        count: 1,
        break1: { afterPeriod: 3, label: 'Tiffin Break', start: '11:00', end: '11:30' },
        break2: { afterPeriod: 2, label: 'Short Break', start: '10:15', end: '10:30' },
      };

      const putRes = await client.put(
        '/timetables/break-config',
        { breakConfig: customBreak },
        { headers: { Authorization: `Bearer ${schoolAdminToken}` } }
      );
      assert.strictEqual(putRes.status, 200);
      assert(stub.db.class_timetable.some((r) => r.class_level === '__BREAK_CONFIG__' && r.is_published === false));

      // Verify GET /api/timetables/all excludes __BREAK_CONFIG__
      const allRes = await client.get('/timetables/all', { headers: { Authorization: `Bearer ${schoolAdminToken}` } });
      assert.strictEqual(allRes.status, 200);
      assert(allRes.data.every((r) => r.class_level !== '__BREAK_CONFIG__'));

      // Verify student gets fallback break config AND "Class IV" student receives IV-B timetable
      const [ttRes, breakRes] = await Promise.all([
        client.get('/student-portal/timetable', { headers: { Authorization: `Bearer ${studentToken}` } }),
        client.get('/student-portal/timetable/break-config', { headers: { Authorization: `Bearer ${studentToken}` } }),
      ]);
      assert.strictEqual(ttRes.status, 200);
      assert.strictEqual(ttRes.data.length, 1);
      assert.strictEqual(ttRes.data[0].subject, 'Mathematics');
      assert.strictEqual(breakRes.status, 200);
      assert.strictEqual(breakRes.data.breakConfig.break1.afterPeriod, 3);
      assert.strictEqual(breakRes.data.breakConfig.break1.label, 'Tiffin Break');
    });
  } finally {
    supabase.from = origFrom;
    transporter.sendMail = origSendMail;
    if (origEmailUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = origEmailUser;
    if (origEmailPass === undefined) delete process.env.EMAIL_PASS;
    else process.env.EMAIL_PASS = origEmailPass;
    server.close();
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
