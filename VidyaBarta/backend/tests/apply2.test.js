const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_for_apply2_suite';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');

function createSupabaseStub(options = {}) {
  const db = {
    admins: [
      { id: 'school-admin-1', name: 'School Admin', email: 'admin@school.local', role: 'admin', is_approved: true, school_id: 'school-1' },
      { id: 'other-admin-2', name: 'Other Admin', email: 'admin@other.local', role: 'admin', is_approved: true, school_id: 'school-2' },
      { id: 'viewer-user-1', name: 'Viewer User', email: 'viewer@school.local', role: 'viewer', is_approved: true, school_id: 'school-1' },
    ],
    schools: [
      { id: 'school-1', name: 'Holy Name School', platform_fee: 0, transaction_fee: 0 },
    ],
    school_wallets: [
      { id: 'wallet-1', school_id: 'school-1', balance: 1000 },
    ],
    wallet_ledger: [],
    students: [
      {
        id: 'stu-1',
        student_name: 'Aarav Sarma',
        admission_id: 'ADM-001',
        grade: 'Class IV',
        section: 'B',
        contact_number: '9999911111',
        school_id: 'school-1',
        enrollment_status: 'active',
      },
      {
        id: 'stu-2',
        student_name: 'Diya Gogoi',
        admission_id: 'ADM-002',
        grade: 'IV',
        section: 'B',
        contact_number: '9999922222',
        school_id: 'school-1',
        enrollment_status: 'active',
      },
      {
        id: 'stu-other',
        student_name: 'Other School Kid',
        admission_id: 'OTH-999',
        grade: 'IV',
        section: 'B',
        contact_number: '8888800000',
        school_id: 'school-2',
        enrollment_status: 'active',
      },
    ],
    fee_structures: [
      {
        id: 'fs-1',
        school_id: 'school-1',
        class_level: '4',
        base_tuition_fee: 1000,
        subject_fees: {
          semester_fees: {
            1: { tuition_fee: 1000 },
            2: { tuition_fee: 1200 },
          },
        },
      },
    ],
    transactions: [
      {
        id: 'tx-q2-1',
        school_id: 'school-1',
        student_id: 'stu-1',
        fee_record_id: 'QUARTER-2',
        gross_amount: 1350,
        net_to_school: 1350,
        status: 'pending',
        sbi_reference_id: 'UTR123456789',
        created_at: new Date().toISOString(),
      },
    ],
    student_fines: [],
    invoices: [],
  };

  const makeQuery = (table) => {
    const filters = [];
    const orFilters = [];
    const inFilters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;

    const tableMissingError = () => {
      if (options.missingStudentFinesTable && table === 'student_fines') {
        return { code: '42P01', message: 'relation "student_fines" does not exist' };
      }
      return null;
    };

    const parseOrExpr = (expr) => {
      // Handle patterns like "school_id.eq.school-1,school_id.is.null"
      const clauses = expr.split(',').map((c) => c.trim());
      return (row) =>
        clauses.some((clause) => {
          const eqMatch = clause.match(/^([^.]+)\.eq\.(.+)$/);
          if (eqMatch) return String(row[eqMatch[1]] ?? '') === eqMatch[2];
          const isNullMatch = clause.match(/^([^.]+)\.is\.null$/);
          if (isNullMatch) return row[isNullMatch[1]] === null || row[isNullMatch[1]] === undefined;
          return false;
        });
    };

    const applyFilters = (rows) =>
      rows.filter(
        (r) =>
          filters.every((fn) => fn(r)) &&
          orFilters.every((fn) => fn(r)) &&
          inFilters.every((fn) => fn(r))
      );

    const hydrateJoin = (row) => {
      if (table === 'student_fines' || table === 'invoices') {
        const stu = db.students.find((s) => s.id === row.student_id) || null;
        return { ...row, students: stu };
      }
      return row;
    };

    const execute = async () => {
      const tErr = tableMissingError();
      if (tErr) return { data: null, error: tErr };

      if (!db[table]) db[table] = [];
      const rows = db[table];

      if (pendingAction === 'update') {
        const matched = applyFilters(rows);
        const updated = matched.map((row) => hydrateJoin(Object.assign(row, pendingUpdate)));
        return { data: updated, error: null };
      }
      if (pendingAction === 'delete') {
        db[table] = rows.filter(
          (r) =>
            !(
              filters.every((fn) => fn(r)) &&
              orFilters.every((fn) => fn(r)) &&
              inFilters.every((fn) => fn(r))
            )
        );
        return { data: null, error: null };
      }
      return { data: applyFilters(rows).map(hydrateJoin), error: null };
    };

    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '') === String(val ?? ''));
        return builder;
      },
      in: (col, vals) => {
        inFilters.push((r) => vals.map(String).includes(String(r[col] ?? '')));
        return builder;
      },
      or: (expr) => {
        orFilters.push(parseOrExpr(expr));
        return builder;
      },
      insert: (payload) => {
        const tErr = tableMissingError();
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = tErr
          ? []
          : items.map((item, idx) => ({
              id: `${table}-${(db[table]?.length || 0) + idx + 1}`,
              created_at: new Date().toISOString(),
              ...item,
            }));
        if (!tErr) {
          if (!db[table]) db[table] = [];
          db[table].push(...inserted);
        }
        return {
          select: () => ({
            single: async () => (tErr ? { data: null, error: tErr } : { data: hydrateJoin(inserted[0]), error: null }),
            then: (resolve) => resolve(tErr ? { data: null, error: tErr } : { data: inserted.map(hydrateJoin), error: null }),
          }),
          then: (resolve) => resolve(tErr ? { data: null, error: tErr } : { data: inserted.map(hydrateJoin), error: null }),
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
  let stub = createSupabaseStub();
  supabase.from = stub.from;

  const feesRoutes = require('../routes/fees');
  const app = express();
  app.use(express.json());
  app.use('/api/fees', feesRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const client = axios.create({
    baseURL: `http://127.0.0.1:${server.address().port}/api`,
    validateStatus: () => true,
  });

  const schoolAdminToken = jwt.sign(
    { id: 'school-admin-1', role: 'admin', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const nonAdminToken = jwt.sign(
    { id: 'viewer-user-1', role: 'viewer', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  try {
    await test('Fines endpoints enforce auth & validation and isolate by school_id', async () => {
      assert.strictEqual((await client.get('/fees/fines')).status, 401);
      assert.strictEqual(
        (await client.get('/fees/fines', { headers: { Authorization: `Bearer ${nonAdminToken}` } })).status,
        403
      );

      const adminCfg = { headers: { Authorization: `Bearer ${schoolAdminToken}` } };
      assert.strictEqual((await client.post('/fees/fines', { student_id: 'stu-1', amount: -5, reason: 'Bad' }, adminCfg)).status, 400);
      assert.strictEqual((await client.post('/fees/fines', { student_id: 'stu-1', amount: 100, reason: '' }, adminCfg)).status, 400);
      assert.strictEqual((await client.post('/fees/fines', { student_id: 'stu-other', amount: 100, reason: 'Cross-school blocked' }, adminCfg)).status, 404);
    });

    await test('Single & bulk class fine issuance, /my-dues breakdown inclusion, and verification auto-settlement', async () => {
      const adminCfg = { headers: { Authorization: `Bearer ${schoolAdminToken}` } };

      // Single student fine attached to Quarter 2
      const singleRes = await client.post(
        '/fees/fines',
        {
          student_id: 'stu-1',
          category: 'Library Fine',
          reason: 'Late return of Physics book',
          amount: 150,
          quarter: 2,
        },
        adminCfg
      );
      assert.strictEqual(singleRes.status, 201);
      assert.strictEqual(singleRes.data.fines.length, 1);

      // Quarter 1-only fine on stu-2 should NOT appear in Quarter 2 dues
      const bulkRes = await client.post(
        '/fees/fines',
        {
          class_level: 'IV',
          section: 'B',
          category: 'Late Fee',
          reason: 'Late Q1 tuition submission',
          amount: 75,
          quarter: 1,
        },
        adminCfg
      );
      assert.strictEqual(bulkRes.status, 201);
      assert.strictEqual(bulkRes.data.fines.length, 2, 'Should apply to both Class IV-B students (stu-1 and stu-2) in school-1 only');

      const listRes = await client.get('/fees/fines', adminCfg);
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.data.summary.unpaidCount, 3);
      assert.strictEqual(listRes.data.summary.unpaidTotal, 300);

      // Check Quarter 2 dues for stu-1: 1200 tuition + 150 Q2 fine = 1350
      const q2Dues = await client.get('/fees/my-dues', {
        params: { admissionId: 'ADM-001', contactNumber: '9999911111', quarter: 2 },
      });
      assert.strictEqual(q2Dues.status, 200);
      assert.strictEqual(q2Dues.data.total, 1350);
      assert.strictEqual(q2Dues.data.breakdown['Library Fine: Late return of Physics book'], 150);

      // Check Quarter 2 dues for stu-2: Q1 fine is NOT added to Q2
      const stu2Q2Dues = await client.get('/fees/my-dues', {
        params: { admissionId: 'ADM-002', contactNumber: '9999922222', quarter: 2 },
      });
      assert.strictEqual(stu2Q2Dues.status, 200);
      assert.strictEqual(stu2Q2Dues.data.total, 1200);

      // Verifying QUARTER-2 transaction settles matching unpaid fine for stu-1 automatically
      const verifyRes = await client.put('/fees/transactions/tx-q2-1/verify', {}, adminCfg);
      assert.strictEqual(verifyRes.status, 200);

      const postVerifyList = await client.get('/fees/fines?status=Paid', adminCfg);
      assert.strictEqual(postVerifyList.status, 200);
      assert.strictEqual(postVerifyList.data.fines.length, 1);
      assert.strictEqual(postVerifyList.data.fines[0].student_id, 'stu-1');
    });

    await test('Waive, reopen, and delete operations update ledger state accurately', async () => {
      const adminCfg = { headers: { Authorization: `Bearer ${schoolAdminToken}` } };
      const listRes = await client.get('/fees/fines?status=Unpaid', adminCfg);
      const targetId = listRes.data.fines[0].id;

      assert.strictEqual((await client.patch(`/fees/fines/${targetId}`, { status: 'Bad' }, adminCfg)).status, 400);

      const waiveRes = await client.patch(`/fees/fines/${targetId}`, { status: 'Waived', admin_remarks: 'Approved' }, adminCfg);
      assert.strictEqual(waiveRes.status, 200);
      assert.strictEqual(waiveRes.data.fine.status, 'Waived');

      const reopenRes = await client.patch(`/fees/fines/${targetId}`, { status: 'Unpaid' }, adminCfg);
      assert.strictEqual(reopenRes.status, 200);
      assert.strictEqual(reopenRes.data.fine.status, 'Unpaid');

      const delRes = await client.delete(`/fees/fines/${targetId}`, adminCfg);
      assert.strictEqual(delRes.status, 200);
    });

    await test('Falls back seamlessly to invoices table when student_fines migration has not been run yet', async () => {
      stub = createSupabaseStub({ missingStudentFinesTable: true });
      supabase.from = stub.from;

      const adminCfg = { headers: { Authorization: `Bearer ${schoolAdminToken}` } };
      const createRes = await client.post(
        '/fees/fines',
        {
          student_id: 'stu-1',
          category: 'Disciplinary Fine',
          reason: 'Broken lab glassware',
          amount: 200,
        },
        adminCfg
      );
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(stub.db.invoices.length, 1);

      // Should add into Q1 dues (because quarter is null -> Any Active Quarter)
      const q1Dues = await client.get('/fees/my-dues', {
        params: { admissionId: 'ADM-001', contactNumber: '9999911111', quarter: 1 },
      });
      assert.strictEqual(q1Dues.status, 200);
      assert.strictEqual(q1Dues.data.total, 1200); // 1000 tuition + 200 fine

      const fineId = createRes.data.fines[0].id;
      const patchRes = await client.patch(`/fees/fines/${fineId}`, { status: 'Waived' }, adminCfg);
      assert.strictEqual(patchRes.status, 200);
      assert.strictEqual(patchRes.data.fine.status, 'Waived');

      // Waived fine must no longer appear in dues
      const q1AfterWaive = await client.get('/fees/my-dues', {
        params: { admissionId: 'ADM-001', contactNumber: '9999911111', quarter: 1 },
      });
      assert.strictEqual(q1AfterWaive.status, 200);
      assert.strictEqual(q1AfterWaive.data.total, 1000);
    });
  } finally {
    supabase.from = origFrom;
    server.close();
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
