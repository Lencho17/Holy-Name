const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_admit_card_engine_suite_0123';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');
const {
  determineStudentFeeEligibility,
  validateExamRoutine,
  generateSecureQRToken,
  getVerificationUrl,
} = require('../services/admitCardService');
const admitCardsRoutes = require('../routes/admitCards');

function createAdmitCardSupabaseStub() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const db = {
    admins: [
      {
        id: 'admin-school-1',
        name: 'School Admin',
        email: 'admin@school1.local',
        role: 'admin',
        is_approved: true,
        school_id: 'school-1',
      },
    ],
    schools: [{ id: 'school-1', name: 'Holy Name HS School' }],
    exams: [
      {
        id: 'exam-1',
        name: 'Half-Yearly Examination 2026',
        academic_year: '2026-27',
        class_level: 'CLASS X',
        type: 'Half-Yearly',
        start_date: '2026-09-10',
        end_date: '2026-09-20',
        status: 'scheduled',
        workflow_status: 'finalized',
        school_id: 'school-1',
      },
    ],
    exam_timetable: [
      {
        id: 'tt-1',
        exam_id: 'exam-1',
        school_id: 'school-1',
        class_level: 'CLASS X',
        subject: 'Mathematics',
        sub_subject: null,
        exam_date: '2026-09-10',
        start_time: '09:00',
        end_time: '12:00',
        room_number: '101',
        total_marks: 100,
        passing_marks: 35,
        is_finalized: true,
      },
      {
        id: 'tt-draft',
        exam_id: 'exam-draft',
        school_id: 'school-1',
        class_level: 'CLASS IX',
        subject: 'Science',
        is_finalized: false,
      },
    ],
    students: [
      {
        id: 'stu-eligible',
        school_id: 'school-1',
        student_name: 'Aarav Sarma',
        admission_id: 'ADM-101',
        roll_number: '101',
        grade: 'CLASS X',
        section: 'A',
        guardian_name: 'B. Sarma',
        contact_number: '9864000001',
        enrollment_status: 'active',
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'stu-dues',
        school_id: 'school-1',
        student_name: 'Priya Das',
        admission_id: 'ADM-102',
        roll_number: '102',
        grade: 'CLASS X',
        section: 'A',
        guardian_name: 'R. Das',
        contact_number: '9864000002',
        enrollment_status: 'active',
        created_at: '2026-01-02T00:00:00Z',
      },
      {
        id: 'stu-ext',
        school_id: 'school-1',
        student_name: 'Neha Bora',
        admission_id: 'ADM-103',
        roll_number: '103',
        grade: 'CLASS X',
        section: 'B',
        guardian_name: 'K. Bora',
        contact_number: '9864000003',
        enrollment_status: 'active',
        created_at: '2026-01-03T00:00:00Z',
      },
    ],
    student_academic_records: [],
    student_fee_profiles: [],
    udise_profiles: [],
    fee_records: [
      { id: 'fr-1', student_id: 'stu-eligible', amount_due: 2000, amount_paid: 2000, status: 'paid' },
      { id: 'fr-2', student_id: 'stu-dues', amount_due: 2000, amount_paid: 500, status: 'partial' },
      { id: 'fr-3', student_id: 'stu-ext', amount_due: 2000, amount_paid: 500, status: 'partial' },
    ],
    fee_concessions: [
      { id: 'fc-1', student_id: 'stu-dues', type: 'concession', discount_amount: 500, status: 'approved' },
      { id: 'fc-2', student_id: 'stu-ext', type: 'extension', extension_date: tomorrow, status: 'approved' },
    ],
    fee_structures: [],
    transactions: [],
    admit_cards: [
      {
        id: 'card-released-1',
        exam_id: 'exam-1',
        student_id: 'stu-eligible',
        school_id: 'school-1',
        status: 'released',
        qr_token: 'valid-released-token-abc123',
        qr_token_revoked_at: null,
        released_at: '2026-09-01T10:00:00Z',
      },
      {
        id: 'card-withheld-1',
        exam_id: 'exam-1',
        student_id: 'stu-dues',
        school_id: 'school-1',
        status: 'withheld',
        qr_token: 'revoked-token-xyz789',
        qr_token_revoked_at: '2026-09-02T10:00:00Z',
      },
    ],
    admin_activity: [],
  };

  const makeQuery = (table) => {
    const filters = [];
    let pendingAction = 'select';
    let pendingUpdate = null;
    let orderCol = null;
    let orderAsc = true;
    let sliceRange = null;
    let rowLimit = null;

    const getTable = () => {
      if (table === 'centralized_student_directory') return db.students;
      if (!db[table]) db[table] = [];
      return db[table];
    };

    const parseOrToken = (clause) => {
      if (clause.includes('.in.(')) {
        const idx = clause.indexOf('.in.(');
        const col = clause.slice(0, idx).trim();
        const inner = clause.slice(idx + 5, -1);
        const values = inner
          .split(',')
          .map((v) => v.trim().replace(/^"|"$/g, '').toLowerCase());
        return (r) => values.includes(String(r[col] ?? '').toLowerCase());
      }
      if (clause.includes('.is.null')) {
        const col = clause.replace('.is.null', '').trim();
        return (r) => r[col] === null || r[col] === undefined;
      }
      if (clause.includes('.ilike.')) {
        const [col, val] = clause.split('.ilike.');
        const clean = val.trim().replace(/^"|"$/g, '').replace(/%/g, '').toLowerCase();
        return (r) => String(r[col.trim()] ?? '').toLowerCase().includes(clean);
      }
      if (clause.includes('.eq.')) {
        const [col, val] = clause.split('.eq.');
        const clean = val.trim().replace(/^"|"$/g, '').toLowerCase();
        return (r) => String(r[col.trim()] ?? '').toLowerCase() === clean;
      }
      return () => true;
    };

    const execute = async () => {
      let rows = getTable().filter((r) => filters.every((fn) => fn(r)));
      if (pendingAction === 'update') {
        rows = rows.map((row) => Object.assign(row, pendingUpdate));
        return { data: rows, error: null };
      }
      if (orderCol) {
        rows = [...rows].sort((a, b) => {
          const av = String(a[orderCol] ?? '');
          const bv = String(b[orderCol] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (sliceRange) {
        rows = rows.slice(sliceRange[0], sliceRange[1] + 1);
      } else if (rowLimit != null) {
        rows = rows.slice(0, rowLimit);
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
      in: (col, vals) => {
        const set = new Set((vals || []).map((v) => String(v)));
        filters.push((r) => set.has(String(r[col] ?? '')));
        return builder;
      },
      is: (col, val) => {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      not: () => builder,
      ilike: (col, pattern) => {
        const needle = String(pattern || '').replace(/%/g, '').toLowerCase();
        filters.push((r) => String(r[col] ?? '').toLowerCase().includes(needle));
        return builder;
      },
      or: (expr) => {
        // Lightweight OR evaluator sufficient for school_id + grade class matching
        const topClauses = [];
        let depth = 0;
        let current = '';
        for (const ch of String(expr)) {
          if (ch === '(') depth += 1;
          else if (ch === ')') depth -= 1;
          if (ch === ',' && depth === 0) {
            topClauses.push(current.trim());
            current = '';
          } else {
            current += ch;
          }
        }
        if (current.trim()) topClauses.push(current.trim());
        const predicates = topClauses.map((c) => {
          if (c.startsWith('and(') && c.endsWith(')')) {
            const inner = c.slice(4, -1);
            const parts = inner.split(/\),(?=[a-z_]+\.)/).map((p) => (p.includes('(') && !p.endsWith(')') ? `${p})` : p));
            const subFns = parts.map(parseOrToken);
            return (r) => subFns.every((fn) => fn(r));
          }
          return parseOrToken(c);
        });
        filters.push((r) => predicates.some((fn) => fn(r)));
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
      range: (from, to) => {
        sliceRange = [from, to];
        return builder;
      },
      insert: (payload) => {
        const items = Array.isArray(payload) ? payload : [payload];
        const rows = getTable();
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
      maybeSingle: async () => {
        const { data } = await execute();
        return { data: data[0] || null, error: null };
      },
      single: async () => {
        const { data } = await execute();
        if (!data[0]) {
          return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
        }
        return { data: data[0], error: null };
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

async function runTests() {
  console.log('====================================================');
  console.log('🚀 RUNNING ADMIT CARD ENGINE TEST SUITE');
  console.log('====================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  async function test(name, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`❌ [FAIL] ${name}:`, err.stack || err.message);
      throw err;
    }
  }

  const origFrom = supabase.from;
  const stub = createAdmitCardSupabaseStub();
  supabase.from = stub.from;

  const app = express();
  app.use(express.json());
  app.use('/api/admit-cards', admitCardsRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const adminToken = jwt.sign(
    { id: 'admin-school-1', role: 'admin', school_id: 'school-1' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const headers = { Authorization: `Bearer ${adminToken}` };

  try {
    await test('QR Token Generation produces unique 48-char hex tokens and formats verification URL', () => {
      const token1 = generateSecureQRToken();
      const token2 = generateSecureQRToken();
      assert.strictEqual(token1.length, 48);
      assert.notStrictEqual(token1, token2);
      const verifyUrl = getVerificationUrl(token1);
      assert.ok(verifyUrl.includes(`/verify/admit-card/${token1}`));
    });

    await test('Fee eligibility calculates net outstanding with concessions and extensions', async () => {
      const eligible = await determineStudentFeeEligibility({ id: 'stu-eligible', grade: 'CLASS X' }, 'school-1');
      assert.strictEqual(eligible.feeEligibility, 'eligible');
      assert.strictEqual(eligible.netOutstanding, 0);

      const dues = await determineStudentFeeEligibility({ id: 'stu-dues', grade: 'CLASS X' }, 'school-1');
      assert.strictEqual(dues.feeEligibility, 'dues_pending');
      assert.strictEqual(dues.approvedDiscount, 500);
      assert.strictEqual(dues.netOutstanding, 1000);

      const ext = await determineStudentFeeEligibility({ id: 'stu-ext', grade: 'CLASS X' }, 'school-1');
      assert.strictEqual(ext.feeEligibility, 'extension_approved');
      assert.strictEqual(ext.hasValidExtension, true);
    });

    await test('validateExamRoutine allows finalized routines and blocks unfinalized drafts', async () => {
      const finalized = await validateExamRoutine('exam-1', 'school-1', 'CLASS X');
      assert.strictEqual(finalized.canRelease, true);
      assert.strictEqual(finalized.isFinalized, true);

      const draft = await validateExamRoutine('exam-draft', 'school-1', 'CLASS IX');
      assert.strictEqual(draft.canRelease, false);
      assert.strictEqual(draft.isFinalized, false);
    });

    await test('GET /api/admit-cards/exams returns annotated finalized counts', async () => {
      const res = await axios.get(`${baseUrl}/admit-cards/exams`, { headers });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.length, 1);
      assert.strictEqual(res.data.data[0].routineFinalized, true);
      assert.strictEqual(res.data.data[0].routineCount, 1);
    });

    await test('GET /api/admit-cards/exams/:examId/classes returns class and section breakdown', async () => {
      const res = await axios.get(`${baseUrl}/admit-cards/exams/exam-1/classes`, { headers });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.deepStrictEqual(res.data.data, [{ classLevel: 'CLASS X', sections: ['A', 'B'] }]);
    });

    await test('GET /api/admit-cards/exams/:examId/students compiles roster, metrics, and live dues', async () => {
      const res = await axios.get(`${baseUrl}/admit-cards/exams/exam-1/students?class_level=${encodeURIComponent('CLASS X')}`, {
        headers,
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const { metrics, students, routineStatus } = res.data.data;
      assert.strictEqual(routineStatus.canRelease, true);
      assert.strictEqual(metrics.totalStudents, 3);
      assert.strictEqual(metrics.eligible, 1);
      assert.strictEqual(metrics.released, 1);
      assert.strictEqual(metrics.withheld, 1);
      assert.strictEqual(students.length, 3);
    });

    await test('GET /api/admit-cards/verify/:token validates released tokens and rejects revoked/invalid tokens', async () => {
      const validRes = await axios.get(`${baseUrl}/admit-cards/verify/valid-released-token-abc123`);
      assert.strictEqual(validRes.status, 200);
      assert.strictEqual(validRes.data.valid, true);
      assert.strictEqual(validRes.data.data.studentName, 'Aarav Sarma');

      const revokedRes = await axios.get(`${baseUrl}/admit-cards/verify/revoked-token-xyz789`, {
        validateStatus: () => true,
      });
      assert.strictEqual(revokedRes.status, 400);
      assert.strictEqual(revokedRes.data.valid, false);

      const missingRes = await axios.get(`${baseUrl}/admit-cards/verify/nonexistent-token-000`, {
        validateStatus: () => true,
      });
      assert.strictEqual(missingRes.status, 404);
      assert.strictEqual(missingRes.data.valid, false);
    });

    console.log('\n====================================================');
    console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
    console.log('====================================================');
  } finally {
    supabase.from = origFrom;
    server.close();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
