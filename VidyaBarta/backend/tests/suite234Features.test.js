const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'suite234_test_secret_0123456789abcdef';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');

const studentPortalRoutes = require('../routes/studentPortal');
const staffRoutes = require('../routes/staff');
const supportTicketsRoutes = require('../routes/supportTickets');
const libraryRoutes = require('../routes/library');
const transportRoutes = require('../routes/transport');
const expenseRoutes = require('../routes/expenses');
const saasBillingRoutes = require('../routes/saasBilling');
const studentRoutes = require('../routes/students');
const authRoutes = require('../routes/auth');
const { sanitizeFilterValue, sanitizeIdentifier } = require('../utils/sanitizeFilter');

function createSuite234SupabaseStub() {
  const db = {
    admins: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Principal User',
        email: 'principal@school1.local',
        role: 'principal',
        is_approved: true,
        school_id: 'school-1',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Platform SuperAdmin',
        email: 'super@vidyabarta.local',
        role: 'superadmin',
        is_approved: true,
        school_id: null,
      },
    ],
    schools: [
      {
        id: 'school-1',
        name: 'Holy Name HS School',
        email: 'office@school1.local',
        address: 'Sivasagar, Assam',
        package: 'Growth',
        status: 'Active',
        max_students: 2,
        max_staff: 2,
        subscription_start: '2026-01-01',
        subscription_end: '2028-12-31',
        billing_cycle: 'monthly',
        gst_number: '18AABCU9603R1ZM',
      },
    ],
    packages: [
      {
        id: 'pkg-growth',
        name: 'Growth',
        max_students: 500,
        max_staff: 50,
        monthly_price: 2999,
        annual_price: 29990,
        gst_percentage: 18,
      },
    ],
    students: [
      {
        id: 'stu-1',
        school_id: 'school-1',
        student_name: 'Aarav Sarma',
        admission_id: 'HN-101',
        grade: 'CLASS X',
        section: 'A',
        contact_number: '9864000001',
        enrollment_status: 'active',
      },
      {
        id: 'stu-other-school',
        school_id: 'school-2',
        student_name: 'Other School Student',
        admission_id: 'OTH-201',
        grade: 'CLASS X',
        section: 'A',
        contact_number: '9864999999',
        enrollment_status: 'active',
      },
    ],
    student_academic_records: [],
    student_fee_profiles: [
      { id: 'sfp-1', school_id: 'school-1', student_id: 'stu-1', total_pending: 0, total_fines_due: 0 },
    ],
    staff: [
      {
        id: 'staff-1',
        school_id: 'school-1',
        name: 'M. Kalita',
        email: 'mk@school1.local',
        phone: '9864100001',
        role: 'Teacher',
        is_approved: true,
      },
    ],
    teachers: [],
    student_attendance: [
      { id: 'att-1', school_id: 'school-1', student_id: 'stu-1', date: '2026-10-01', status: 'present' },
      { id: 'att-2', school_id: 'school-1', student_id: 'stu-1', date: '2026-10-02', status: 'absent' },
      { id: 'att-3', school_id: 'school-1', student_id: 'stu-1', date: '2026-10-03', status: 'late' },
      { id: 'att-4', school_id: 'school-1', student_id: 'stu-1', date: '2026-11-05', status: 'half-day' },
    ],
    assignments: [],
    student_homework_status: [],
    student_support_tickets: [],
    library_books: [],
    library_issues: [],
    student_fines: [],
    transport_routes: [],
    transport_stops: [],
    student_transport_assignments: [],
    school_expenses: [],
    transactions: [
      { id: 'tx-verified-1', school_id: 'school-1', student_id: 'stu-1', gross_amount: 12000, net_to_school: 12000, status: 'verified', created_at: '2026-10-10T10:00:00Z' },
      { id: 'tx-pending-1', school_id: 'school-1', student_id: 'stu-1', gross_amount: 5000, net_to_school: 5000, status: 'pending', created_at: '2026-10-11T10:00:00Z' },
    ],
    saas_invoices: [],
    admin_activity: [],
    student_activity_logs: [],
  };

  const enrichRow = (table, row) => {
    const out = { ...row };
    if (table === 'assignments') {
      out.staff = db.staff.find((s) => s.id === row.staff_id) || null;
    } else if (table === 'student_support_tickets') {
      out.students = db.students.find((s) => s.id === row.student_id) || null;
    } else if (table === 'library_issues') {
      out.book = db.library_books.find((b) => b.id === row.book_id) || null;
      out.students = db.students.find((s) => s.id === row.student_id) || null;
    } else if (table === 'student_transport_assignments') {
      out.route = db.transport_routes.find((r) => r.id === row.route_id) || null;
      out.stop = db.transport_stops.find((st) => st.id === row.stop_id) || null;
      out.students = db.students.find((s) => s.id === row.student_id) || null;
    } else if (table === 'saas_invoices') {
      out.schools = db.schools.find((sc) => sc.id === row.school_id) || null;
    }
    return out;
  };

  const makeQuery = (table) => {
    const filters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;
    let pendingInsert = null;
    let orderCols = [];
    let rowLimit = null;

    const getTable = () => {
      if (!db[table]) db[table] = [];
      return db[table];
    };

    const run = async () => {
      const tableRows = getTable();

      if (pendingAction === 'insert') {
        const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
        const inserted = items.map((item, idx) => ({
          id: item.id || `${table}-${tableRows.length + idx + 1}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        tableRows.push(...inserted);
        return { data: inserted.map((r) => enrichRow(table, r)), error: null };
      }

      if (pendingAction === 'upsert') {
        const { payload, onConflict } = pendingInsert;
        const items = Array.isArray(payload) ? payload : [payload];
        const keys = onConflict ? onConflict.split(',').map((k) => k.trim()) : ['id'];
        const results = [];

        items.forEach((item, idx) => {
          const existingIdx = tableRows.findIndex((existing) =>
            keys.every((k) => item[k] !== undefined && String(existing[k] ?? '') === String(item[k] ?? ''))
          );
          if (existingIdx >= 0) {
            tableRows[existingIdx] = { ...tableRows[existingIdx], ...item };
            results.push(enrichRow(table, tableRows[existingIdx]));
          } else {
            const row = {
              id: item.id || `${table}-${tableRows.length + idx + 1}`,
              created_at: item.created_at || new Date().toISOString(),
              ...item,
            };
            tableRows.push(row);
            results.push(enrichRow(table, row));
          }
        });
        return { data: results, error: null };
      }

      let matched = tableRows.filter((r) => filters.every((fn) => fn(r)));

      if (pendingAction === 'update') {
        matched.forEach((r) => Object.assign(r, pendingUpdate));
        return { data: matched.map((r) => enrichRow(table, r)), error: null };
      }

      if (pendingAction === 'delete') {
        db[table] = tableRows.filter((r) => !filters.every((fn) => fn(r)));
        return { data: null, error: null };
      }

      if (orderCols.length > 0) {
        matched = [...matched].sort((a, b) => {
          for (const { col, asc } of orderCols) {
            const av = String(a[col] ?? '');
            const bv = String(b[col] ?? '');
            if (av !== bv) return asc ? av.localeCompare(bv) : bv.localeCompare(av);
          }
          return 0;
        });
      }

      if (rowLimit != null) {
        matched = matched.slice(0, rowLimit);
      }

      const enriched = matched.map((r) => enrichRow(table, r));
      return { data: enriched, count: enriched.length, error: null };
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
        orderCols.push({ col, asc: opts.ascending !== false });
        return builder;
      },
      limit: (n) => {
        rowLimit = n;
        return builder;
      },
      insert: (payload) => {
        pendingAction = 'insert';
        pendingInsert = payload;
        return builder;
      },
      upsert: (payload, opts = {}) => {
        pendingAction = 'upsert';
        pendingInsert = { payload, onConflict: opts.onConflict || '' };
        return builder;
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
        const res = await run();
        if (!res.data || res.data.length === 0) {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: res.data[0], error: null };
      },
      maybeSingle: async () => {
        const res = await run();
        return { data: res.data && res.data.length > 0 ? res.data[0] : null, error: null };
      },
      then: (resolve, reject) => run().then(resolve, reject),
    };

    return builder;
  };

  return {
    db,
    from: (table) => makeQuery(table),
  };
}

describe('Suites 2, 3, and 4 end-to-end feature routes', () => {
  let server;
  let baseUrl;
  let stub;
  let originalFrom;
  let studentToken;
  let staffToken;
  let adminToken;
  let superAdminToken;

  before(async () => {
    originalFrom = supabase.from;
    stub = createSuite234SupabaseStub();
    supabase.from = stub.from;

    studentToken = jwt.sign({ id: 'stu-1', school_id: 'school-1', role: 'student' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    staffToken = jwt.sign({ id: 'staff-1', school_id: 'school-1', role: 'Teacher' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    adminToken = jwt.sign({ id: '11111111-1111-4111-8111-111111111111', role: 'principal', school_id: 'school-1' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    superAdminToken = jwt.sign({ id: '22222222-2222-4222-8222-222222222222', role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const app = express();
    app.use(express.json());
    app.use('/api/student-portal', studentPortalRoutes);
    app.use('/api/staff', staffRoutes);
    app.use('/api/support-tickets', supportTicketsRoutes);
    app.use('/api/library', libraryRoutes);
    app.use('/api/transport', transportRoutes);
    app.use('/api/expenses', expenseRoutes);
    app.use('/api/saas-billing', saasBillingRoutes);
    app.use('/api/students', studentRoutes);
    app.use('/api/auth', authRoutes);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;
  });

  after(async () => {
    supabase.from = originalFrom;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('Suite 2.1: Student Attendance summary and monthly filter calculate accurately', async () => {
    const res = await axios.get(`${baseUrl}/student-portal/attendance?month=2026-10`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.overall.totalDays, 4);
    assert.equal(res.data.overall.present, 1);
    assert.equal(res.data.overall.absent, 1);
    assert.equal(res.data.overall.late, 1);
    assert.equal(res.data.overall.halfDay, 1);
    // (1 + 1 + 0.5) / 4 = 62.5%
    assert.equal(res.data.overall.percentage, 62.5);
    assert.equal(res.data.filteredSummary.totalDays, 3);
    assert.equal(res.data.records.length, 3);
  });

  it('Suite 2.2: Staff posts Homework/Syllabus -> Student filters & completes -> Staff removes', async () => {
    const createRes = await axios.post(
      `${baseUrl}/staff/assignments`,
      {
        class_level: 'X',
        section: 'A',
        subject: 'Mathematics',
        material_type: 'Syllabus',
        title: 'Quadratic Equations Unit Test Syllabus',
        description: 'Ex 4.1 to 4.4',
        deadline: '2026-11-15',
      },
      { headers: { Authorization: `Bearer ${staffToken}` } }
    );
    assert.equal(createRes.status, 201);
    const assignmentId = createRes.data.id;

    // Wrong class should NOT leak into Class X-A student's view
    await axios.post(
      `${baseUrl}/staff/assignments`,
      {
        class_level: 'CLASS VIII',
        section: 'B',
        subject: 'History',
        material_type: 'Homework',
        title: 'VIII History Homework',
      },
      { headers: { Authorization: `Bearer ${staffToken}` } }
    );

    const listRes = await axios.get(`${baseUrl}/student-portal/assignments`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);
    assert.equal(listRes.data[0].id, assignmentId);
    assert.equal(listRes.data[0].completion_status, 'pending');
    assert.equal(listRes.data[0].teacher_name, 'M. Kalita');

    const compRes = await axios.post(
      `${baseUrl}/student-portal/assignments/${assignmentId}/complete`,
      { status: 'completed', submission_note: 'Solved all 15 questions' },
      { headers: { Authorization: `Bearer ${studentToken}` } }
    );
    assert.equal(compRes.status, 200);
    assert.equal(compRes.data.status, 'completed');

    const afterCompleteRes = await axios.get(`${baseUrl}/student-portal/assignments`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(afterCompleteRes.data[0].completion_status, 'completed');
    assert.equal(afterCompleteRes.data[0].submission_note, 'Solved all 15 questions');

    const delRes = await axios.delete(`${baseUrl}/staff/assignments/${assignmentId}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(delRes.status, 200);
  });

  it('Suite 2.3: Support Tickets support UPI UTR submission by student and Admin resolution', async () => {
    const createRes = await axios.post(
      `${baseUrl}/support-tickets`,
      {
        category: 'UPI / Payment Dispute',
        subject: 'UPI payment still pending',
        reference_code: 'UTR418923451234',
        description: 'Paid tuition fee via Google Pay',
      },
      { headers: { Authorization: `Bearer ${studentToken}` } }
    );
    assert.equal(createRes.status, 201);
    assert.match(createRes.data.ticket_number, /^TKT-/);
    assert.equal(createRes.data.status, 'Open');

    const adminList = await axios.get(`${baseUrl}/support-tickets`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.data.length, 1);
    assert.equal(adminList.data[0].students.student_name, 'Aarav Sarma');

    const patchRes = await axios.patch(
      `${baseUrl}/support-tickets/${createRes.data.id}`,
      { status: 'Resolved', admin_reply: 'Verified against HDFC statement' },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.status, 'Resolved');

    const stuList = await axios.get(`${baseUrl}/support-tickets/my`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(stuList.data[0].admin_reply, 'Verified against HDFC statement');
  });

  it('Suite 3.1: Library issue decrements stock and overdue return auto-posts Library Fine to student ledger', async () => {
    const bookRes = await axios.post(
      `${baseUrl}/library/books`,
      { title: 'Concepts of Physics', author: 'H.C. Verma', total_copies: 2, daily_fine_rate: 10 },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.data.available_copies, 2);

    const issueRes = await axios.post(
      `${baseUrl}/library/issue`,
      { book_id: bookRes.data.id, student_id: 'stu-1', due_date: '2026-10-10' },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(issueRes.status, 201);
    assert.equal(stub.db.library_books[0].available_copies, 1);

    const myBooksDuringIssue = await axios.get(`${baseUrl}/library/my-books`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(myBooksDuringIssue.data.length, 1);

    // Return 4 days overdue -> 4 * 10 = Rs. 40 Library Fine
    const returnRes = await axios.post(
      `${baseUrl}/library/issues/${issueRes.data.id}/return`,
      { returned_date: '2026-10-14' },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(returnRes.status, 200);
    assert.equal(returnRes.data.overdueDays, 4);
    assert.equal(returnRes.data.fineAmount, 40);
    assert.equal(stub.db.library_books[0].available_copies, 2);
    assert.equal(stub.db.student_fines.length, 1);
    assert.equal(stub.db.student_fines[0].category, 'Library Fine');
    assert.equal(Number(stub.db.student_fines[0].amount), 40);
    assert.equal(Number(stub.db.student_fee_profiles[0].total_fines_due), 40);
  });

  it('Suite 3.2: Transport route, stops & rider assignment are visible in Student Transport endpoint', async () => {
    const routeRes = await axios.post(
      `${baseUrl}/transport/routes`,
      { route_name: 'Route A - Station Road', vehicle_number: 'AS-04-B-1234', driver_name: 'R. Gogoi', capacity: 36 },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(routeRes.status, 201);

    const stopRes = await axios.post(
      `${baseUrl}/transport/routes/${routeRes.data.id}/stops`,
      { stop_name: 'Station Chariali', pickup_time: '07:20', drop_time: '14:30', monthly_fee: 950 },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(stopRes.status, 201);

    const assignRes = await axios.post(
      `${baseUrl}/transport/assignments`,
      { student_id: 'stu-1', route_id: routeRes.data.id, stop_id: stopRes.data.id },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(assignRes.status, 201);
    assert.equal(Number(assignRes.data.monthly_fee), 950);

    const myTransportRes = await axios.get(`${baseUrl}/transport/my`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(myTransportRes.status, 200);
    assert.equal(myTransportRes.data.route.route_name, 'Route A - Station Road');
    assert.equal(myTransportRes.data.stop.stop_name, 'Station Chariali');
    assert.equal(Number(myTransportRes.data.stop.monthly_fee), 950);
  });

  it('Suite 3.3: Expense Ledger tracks operational spend and live net cash flow against verified fees', async () => {
    const postRes = await axios.post(
      `${baseUrl}/expenses`,
      {
        expense_date: '2026-10-12',
        category: 'Utilities & Electricity',
        title: 'APDCL Electricity Bill',
        vendor_name: 'APDCL',
        amount: 3200,
        payment_mode: 'Bank Transfer',
      },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(postRes.status, 201);

    const listRes = await axios.get(`${baseUrl}/expenses`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.summary.totalFeeCollections, 12000);
    assert.equal(listRes.data.summary.totalExpenses, 3200);
    assert.equal(listRes.data.summary.netCashFlow, 8800);
    assert.equal(listRes.data.summary.byCategory['Utilities & Electricity'], 3200);
  });

  it('Suite 4.1: Subscription quota & expiration block excess students/staff and allow GST invoicing', async () => {
    // 1 student currently active out of max_students = 2 -> creating 2nd student succeeds (201)
    const okStudent = await axios.post(
      `${baseUrl}/students`,
      { name: 'Riya Nath', classLevel: 'CLASS X', section: 'A', phone: '9864000099' },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(okStudent.status, 201);

    // Now 2/2 students -> 3rd student must fail with 403 SUBSCRIPTION_LIMIT_REACHED
    const blockedStudent = await axios.post(
      `${baseUrl}/students`,
      { name: 'Overflow Student', classLevel: 'CLASS X', section: 'A', phone: '9864000100' },
      { headers: { Authorization: `Bearer ${adminToken}` }, validateStatus: () => true }
    );
    assert.equal(blockedStudent.status, 403);
    assert.equal(blockedStudent.data.code, 'SUBSCRIPTION_LIMIT_REACHED');

    // SuperAdmin raises limit via PUT /saas-billing/schools/:id/subscription, then expires date to verify SUBSCRIPTION_EXPIRED
    await axios.put(
      `${baseUrl}/saas-billing/schools/school-1/subscription`,
      { max_students: 10, max_staff: 10, subscription_end: '2020-01-01' },
      { headers: { Authorization: `Bearer ${superAdminToken}` } }
    );

    const expiredStaff = await axios.post(
      `${baseUrl}/auth/add-staff-manual`,
      { name: 'New Teacher', email: 'new@school1.local', phone: '9864100099', role: 'Teacher' },
      { headers: { Authorization: `Bearer ${adminToken}` }, validateStatus: () => true }
    );
    assert.equal(expiredStaff.status, 403);

    // Restore valid expiry -> staff addition succeeds & GST invoice calculation works
    await axios.put(
      `${baseUrl}/saas-billing/schools/school-1/subscription`,
      { subscription_end: '2028-12-31' },
      { headers: { Authorization: `Bearer ${superAdminToken}` } }
    );

    const okStaff = await axios.post(
      `${baseUrl}/auth/add-staff-manual`,
      { name: 'New Teacher', email: 'new@school1.local', phone: '9864100099', role: 'Teacher' },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(okStaff.status, 200);

    const invRes = await axios.post(
      `${baseUrl}/saas-billing/invoices`,
      { school_id: 'school-1', billing_month: '2026-10', subtotal: 5000, gst_rate: 18 },
      { headers: { Authorization: `Bearer ${superAdminToken}` } }
    );
    assert.equal(invRes.status, 201);
    assert.equal(Number(invRes.data.gst_amount), 900);
    assert.equal(Number(invRes.data.total_amount), 5900);

    const paidRes = await axios.patch(
      `${baseUrl}/saas-billing/invoices/${invRes.data.id}/status`,
      { status: 'Paid' },
      { headers: { Authorization: `Bearer ${superAdminToken}` } }
    );
    assert.equal(paidRes.status, 200);
    assert.equal(paidRes.data.status, 'Paid');

    const myPlanRes = await axios.get(`${baseUrl}/saas-billing/my-plan`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(myPlanRes.status, 200);
    assert.equal(myPlanRes.data.usage.students, 2);
    assert.equal(myPlanRes.data.limits.maxStudents, 10);
    assert.equal(myPlanRes.data.invoices.length, 1);
  });

  it('Security Hardening: blocks cross-tenant IDOR, staff privilege escalation, and PostgREST filter injection', async () => {
    // 1. Staff PATCH /profile blocks mass assignment of role, school_id, total_cl
    const escalateRes = await axios.patch(
      `${baseUrl}/staff/profile`,
      { role: 'superadmin', school_id: 'school-2', total_cl: 999, phone: '9864100088' },
      { headers: { Authorization: `Bearer ${staffToken}` } }
    );
    assert.equal(escalateRes.status, 200);
    assert.equal(escalateRes.data.role, 'Teacher');
    assert.equal(escalateRes.data.school_id, 'school-1');
    assert.equal(escalateRes.data.total_cl, undefined);
    assert.equal(escalateRes.data.phone, '9864100088');

    const onlyRestrictedRes = await axios.patch(
      `${baseUrl}/staff/profile`,
      { role: 'Admin', school_id: 'school-2' },
      { headers: { Authorization: `Bearer ${staffToken}` }, validateStatus: () => true }
    );
    assert.equal(onlyRestrictedRes.status, 400);

    // 2. Staff POST /assignments ignores spoofed body.school_id and locks to staff's school
    const assignPost = await axios.post(
      `${baseUrl}/staff/assignments`,
      { class_level: 'CLASS X', subject: 'Physics', title: 'Optics', school_id: 'school-2' },
      { headers: { Authorization: `Bearer ${staffToken}` } }
    );
    assert.equal(assignPost.status, 201);
    assert.equal(assignPost.data.school_id, 'school-1');

    // 3. Cross-school student cannot mark school-1 assignment completed
    const otherStuToken = jwt.sign({ id: 'stu-other-school', school_id: 'school-2', role: 'student' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const crossComp = await axios.post(
      `${baseUrl}/student-portal/assignments/${assignPost.data.id}/complete`,
      { status: 'completed' },
      { headers: { Authorization: `Bearer ${otherStuToken}` }, validateStatus: () => true }
    );
    assert.equal(crossComp.status, 403);

    // 4. School 1 admin cannot issue a library book or assign transport to School 2 student
    const crossLibIssue = await axios.post(
      `${baseUrl}/library/issue`,
      { book_id: stub.db.library_books[0].id, student_id: 'stu-other-school', due_date: '2026-10-20' },
      { headers: { Authorization: `Bearer ${adminToken}` }, validateStatus: () => true }
    );
    assert.equal(crossLibIssue.status, 404);

    stub.db.transport_routes.push({ id: 'route-s2', school_id: 'school-2', route_name: 'Other School Bus' });
    const crossStop = await axios.post(
      `${baseUrl}/transport/routes/route-s2/stops`,
      { stop_name: 'Unauthorized Stop', monthly_fee: 500 },
      { headers: { Authorization: `Bearer ${adminToken}` }, validateStatus: () => true }
    );
    assert.equal(crossStop.status, 404);

    const crossAssign = await axios.post(
      `${baseUrl}/transport/assignments`,
      { student_id: 'stu-other-school', route_id: stub.db.transport_routes[0].id, stop_id: stub.db.transport_stops[0].id },
      { headers: { Authorization: `Bearer ${adminToken}` }, validateStatus: () => true }
    );
    assert.equal(crossAssign.status, 404);

    // 5. Filter sanitization neutralizes PostgREST .or() delimiter injection
    assert.equal(sanitizeFilterValue('foo),id.eq.1,(name.ilike.%bar'), 'foo  id.eq.1  name.ilike.%bar');
    assert.equal(sanitizeIdentifier('school-1,id.neq.0'), null);
    assert.equal(sanitizeIdentifier('school-1'), 'school-1');
  });
});
