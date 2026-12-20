const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'connected_workflows_test_secret_0123456789abcdef';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';
process.env.EMAIL_USER = process.env.EMAIL_USER || 'noreply@school1.local';
process.env.FRONTEND_URL = 'https://portal.school1.local';

const supabase = require('../config/supabase');
const mailer = require('../utils/mailer');
const { getDayOfWeekFromDate } = require('../services/substitutionService');
const communicationRoutes = require('../routes/communication');
const certificatesRoutes = require('../routes/certificates');
const staffRoutes = require('../routes/staff');

function createConnectedSupabaseStub() {
  const db = {
    admins: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'School 1 Principal',
        email: 'principal@school1.local',
        role: 'principal',
        is_approved: true,
        school_id: 'school-1',
      },
    ],
    schools: [
      {
        id: 'school-1',
        name: 'Holy Name HS School',
        address: 'Sivasagar, Assam',
        udise_code: '18160406706',
        phone: '9999999999',
        email: 'office@school1.local',
      },
    ],
    students: [
      {
        id: 'stu-s1-1',
        school_id: 'school-1',
        student_name: 'Aarav Sarma',
        admission_id: 'HNS-101',
        grade: 'CLASS X',
        section: 'A',
        guardian_name: 'B. Sarma',
        guardian_phone: '9864000001',
        contact_number: '9864000001',
        email: 'aarav.parent@test.local',
        pen_number: '23343046652',
        enrollment_status: 'active',
      },
      {
        id: 'stu-s1-2',
        school_id: 'school-1',
        student_name: 'Priya Das',
        admission_id: 'HNS-102',
        grade: 'IX',
        section: 'B',
        guardian_name: 'R. Das',
        contact_number: '9864000002',
        email: null, // No email; has phone only
        enrollment_status: 'active',
      },
      {
        id: 'stu-s2-1',
        school_id: 'school-2',
        student_name: 'Other School Student',
        admission_id: 'OTH-999',
        grade: 'X',
        section: 'A',
        email: 'other@school2.local',
        enrollment_status: 'active',
      },
    ],
    student_academic_records: [],
    student_fee_profiles: [
      { school_id: 'school-1', student_id: 'stu-s1-1', total_pending: 1200, total_fines_due: 0 },
      { school_id: 'school-1', student_id: 'stu-s1-2', total_pending: 0, total_fines_due: 0 },
    ],
    transactions: [
      { id: 'tx-1', school_id: 'school-1', student_id: 'stu-s1-2', status: 'pending' },
    ],
    communication_logs: [],
    certificates_issued: [],
    staff: [
      { id: 'staff-absent', name: 'R. Bezbaruah', email: 'rb@school1.local', phone: '9864100001', role: 'Teacher', is_approved: true },
      { id: 'staff-math-free', name: 'M. Kalita', email: 'mk@school1.local', phone: '9864100002', role: 'Teacher', is_approved: true },
      { id: 'staff-busy', name: 'S. Bora', email: 'sb@school1.local', phone: '9864100003', role: 'Teacher', is_approved: true },
      { id: 'staff-other-free', name: 'K. Gogoi', email: 'kg@school1.local', phone: '9864100004', role: 'Teacher', is_approved: true },
    ],
    leave_applications: [
      {
        id: 'leave-1',
        staff_id: 'staff-absent',
        start_date: '2026-12-21', // Monday
        end_date: '2026-12-22',
        leave_type: 'CL',
        status: 'Approved',
      },
    ],
    class_timetable: [
      // Absent teacher teaches Class X-A Period 1 Mathematics on Monday
      {
        id: 'tt-absent-1',
        class_level: 'CLASS X',
        section: 'A',
        day_of_week: 'Monday',
        period_number: 1,
        subject: 'Mathematics',
        staff_id: 'staff-absent',
        start_time: '09:00',
        end_time: '09:45',
      },
      // staff-math-free teaches Mathematics in Period 2 (so is a Subject Match and FREE in Period 1!)
      {
        id: 'tt-math-2',
        class_level: 'CLASS IX',
        section: 'A',
        day_of_week: 'Monday',
        period_number: 2,
        subject: 'Mathematics',
        staff_id: 'staff-math-free',
        start_time: '09:45',
        end_time: '10:30',
      },
      // staff-busy is busy in Period 1 teaching Class VIII-A
      {
        id: 'tt-busy-1',
        class_level: 'CLASS VIII',
        section: 'A',
        day_of_week: 'Monday',
        period_number: 1,
        subject: 'Science',
        staff_id: 'staff-busy',
        start_time: '09:00',
        end_time: '09:45',
      },
    ],
    class_assignments: [],
    teacher_substitutions: [],
    admin_activity: [],
  };

  const makeQuery = (table) => {
    const filters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;
    let orderCol = null;
    let orderAsc = true;
    let rowLimit = null;

    const getTable = () => {
      if (!db[table]) db[table] = [];
      return db[table];
    };

    const execute = async () => {
      let rows = getTable().filter((r) => filters.every((fn) => fn(r)));
      if (pendingAction === 'update') {
        rows = rows.map((r) => Object.assign(r, pendingUpdate));
        return { data: rows, error: null };
      }
      if (pendingAction === 'delete') {
        db[table] = getTable().filter((r) => !filters.every((fn) => fn(r)));
        return { data: null, error: null };
      }
      if (orderCol) {
        rows = [...rows].sort((a, b) => {
          const av = String(a[orderCol] ?? '');
          const bv = String(b[orderCol] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (rowLimit != null) rows = rows.slice(0, rowLimit);

      // Attach joined student details when querying certificates_issued
      if (table === 'certificates_issued') {
        rows = rows.map((c) => ({
          ...c,
          students: db.students.find((s) => s.id === c.student_id) || null,
        }));
      }
      return { data: rows, error: null };
    };

    const builder = {
      select: () => builder,
      eq: (col, val) => {
        filters.push((r) => String(r[col] ?? '') === String(val ?? ''));
        return builder;
      },
      neq: (col, val) => {
        filters.push((r) => String(r[col] ?? '') !== String(val ?? ''));
        return builder;
      },
      lte: (col, val) => {
        filters.push((r) => String(r[col] ?? '') <= String(val));
        return builder;
      },
      gte: (col, val) => {
        filters.push((r) => String(r[col] ?? '') >= String(val));
        return builder;
      },
      in: (col, vals) => {
        const set = new Set((vals || []).map((v) => String(v)));
        filters.push((r) => set.has(String(r[col] ?? '')));
        return builder;
      },
      or: (expr) => {
        if (String(expr).includes('school_id.eq.')) {
          const sid = String(expr).match(/school_id\.eq\.([^,]+)/)?.[1];
          filters.push((r) => String(r.school_id ?? '') === sid || r.school_id === null || r.school_id === undefined);
        }
        return builder;
      },
      ilike: (col, pattern) => {
        const needle = String(pattern || '').replace(/%/g, '').toLowerCase();
        filters.push((r) => String(r[col] ?? '').toLowerCase().includes(needle));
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
        const rows = getTable();
        const inserted = items.map((item, idx) => ({
          id: item.id || `${table}-${rows.length + idx + 1}`,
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
      delete: () => {
        pendingAction = 'delete';
        return builder;
      },
      maybeSingle: async () => {
        const { data } = await execute();
        return { data: data[0] || null, error: null };
      },
      single: async () => {
        const { data } = await execute();
        if (!data[0] && pendingAction === 'select') {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: data[0] || null, error: null };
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
  const origSendEmail = mailer.sendEmail;
  const sentEmails = [];
  const stub = createConnectedSupabaseStub();
  supabase.from = stub.from;
  mailer.sendEmail = async (opts) => {
    sentEmails.push(opts);
    return { messageId: `mock-${sentEmails.length}` };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/communication', communicationRoutes);
  app.use('/api/certificates', certificatesRoutes);
  app.use('/api/staff', staffRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const client = axios.create({
    baseURL: `http://127.0.0.1:${server.address().port}/api`,
    validateStatus: () => true,
  });
  const adminToken = jwt.sign(
    { id: '11111111-1111-4111-8111-111111111111', role: 'principal', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const authCfg = { headers: { Authorization: `Bearer ${adminToken}` } };

  try {
    // 1. COMMUNICATION HUB TESTS
    await test('Communication recipients resolves tenant-scoped audiences, fee defaulters, and UPI pending queues', async () => {
      const allParents = await client.get('/communication/recipients?audience=All%20Parents', authCfg);
      assert.strictEqual(allParents.status, 200);
      assert.strictEqual(allParents.data.summary.total, 2);
      assert.strictEqual(allParents.data.summary.withEmail, 1);
      assert.strictEqual(allParents.data.summary.withPhone, 2);

      const class10 = await client.get('/communication/recipients?audience=Class%20Parents&classLevel=X', authCfg);
      assert.strictEqual(class10.status, 200);
      assert.strictEqual(class10.data.summary.total, 1);

      const defaulters = await client.get('/communication/recipients?audience=Fee%20Defaulters', authCfg);
      assert.strictEqual(defaulters.status, 200);
      assert.strictEqual(defaulters.data.summary.total, 1);
      assert.strictEqual(defaulters.data.sample[0].studentName, 'Aarav Sarma');

      const pendingUpi = await client.get('/communication/recipients?audience=Pending%20UPI%20Verification', authCfg);
      assert.strictEqual(pendingUpi.status, 200);
      assert.strictEqual(pendingUpi.data.summary.total, 1);
      assert.strictEqual(pendingUpi.data.sample[0].studentName, 'Priya Das');
    });

    await test('POST /api/communication dispatches real SMTP emails and builds WhatsApp launch links', async () => {
      sentEmails.length = 0;
      const emailRes = await client.post(
        '/communication',
        {
          audience: 'All Parents',
          channel: 'Email',
          subject: 'Term Exam Notice',
          message: 'Please note <Term 1> begins Monday.',
        },
        authCfg
      );
      assert.strictEqual(emailRes.status, 201);
      assert.strictEqual(emailRes.data.delivery.deliveredEmails, 1);
      assert.strictEqual(emailRes.data.delivery.skippedNoEmail, 1);
      assert.strictEqual(sentEmails.length, 1);
      assert.strictEqual(sentEmails[0].to, 'aarav.parent@test.local');
      assert(sentEmails[0].html.includes('&lt;Term 1&gt;'), 'HTML email body must escape special characters');

      const waRes = await client.post(
        '/communication',
        {
          audience: 'All Parents',
          channel: 'WhatsApp',
          message: 'Pay quarterly fee on portal',
        },
        authCfg
      );
      assert.strictEqual(waRes.status, 201);
      assert.strictEqual(waRes.data.delivery.whatsappLinks.length, 2);
      assert(waRes.data.delivery.whatsappLinks[0].waUrl.startsWith('https://wa.me/91'));
    });

    // 2. QR CERTIFICATES TESTS
    let issuedCert = null;
    await test('POST /api/certificates isolates cross-school students and issues QR-signed TC', async () => {
      const forbidden = await client.post(
        '/certificates',
        { student_id: 'stu-s2-1', certificate_type: 'Transfer Certificate' },
        authCfg
      );
      assert.strictEqual(forbidden.status, 403);

      const ok = await client.post(
        '/certificates',
        {
          student_id: 'stu-s1-1',
          certificate_type: 'Transfer Certificate',
          remarks: 'Good conduct and dues cleared',
        },
        authCfg
      );
      assert.strictEqual(ok.status, 201);
      issuedCert = ok.data;
      assert(issuedCert.certificate_number.startsWith('TC-'));
      assert.strictEqual(issuedCert.qr_token.length, 48);
      assert(issuedCert.verificationUrl.includes(`/verify/certificate/${issuedCert.qr_token}`));
      assert.strictEqual(issuedCert.student.pen_number, '23343046652');
    });

    await test('Public /api/certificates/verify/:token validates authentic certs and respects revoke/restore', async () => {
      const valid = await client.get(`/certificates/verify/${issuedCert.qr_token}`);
      assert.strictEqual(valid.status, 200);
      assert.strictEqual(valid.data.valid, true);
      assert.strictEqual(valid.data.data.studentName, 'Aarav Sarma');

      const revokeRes = await client.patch(`/certificates/${issuedCert.id}/revoke`, { revoke: true }, authCfg);
      assert.strictEqual(revokeRes.status, 200);

      const afterRevoke = await client.get(`/certificates/verify/${issuedCert.qr_token}`);
      assert.strictEqual(afterRevoke.status, 400);
      assert.strictEqual(afterRevoke.data.valid, false);

      const restoreRes = await client.patch(`/certificates/${issuedCert.id}/revoke`, { revoke: false }, authCfg);
      assert.strictEqual(restoreRes.status, 200);
      assert.strictEqual((await client.get(`/certificates/verify/${issuedCert.qr_token}`)).status, 200);

      assert.strictEqual((await client.get('/certificates/verify/nonexistent-token')).status, 404);
    });

    // 3. DAILY PROXY / SUBSTITUTION PLANNER TESTS
    await test('Daily substitution planner detects leave periods and ranks free subject-match teacher first', async () => {
      assert.strictEqual(getDayOfWeekFromDate('2026-12-21'), 'Monday');

      const planRes = await client.get('/staff/admin/substitutions?date=2026-12-21', authCfg);
      assert.strictEqual(planRes.status, 200);
      const { summary, affectedSlots } = planRes.data;
      assert.strictEqual(summary.teachersOnLeaveCount, 1);
      assert.strictEqual(summary.totalAffectedPeriods, 1);
      assert.strictEqual(summary.uncoveredPeriods, 1);

      const slot = affectedSlots[0];
      assert.strictEqual(slot.classLevel, 'CLASS X');
      assert.strictEqual(slot.subject, 'Mathematics');
      // staff-busy & staff-absent must NOT be recommended; staff-math-free must rank 1st!
      const candidateIds = slot.recommendedTeachers.map((c) => c.id);
      assert(!candidateIds.includes('staff-busy'), 'Busy teacher in Period 1 must be excluded');
      assert(!candidateIds.includes('staff-absent'), 'Absent teacher must be excluded');
      assert.strictEqual(candidateIds[0], 'staff-math-free', 'Free teacher teaching Mathematics must rank #1');
      assert.strictEqual(slot.recommendedTeachers[0].isSubjectMatch, true);
    });

    await test('Assigning and cancelling proxy substitutions enforces timetable clash checks', async () => {
      // Clash with regular class_timetable Period 1
      const clashRes = await client.post(
        '/staff/admin/substitutions',
        {
          substitution_date: '2026-12-21',
          period_number: 1,
          class_level: 'CLASS X',
          section: 'A',
          subject: 'Mathematics',
          absent_staff_id: 'staff-absent',
          substitute_staff_id: 'staff-busy',
        },
        authCfg
      );
      assert.strictEqual(clashRes.status, 409);

      // Valid proxy assignment
      const assignRes = await client.post(
        '/staff/admin/substitutions',
        {
          substitution_date: '2026-12-21',
          period_number: 1,
          class_level: 'CLASS X',
          section: 'A',
          subject: 'Mathematics',
          absent_staff_id: 'staff-absent',
          substitute_staff_id: 'staff-math-free',
          leave_id: 'leave-1',
        },
        authCfg
      );
      assert.strictEqual(assignRes.status, 201);
      const subId = assignRes.data.substitution.id;

      // Summary reflects 1 assigned proxy, 0 uncovered
      const updatedPlan = await client.get('/staff/admin/substitutions?date=2026-12-21', authCfg);
      assert.strictEqual(updatedPlan.data.summary.assignedProxies, 1);
      assert.strictEqual(updatedPlan.data.summary.uncoveredPeriods, 0);

      // Same teacher cannot double-proxy in a different class during the same Period 1
      const doubleProxyRes = await client.post(
        '/staff/admin/substitutions',
        {
          substitution_date: '2026-12-21',
          period_number: 1,
          class_level: 'CLASS VII',
          section: 'A',
          subject: 'English',
          absent_staff_id: 'staff-absent',
          substitute_staff_id: 'staff-math-free',
        },
        authCfg
      );
      assert.strictEqual(doubleProxyRes.status, 409);

      // Cancel restores uncovered count
      const delRes = await client.delete(`/staff/admin/substitutions/${subId}`, authCfg);
      assert.strictEqual(delRes.status, 200);
      const afterCancel = await client.get('/staff/admin/substitutions?date=2026-12-21', authCfg);
      assert.strictEqual(afterCancel.data.summary.assignedProxies, 0);
      assert.strictEqual(afterCancel.data.summary.uncoveredPeriods, 1);
    });
  } finally {
    supabase.from = origFrom;
    mailer.sendEmail = origSendEmail;
    server.close();
  }

  console.log(`\nSUMMARY: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
