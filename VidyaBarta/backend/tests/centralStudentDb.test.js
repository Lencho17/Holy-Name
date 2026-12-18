const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_for_central_student_db';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'anon_key_stub';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'service_role_stub';

const supabase = require('../config/supabase');
const {
  partitionStudentPayload,
  shapeUnifiedStudent,
  listCentralStudents,
  computeCentralStudentStats,
  getCentralStudentById,
  createCentralStudent,
  bulkCreateCentralStudents,
  updateCentralStudent,
  syncCentralStudentFeeSummary,
  issueCentralReadmissionCampaign,
} = require('../services/centralStudentService');

function buildCentralSupabaseStub(options = {}) {
  let seq = 100;
  const db = {
    admins: [
      { id: 'admin-s1', name: 'School 1 Admin', email: 'a1@school.local', role: 'admin', is_approved: true, school_id: 'school-1' },
      { id: 'admin-s2', name: 'School 2 Admin', email: 'a2@school.local', role: 'admin', is_approved: true, school_id: 'school-2' },
    ],
    students: [
      {
        id: 'stu-1',
        school_id: 'school-1',
        admission_id: 'ADM-001',
        student_name: 'Rohan Das',
        father_name: 'Bimal Das',
        guardian_name: 'Bimal Das',
        contact_number: '9864000001',
        email: 'rohan@school.local',
        gender: 'Male',
        pen_number: 'PEN-001',
        aadhar_number: '111122223333',
        grade: 'Class IV',
        section: 'A',
        roll_number: '01',
        enrollment_status: 'active',
        admission_fee_paid: false,
        readmission_verified: false,
        password: '$2b$10$hashed_secret_value_should_never_leak',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'stu-2',
        school_id: 'school-2',
        admission_id: 'ADM-999',
        student_name: 'Other School Student',
        gender: 'Female',
        grade: 'Class V',
        section: 'A',
        enrollment_status: 'active',
        admission_fee_paid: false,
        readmission_verified: false,
        password: '$2b$10$other_secret_hash',
        created_at: '2026-01-02T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
    ],
    student_academic_records: [
      {
        id: 'ar-1',
        school_id: 'school-1',
        student_id: 'stu-1',
        academic_session: '2026-2027',
        grade: 'Class IV',
        section: 'A',
        roll_number: '01',
        stream: null,
        enrollment_status: 'active',
        mil_subject: 'Assamese',
        elective_subject: 'Computer Science',
        selected_subjects: ['Maths', 'Science'],
        is_current: true,
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
    student_fee_profiles: [
      {
        id: 'fp-1',
        school_id: 'school-1',
        student_id: 'stu-1',
        admission_fee_paid: false,
        readmission_deadline: null,
        readmission_verified: false,
        fee_category: 'Regular',
        concession_percentage: 0,
        concession_note: '',
        total_paid: 0,
        total_pending: 0,
        total_fines_due: 0,
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
    udise_profiles: [{ id: 'ud-1', student_id: 'stu-1', profile_data: { category: 'General' } }],
    marks: [{ id: 'm-1', student_id: 'stu-1', subject: 'Maths', marks_obtained: 92, max_marks: 100 }],
    student_attendance: [
      { id: 'att-1', student_id: 'stu-1', date: '2026-10-01', status: 'present' },
      { id: 'att-2', student_id: 'stu-1', date: '2026-10-02', status: 'absent' },
    ],
    admit_cards: [{ id: 'ac-1', student_id: 'stu-1', exam_id: 'ex-1', status: 'released' }],
    certificates_issued: [],
    fee_records: [],
    fee_concessions: [],
    student_fines: [{ id: 'fn-1', school_id: 'school-1', student_id: 'stu-1', category: 'Late Fee', reason: 'Late Q1', amount: 250, status: 'Unpaid' }],
    transactions: [{ id: 'tx-1', school_id: 'school-1', student_id: 'stu-1', gross_amount: 4500, status: 'Success', fee_record_id: 'QUARTER-1', created_at: '2026-02-01T00:00:00Z' }],
  };

  const buildDirectoryRows = () =>
    db.students.map((s) => {
      const ar = db.student_academic_records.find((r) => r.student_id === s.id && r.is_current) || {};
      const fp = db.student_fee_profiles.find((r) => r.student_id === s.id) || {};
      return {
        ...s,
        grade: ar.grade ?? s.grade,
        section: ar.section ?? s.section,
        roll_number: ar.roll_number ?? s.roll_number,
        stream: ar.stream ?? null,
        enrollment_status: ar.enrollment_status ?? s.enrollment_status,
        mil_subject: ar.mil_subject ?? s.mil_subject,
        elective_subject: ar.elective_subject ?? s.elective_subject,
        selected_subjects: ar.selected_subjects ?? [],
        academic_session: ar.academic_session ?? '2026-2027',
        admission_fee_paid: fp.admission_fee_paid ?? s.admission_fee_paid ?? false,
        readmission_deadline: fp.readmission_deadline ?? s.readmission_deadline ?? null,
        readmission_verified: fp.readmission_verified ?? s.readmission_verified ?? false,
        fee_category: fp.fee_category ?? 'Regular',
        concession_percentage: fp.concession_percentage ?? 0,
        concession_note: fp.concession_note ?? '',
        total_paid: fp.total_paid ?? 0,
        total_pending: fp.total_pending ?? 0,
        total_fines_due: fp.total_fines_due ?? 0,
      };
    });

  const parseToken = (raw) => {
    let val = raw.trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    return val;
  };

  const matchesSimpleCond = (row, expr) => {
    const clean = expr.trim();
    if (clean.includes('.eq.')) {
      const idx = clean.indexOf('.eq.');
      const col = clean.slice(0, idx);
      const val = parseToken(clean.slice(idx + 4));
      return String(row[col] ?? '') === val;
    }
    if (clean.endsWith('.is.null')) {
      const col = clean.replace('.is.null', '');
      return row[col] === null || row[col] === undefined;
    }
    if (clean.includes('.ilike.')) {
      const idx = clean.indexOf('.ilike.');
      const col = clean.slice(0, idx);
      const rawPat = parseToken(clean.slice(idx + 7));
      const needle = rawPat.replace(/%/g, '').toLowerCase();
      return String(row[col] || '').toLowerCase().includes(needle);
    }
    if (clean.includes('.in.(')) {
      const match = clean.match(/^([^.]+)\.in\.\((.*)\)$/);
      if (match) {
        const col = match[1];
        const items = match[2].split(',').map((s) => parseToken(s).toLowerCase());
        return items.includes(String(row[col] || '').toLowerCase());
      }
    }
    return true;
  };

  const createQuery = (table) => {
    const state = {
      op: 'select',
      filters: [],
      orders: [],
      limitVal: null,
      rangeVal: null,
      payload: null,
      onConflict: null,
      wantSingle: false,
      wantMaybeSingle: false,
    };

    const getSourceRows = () => {
      if (table === 'centralized_student_directory') {
        if (options.simulateMissingView) {
          const err = new Error('relation "public.centralized_student_directory" does not exist');
          err.code = '42P01';
          return { missingError: err, rows: [] };
        }
        return { rows: buildDirectoryRows() };
      }
      if (options.simulateMissingPartTables && ['student_academic_records', 'student_fee_profiles'].includes(table)) {
        const err = new Error(`relation "public.${table}" does not exist`);
        err.code = '42P01';
        return { missingError: err, rows: [] };
      }
      return { rows: (db[table] || []).map((r) => ({ ...r })) };
    };

    const applyFilters = (rows) =>
      rows.filter((row) =>
        state.filters.every((f) => {
          if (f.type === 'eq') return String(row[f.col] ?? '') === String(f.val ?? '');
          if (f.type === 'ilike') {
            const needle = String(f.val).replace(/%/g, '').toLowerCase();
            return String(row[f.col] || '').toLowerCase() === needle || String(row[f.col] || '').toLowerCase().includes(needle);
          }
          if (f.type === 'in') return f.vals.map(String).includes(String(row[f.col] ?? ''));
          if (f.type === 'or') {
            const parts = f.expr.split(/,(?![^()]*\))/).map((p) => p.trim());
            return parts.some((p) => {
              if (p.startsWith('and(') && p.endsWith(')')) {
                const inner = p.slice(4, -1).split(/,(?![^()]*\))/);
                return inner.every((sub) => matchesSimpleCond(row, sub));
              }
              return matchesSimpleCond(row, p);
            });
          }
          return true;
        })
      );

    const api = {
      select(_cols) { return api; },
      eq(col, val) { state.filters.push({ type: 'eq', col, val }); return api; },
      ilike(col, val) { state.filters.push({ type: 'ilike', col, val }); return api; },
      in(col, vals) { state.filters.push({ type: 'in', col, vals }); return api; },
      or(expr) { state.filters.push({ type: 'or', expr }); return api; },
      order(col, { ascending = true } = {}) { state.orders.push({ col, ascending }); return api; },
      limit(n) { state.limitVal = n; return api; },
      range(from, to) { state.rangeVal = [from, to]; return api; },
      single() { state.wantSingle = true; return api.then(); },
      maybeSingle() { state.wantMaybeSingle = true; return api.then(); },
      insert(rows) { state.op = 'insert'; state.payload = Array.isArray(rows) ? rows : [rows]; return api; },
      update(patch) { state.op = 'update'; state.payload = patch; return api; },
      upsert(rows, opts = {}) {
        state.op = 'upsert';
        state.payload = Array.isArray(rows) ? rows : [rows];
        state.onConflict = opts.onConflict || 'id';
        return api;
      },
      delete() { state.op = 'delete'; return api; },
      then(resolve, reject) {
        const exec = async () => {
          const { missingError, rows } = getSourceRows();
          if (missingError) return { data: null, error: missingError, count: 0 };

          if (state.op === 'insert') {
            db[table] = db[table] || [];
            const inserted = state.payload.map((item) => {
              seq += 1;
              const rec = { id: item.id || `${table}-${seq}`, ...item };
              db[table].push(rec);
              return { ...rec };
            });
            return { data: state.wantSingle || state.wantMaybeSingle ? inserted[0] || null : inserted, error: null };
          }

          if (state.op === 'upsert') {
            db[table] = db[table] || [];
            const conflictKeys = String(state.onConflict || 'id').split(',').map((k) => k.trim());
            const upserted = state.payload.map((item) => {
              const idx = db[table].findIndex((existing) =>
                conflictKeys.every((k) => String(existing[k] ?? '') === String(item[k] ?? ''))
              );
              if (idx >= 0) {
                db[table][idx] = { ...db[table][idx], ...item };
                return { ...db[table][idx] };
              }
              seq += 1;
              const rec = { id: item.id || `${table}-${seq}`, ...item };
              db[table].push(rec);
              return { ...rec };
            });
            return { data: state.wantSingle || state.wantMaybeSingle ? upserted[0] || null : upserted, error: null };
          }

          if (state.op === 'update') {
            const matching = applyFilters(db[table] || []);
            const matchIds = new Set(matching.map((m) => m.id));
            const updated = [];
            db[table] = (db[table] || []).map((row) => {
              if (!matchIds.has(row.id)) return row;
              const next = { ...row, ...state.payload };
              updated.push({ ...next });
              return next;
            });
            return { data: state.wantSingle || state.wantMaybeSingle ? updated[0] || null : updated, error: null };
          }

          if (state.op === 'delete') {
            const matching = applyFilters(db[table] || []);
            const matchIds = new Set(matching.map((m) => m.id));
            db[table] = (db[table] || []).filter((row) => !matchIds.has(row.id));
            return { data: matching, error: null };
          }

          let out = applyFilters(rows);
          const totalCount = out.length;

          for (const ord of state.orders) {
            out.sort((a, b) => {
              const av = a[ord.col];
              const bv = b[ord.col];
              if (av === bv) return 0;
              const cmp = String(av ?? '').localeCompare(String(bv ?? ''));
              return ord.ascending ? cmp : -cmp;
            });
          }

          if (state.rangeVal) {
            const [from, to] = state.rangeVal;
            out = out.slice(from, to + 1);
          } else if (state.limitVal !== null) {
            out = out.slice(0, state.limitVal);
          }

          if (state.wantSingle) {
            if (out.length === 0) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
            return { data: out[0], error: null };
          }
          if (state.wantMaybeSingle) {
            return { data: out[0] || null, error: null };
          }

          return { data: out, count: totalCount, error: null };
        };

        return exec().then(resolve, reject);
      },
    };
    return api;
  };

  return {
    db,
    from: (table) => createQuery(table),
  };
}

async function runTests() {
  console.log('=== CENTRALIZED 3-PART STUDENT DATABASE SUITE ===\n');

  // 1. Unit test: payload partitioning & sanitization
  const part = partitionStudentPayload({
    name: 'Ananya Kalita',
    aadhaarNumber: '444455556666',
    penNumber: 'PEN-77',
    classLevel: 'XI Science',
    stream: 'Science',
    selectedSubjects: ['Physics', 'Chemistry'],
    feeCategory: 'Scholarship',
    concessionPercentage: 25,
    admissionFeePaid: true,
    password: 'hidden',
  }, { schoolId: 'school-1' });

  assert.strictEqual(part.common.student_name, 'Ananya Kalita');
  assert.strictEqual(part.common.aadhar_number, '444455556666');
  assert.strictEqual(part.academic.grade, 'XI Science');
  assert.strictEqual(part.academic.stream, 'Science');
  assert.deepStrictEqual(part.academic.selected_subjects, ['Physics', 'Chemistry']);
  assert.strictEqual(part.fees.fee_category, 'Scholarship');
  assert.strictEqual(part.fees.concession_percentage, 25);
  assert.strictEqual(part.fees.admission_fee_paid, true);
  assert.strictEqual(part.mirrorPatch.grade, 'XI Science');
  assert.strictEqual(part.mirrorPatch.admission_fee_paid, true);

  const shaped = shapeUnifiedStudent({
    commonRow: { id: 'stu-x', student_name: 'Test', password: 'secret_hash', reset_password_token: 'tok' },
    academicRow: { grade: 'Class V', section: 'A', stream: 'General' },
    feeRow: { fee_category: 'Regular', total_paid: 1200 },
  });
  assert.strictEqual(shaped.common.password, undefined, 'Password must never leak in shaped response');
  assert.strictEqual(shaped.merged.password, undefined, 'Password must never leak in merged response');
  assert.strictEqual(shaped.fees.total_paid, 1200);
  console.log('[PASS] Payload partitioning across 3 DB parts & password sanitization');

  // 2. Centralized service tests with live-compatible stub
  const stub = buildCentralSupabaseStub();

  const created = await createCentralStudent(stub, {
    student_name: 'Pragyan Baruah',
    admission_id: 'ADM-2026-01',
    grade: 'Class XI',
    section: 'A',
    stream: 'Science',
    fee_category: 'Concession',
    concession_percentage: 50,
  }, { schoolId: 'school-1' });

  assert.ok(created.studentId);
  assert.strictEqual(created.common.student_name, 'Pragyan Baruah');
  assert.strictEqual(created.academic.stream, 'Science');
  assert.strictEqual(created.fees.fee_category, 'Concession');
  assert.strictEqual(stub.db.student_academic_records.some((r) => r.student_id === created.studentId), true);
  assert.strictEqual(stub.db.student_fee_profiles.some((r) => r.student_id === created.studentId), true);
  console.log('[PASS] Centralized creation writes all 3 parts in sync');

  // Bulk creation creates matching rows across all 3 tables
  const bulkRes = await bulkCreateCentralStudents(stub, [
    { student_name: 'Bulk One', admission_id: 'BLK-1', grade: 'Class V', section: 'B' },
    { student_name: 'Bulk Two', admission_id: 'BLK-2', grade: 'Class V', section: 'C' },
  ], { schoolId: 'school-1' });
  assert.strictEqual(bulkRes.insertedCount, 2);
  assert.strictEqual(stub.db.student_academic_records.filter((r) => r.grade === 'Class V').length >= 2, true);
  console.log('[PASS] Bulk creation syncs Common, Academic, and Fee tables');

  // Stats computation handles multi-word class names ("Class IV", "Class V", "Class XI") without Roman truncation
  const stats = await computeCentralStudentStats(stub, 'school-1');
  assert.ok(stats.classes.IV, 'Class IV stats bucket should stay IV');
  assert.ok(stats.classes.XI, 'Class XI stats bucket should stay XI');
  assert.strictEqual(stats.classes.C, undefined, 'Must never create Class "C" from "Class ..."');
  console.log('[PASS] Centralized stats preserves Roman class labels accurately');

  // Fee ledger sync updates total_paid & total_fines_due in Part 3
  const syncedFee = await syncCentralStudentFeeSummary(stub, 'stu-1');
  assert.strictEqual(syncedFee.total_paid, 4500);
  assert.strictEqual(syncedFee.total_fines_due, 250);
  console.log('[PASS] Fee ledger sync updates verified paid & unpaid fines totals');

  // Single-place edit reflects across all parts & directory view
  const updated = await updateCentralStudent(stub, 'stu-1', {
    aadhar_number: '999988887777',
    section: 'C',
    stream: 'Commerce',
    fee_category: 'Staff Ward',
    admission_fee_paid: true,
  }, { schoolId: 'school-1' });
  assert.strictEqual(updated.common.aadhar_number, '999988887777');
  assert.strictEqual(updated.academic.section, 'C');
  assert.strictEqual(updated.academic.stream, 'Commerce');
  assert.strictEqual(updated.fees.fee_category, 'Staff Ward');
  assert.strictEqual(updated.fees.admission_fee_paid, true);

  const fetchedFull = await getCentralStudentById(stub, 'stu-1', { schoolId: 'school-1', includeRelations: true });
  assert.strictEqual(fetchedFull.common.aadhar_number, '999988887777');
  assert.strictEqual(fetchedFull.academic.section, 'C');
  assert.strictEqual(fetchedFull.academic.relations.attendanceSummary.percentage, 50);
  assert.strictEqual(fetchedFull.academic.relations.marks.length, 1);
  assert.strictEqual(fetchedFull.fees.ledger.fines.length, 1);
  assert.strictEqual(fetchedFull.fees.total_paid, 4500);
  console.log('[PASS] Unified dossier read returns linked academic relations & fee ledger');

  // Readmission campaign syncs students + Part 3 fee profiles
  const campCount = await issueCentralReadmissionCampaign(stub, 'school-1', { classes: ['Class IV'], deadline: '2026-12-31' });
  assert.ok(campCount >= 1);
  const stu1Fee = stub.db.student_fee_profiles.find((f) => f.student_id === 'stu-1');
  assert.strictEqual(stu1Fee.admission_fee_paid, false);
  assert.strictEqual(stu1Fee.readmission_deadline, '2026-12-31');
  console.log('[PASS] Readmission campaign updates students & student_fee_profiles');

  // Missing view fallback test
  const fallbackStub = buildCentralSupabaseStub({ simulateMissingView: true });
  const listFallback = await listCentralStudents(fallbackStub, { schoolId: 'school-1' });
  assert.strictEqual(listFallback.data.some((s) => s.id === 'stu-1'), true);
  assert.strictEqual(listFallback.data.some((s) => s.id === 'stu-2'), false, 'Cross-school student excluded');
  console.log('[PASS] Fallback query preserves school isolation when directory view absent');

  // 3. HTTP route integration tests against studentController via Express
  const origFrom = supabase.from;
  supabase.from = stub.from;

  try {
    const studentsRouter = require('../routes/students');
    const studentPortalRouter = require('../routes/studentPortal');
    const app = express();
    app.use(express.json());
    app.use('/api/students', studentsRouter);
    app.use('/api/student-portal', studentPortalRouter);

    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const school1Token = jwt.sign({ id: 'admin-s1', role: 'admin', school_id: 'school-1' }, process.env.JWT_SECRET);
      const school2Token = jwt.sign({ id: 'admin-s2', role: 'admin', school_id: 'school-2' }, process.env.JWT_SECRET);
      const studentToken = jwt.sign({ id: 'stu-1', role: 'student' }, process.env.JWT_SECRET);

      // Admin fetches unified 3-part dossier
      const unifiedRes = await axios.get(`${baseUrl}/api/students/stu-1/unified`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(unifiedRes.data.success, true);
      assert.strictEqual(unifiedRes.data.common.id, 'stu-1');
      assert.strictEqual(unifiedRes.data.academic.relations.admitCards.length, 1);
      assert.strictEqual(unifiedRes.data.fees.ledger.transactions.length, 1);

      // Targeted Part 2 update endpoint
      const acadRes = await axios.put(
        `${baseUrl}/api/students/stu-1/academic`,
        { roll_number: '09', elective_subject: 'Physics' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(acadRes.data.academic.roll_number, '09');
      assert.strictEqual(acadRes.data.merged.elective_subject, 'Physics');

      // Targeted Part 3 update endpoint
      const feeRes = await axios.put(
        `${baseUrl}/api/students/stu-1/fees-profile`,
        { fee_category: 'RTE', concession_percentage: 100 },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(feeRes.data.fees.fee_category, 'RTE');
      assert.strictEqual(feeRes.data.fees.concession_percentage, 100);

      // Student Portal verify-readmission syncs Common + Fee DB together
      const verifyRes = await axios.put(
        `${baseUrl}/api/student-portal/verify-readmission`,
        { contact_number: '9998887776', email: 'rohan.updated@school.local', address: 'Guwahati', guardian_name: 'Bimal Das', blood_group: 'O+' },
        { headers: { Authorization: `Bearer ${studentToken}` } }
      );
      assert.strictEqual(verifyRes.data.student.readmission_verified, true);
      assert.strictEqual(stub.db.student_fee_profiles.find((f) => f.student_id === 'stu-1').readmission_verified, true);
      assert.strictEqual(stub.db.students.find((s) => s.id === 'stu-1').contact_number, '9998887776');

      // Cross-school isolation checks (School 2 cannot read/edit/export/delete School 1 student)
      const crossGet = await axios.get(`${baseUrl}/api/students/stu-1/unified`, {
        headers: { Authorization: `Bearer ${school2Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(crossGet.status, 404);

      const crossPut = await axios.put(
        `${baseUrl}/api/students/stu-1`,
        { student_name: 'Tampered Name' },
        { headers: { Authorization: `Bearer ${school2Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(crossPut.status, 404);
      assert.strictEqual(stub.db.students.find((s) => s.id === 'stu-1').student_name, 'Rohan Das');

      const exportRes = await axios.get(`${baseUrl}/api/students/export`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.ok(exportRes.data.includes('Rohan Das'));
      assert.ok(!exportRes.data.includes('Other School Student'), 'Export must strictly scope to requesting school');

      const crossDelete = await axios.delete(`${baseUrl}/api/students/stu-1`, {
        headers: { Authorization: `Bearer ${school2Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(crossDelete.status, 404);

      console.log('[PASS] HTTP unified/academic/fees endpoints, portal sync & school isolation');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    supabase.from = origFrom;
  }

  console.log('\nALL CENTRALIZED STUDENT DB TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
