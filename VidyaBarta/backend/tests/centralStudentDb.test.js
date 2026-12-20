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
  listStudentsForClass,
  findCentralStudentByIdentifier,
  computeCentralStudentStats,
  getCentralStudentById,
  createCentralStudent,
  bulkCreateCentralStudents,
  updateCentralStudent,
  syncCentralStudentFeeSummary,
  issueCentralReadmissionCampaign,
  promoteAcademicSession,
} = require('../services/centralStudentService');
const { normalizeClassCode } = require('../utils/classMapping');

function buildCentralSupabaseStub(options = {}) {
  let seq = 100;
  const db = {
    admins: [
      { id: 'admin-s1', name: 'School 1 Admin', email: 'a1@school.local', role: 'admin', is_approved: true, school_id: 'school-1' },
      { id: 'admin-s2', name: 'School 2 Admin', email: 'a2@school.local', role: 'admin', is_approved: true, school_id: 'school-2' },
      { id: 'super-1', name: 'Platform Superadmin', email: 'super@school.local', role: 'superadmin', is_approved: true, school_id: null },
    ],
    schools: [
      { id: 'school-1', name: 'Holy Name HS School', udise_code: '18160406706', state: 'Assam' },
      { id: 'school-2', name: 'Other School', udise_code: '18160409999', state: 'Assam' },
      { id: 'school-3', name: 'Shillong Public School', udise_code: '17010100101', state: 'Meghalaya' },
    ],
    admissions: [
      {
        id: 'adm-t-1',
        school_id: 'school-1',
        reference_number: 'REF-TENT-01',
        student_name: 'Riya Kalita',
        grade_applied: 'Class VI',
        date_of_birth: '15/06/2014',
        gender: 'Female',
        father_name: 'Dipak Kalita',
        mother_name: 'Anita Kalita',
        contact_number: '9864998877',
        email: 'riya.tent@school.local',
        previous_school: 'Sunrise Academy',
        status: 'pending',
        created_at: '2026-04-01T00:00:00Z',
      },
      {
        id: 'adm-t-2',
        school_id: 'school-2',
        reference_number: 'REF-TENT-02',
        student_name: 'Other School Tentative',
        grade_applied: 'Class V',
        status: 'pending',
        created_at: '2026-04-01T00:00:00Z',
      },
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
        date_of_birth: '2015-03-10',
        pen_number: 'PEN-999',
        grade: 'Class V',
        section: 'A',
        enrollment_status: 'active',
        admission_fee_paid: false,
        readmission_verified: false,
        password: '$2b$10$other_secret_hash',
        created_at: '2026-01-02T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
      {
        id: 'stu-meg',
        school_id: 'school-3',
        admission_id: 'ADM-MEG-1',
        student_name: 'Banri Syiem',
        gender: 'Female',
        date_of_birth: '2014-08-20',
        pen_number: 'PEN-MEG-01',
        grade: 'Class VI',
        section: 'A',
        enrollment_status: 'dropbox',
        dropbox_reason: 'Family relocating out of Meghalaya',
        admission_fee_paid: false,
        readmission_verified: false,
        created_at: '2026-01-03T00:00:00Z',
        updated_at: '2026-01-03T00:00:00Z',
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
    student_audit_logs: [],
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
    rpc: async (_fnName, _params) => ({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function in test stub' },
    }),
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
  assert.strictEqual(normalizeClassCode('Class IV'), 'IV');
  assert.strictEqual(normalizeClassCode('11 Science'), 'XI-SCIENCE');
  assert.strictEqual(normalizeClassCode('XII Commerce'), 'XII-COM');
  assert.strictEqual(normalizeClassCode('PPE-NURSERY'), 'NURSERY');
  assert.strictEqual(normalizeClassCode('Class X (B)'), 'X');
  console.log('[PASS] Payload partitioning across 3 DB parts, password sanitization & normalizeClassCode');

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
  const origRpc = supabase.rpc;
  supabase.from = stub.from;
  supabase.rpc = stub.rpc;

  try {
    const studentsRouter = require('../routes/students');
    const studentPortalRouter = require('../routes/studentPortal');
    const attendanceRouter = require('../routes/attendance');
    const app = express();
    app.use(express.json());
    app.use('/api/students', studentsRouter);
    app.use('/api/student-portal', studentPortalRouter);
    app.use('/api/attendance', attendanceRouter);

    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const school1Token = jwt.sign({ id: 'admin-s1', role: 'admin', school_id: 'school-1' }, process.env.JWT_SECRET);
      const school2Token = jwt.sign({ id: 'admin-s2', role: 'admin', school_id: 'school-2' }, process.env.JWT_SECRET);
      const superToken = jwt.sign({ id: 'super-1', role: 'superadmin' }, process.env.JWT_SECRET);
      const studentToken = jwt.sign({ id: 'stu-1', role: 'student' }, process.env.JWT_SECRET);

      // UDISE General Profile student creation + Aadhaar availability checks
      const invalidAadhaar = await axios.get(`${baseUrl}/api/students/check-aadhaar?aadhaar=1234`, {
        headers: { Authorization: `Bearer ${school1Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(invalidAadhaar.status, 400);

      const takenAadhaar = await axios.get(`${baseUrl}/api/students/check-aadhaar?aadhaar=999988887777`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(takenAadhaar.data.available, false);
      assert.strictEqual(takenAadhaar.data.matches[0].student_name, 'Rohan Das');

      const availAadhaar = await axios.get(`${baseUrl}/api/students/check-aadhaar?aadhaar=777766665555`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(availAadhaar.data.available, true);

      const udiseCreateRes = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Neha Kalita',
          penNumber: '23343046652',
          classLevel: 'I',
          section: 'A',
          academicSession: '2026-2027',
          gender: 'Female',
          dob: '2020-05-14',
          parentStatus: 'Both Parents Alive',
          motherName: 'Mina Kalita',
          fatherName: 'Raju Kalita',
          stateCode: 'AS-0042',
          guardianName: 'Raju Kalita',
          aadharNumber: '777766665555',
          aadhaarName: 'NEHA KALITA',
          admissionDate: '2026-04-02',
          phone: '9864112233',
          alternateMobile: '9864112244',
          isCwsn: true,
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(udiseCreateRes.status, 201);
      assert.strictEqual(udiseCreateRes.data.parent_status, 'Both Parents Alive');
      assert.strictEqual(udiseCreateRes.data.state_code, 'AS-0042');
      assert.strictEqual(udiseCreateRes.data.aadhaar_name, 'NEHA KALITA');
      assert.strictEqual(udiseCreateRes.data.admission_date, '2026-04-02');
      assert.strictEqual(udiseCreateRes.data.alternate_mobile, '9864112244');
      assert.strictEqual(udiseCreateRes.data.is_cwsn, true);

      // Find Active Student by PEN & One-Time Name Update tests
      const nehaId = udiseCreateRes.data.id;
      const missingPenRes = await axios.get(`${baseUrl}/api/students/lookup-by-pen`, {
        headers: { Authorization: `Bearer ${school1Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(missingPenRes.status, 400);

      const crossPenRes = await axios.get(`${baseUrl}/api/students/lookup-by-pen?pen=PEN-999`, {
        headers: { Authorization: `Bearer ${school1Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(crossPenRes.status, 404);

      const penLookupRes = await axios.get(`${baseUrl}/api/students/lookup-by-pen?pen=23343046652`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(penLookupRes.status, 200);
      assert.strictEqual(penLookupRes.data.found, true);
      assert.strictEqual(penLookupRes.data.isActive, true);
      assert.strictEqual(penLookupRes.data.student.student_name, 'Neha Kalita');
      assert.strictEqual(penLookupRes.data.student.name_change_count_school, 0);
      assert.strictEqual(penLookupRes.data.student.name_change_count_admin, 0);
      assert.strictEqual(penLookupRes.data.school.udise_code, '18160406706');
      assert.strictEqual(penLookupRes.data.school.name, 'HOLY NAME HS SCHOOL');

      const firstNameUpdate = await axios.put(
        `${baseUrl}/api/students/${nehaId}/update-name`,
        { student_name: 'Neha Kalita Baruah' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(firstNameUpdate.status, 200);
      assert.strictEqual(firstNameUpdate.data.student.student_name, 'Neha Kalita Baruah');
      assert.strictEqual(firstNameUpdate.data.student.name_change_count_school, 1);
      assert.strictEqual(firstNameUpdate.data.student.name_change_count_admin, 0);

      const secondSchoolUpdate = await axios.put(
        `${baseUrl}/api/students/${nehaId}/update-name`,
        { student_name: 'Neha Second Edit' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(secondSchoolUpdate.status, 409);

      const superOverrideUpdate = await axios.put(
        `${baseUrl}/api/students/${nehaId}/update-name`,
        { student_name: 'Neha Admin Override' },
        { headers: { Authorization: `Bearer ${superToken}` } }
      );
      assert.strictEqual(superOverrideUpdate.status, 200);
      assert.strictEqual(superOverrideUpdate.data.student.student_name, 'Neha Admin Override');
      assert.strictEqual(superOverrideUpdate.data.student.name_change_count_school, 1);
      assert.strictEqual(superOverrideUpdate.data.student.name_change_count_admin, 1);
      assert.ok(
        stub.db.student_audit_logs.some((log) => log.student_id === nehaId && log.action === 'name_updated'),
        'Expected name_updated audit log entry'
      );

      // Inactive student cannot be renamed
      await updateCentralStudent(stub, nehaId, { enrollment_status: 'alumni' }, { schoolId: 'school-1' });
      const inactiveNameUpdate = await axios.put(
        `${baseUrl}/api/students/${nehaId}/update-name`,
        { student_name: 'Neha Inactive Edit' },
        { headers: { Authorization: `Bearer ${superToken}` }, validateStatus: () => true }
      );
      assert.strictEqual(inactiveNameUpdate.status, 400);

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

      // Audit logs endpoint returns recorded edits and blocks cross-school access
      const auditRes = await axios.get(`${baseUrl}/api/students/stu-1/audit-logs`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(auditRes.data.success, true);
      assert.ok(auditRes.data.logs.length >= 2, 'Should record audit entries from edits');

      const crossAudit = await axios.get(`${baseUrl}/api/students/stu-1/audit-logs`, {
        headers: { Authorization: `Bearer ${school2Token}` },
        validateStatus: () => true,
      });
      assert.strictEqual(crossAudit.status, 404);

      // Attendance route reads centralized directory & enforces cross-school write block
      const attGet = await axios.get(`${baseUrl}/api/attendance/students?date=2026-10-01&grade=${encodeURIComponent('Class IV')}`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(attGet.data.some((s) => s.id === 'stu-1' && s.attendance_status === 'present'), true);

      const attCrossPost = await axios.post(
        `${baseUrl}/api/attendance/students`,
        { date: '2026-10-03', attendance: [{ student_id: 'stu-2', status: 'present' }] },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(attCrossPost.status, 403);

      // Shared lookup helpers used across routes
      const classLookup = await listStudentsForClass(stub, { schoolId: 'school-1', classLevel: 'Class IV' });
      assert.strictEqual(classLookup.some((s) => s.id === 'stu-1'), true);
      const idLookup = await findCentralStudentByIdentifier(stub, { identifier: 'ADM-001', schoolId: 'school-1' });
      assert.strictEqual(idLookup.length, 1);

      // Promote academic session advances students & graduates XII to alumni
      await createCentralStudent(stub, {
        student_name: 'Senior Twelver',
        admission_id: 'ADM-XII-1',
        grade: 'XII-Science',
        section: 'A',
        academic_session: '2026-2027',
      }, { schoolId: 'school-1' });

      const promoRes = await axios.post(
        `${baseUrl}/api/students/promote-session`,
        { fromSession: '2026-2027', toSession: '2027-2028', resetReadmission: true, deadline: '2027-04-15' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(promoRes.data.success, true);
      assert.ok(promoRes.data.summary.promoted_count >= 1);
      assert.strictEqual(promoRes.data.summary.graduated_count, 1);
      assert.strictEqual(stub.db.students.find((s) => s.id === 'stu-1').grade, 'V');
      assert.strictEqual(stub.db.students.find((s) => s.admission_id === 'ADM-XII-1').enrollment_status, 'alumni');
      assert.strictEqual(typeof promoteAcademicSession, 'function');

      // Import Module tests: Active status block, Get PEN & DOB, Dropbox release, Within-State search/import
      const getPenRes = await axios.get(`${baseUrl}/api/students/import/get-pen-by-aadhaar?aadhaar=777766665555&yob=2020`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(getPenRes.data.found, true);
      assert.strictEqual(getPenRes.data.student.pen_number, '23343046652');
      assert.strictEqual(getPenRes.data.student.date_of_birth, '2020-05-14');

      // Searching an active student returns full dossier & strictly blocks import
      const activeSearchBlocked = await axios.get(`${baseUrl}/api/students/import/search?pen=PEN-999&dob=10/03/2015&mode=within_state`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(activeSearchBlocked.data.found, true);
      assert.strictEqual(activeSearchBlocked.data.isDropbox, false);
      assert.strictEqual(activeSearchBlocked.data.eligible, false);
      assert.strictEqual(activeSearchBlocked.data.eligibilityReasonCode, 'NOT_DROPBOX');
      assert.strictEqual(
        activeSearchBlocked.data.eligibilityMessage,
        'Import is not allowed because the student is currently in Active or Inactive status'
      );
      assert.strictEqual(activeSearchBlocked.data.sourceSchool.name, 'Other School');

      // Direct import attempt while active rejects with 400
      const activeImportRejected = await axios.post(
        `${baseUrl}/api/students/stu-2/import`,
        { importScope: 'within_state', grade: 'Class VI', section: 'A' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(activeImportRejected.status, 400);

      // Direct within-state import attempt for a Meghalaya dropbox student rejects with 400
      const diffStateImportRejected = await axios.post(
        `${baseUrl}/api/students/stu-meg/import`,
        { importScope: 'within_state', grade: 'Class VI', section: 'A' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(diffStateImportRejected.status, 400);

      // Send to Dropbox lookup & validation: only owning school can dropbox with complete required leaving info
      const crossSchoolDropboxLookup = await axios.get(`${baseUrl}/api/students/dropbox/lookup-by-pen?pen=PEN-999`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(crossSchoolDropboxLookup.data.found, true);
      assert.strictEqual(crossSchoolDropboxLookup.data.belongsToCurrentSchool, false);
      assert.strictEqual(crossSchoolDropboxLookup.data.canSendToDropbox, false);

      const ownSchoolDropboxLookup = await axios.get(`${baseUrl}/api/students/dropbox/lookup-by-pen?pen=PEN-999`, {
        headers: { Authorization: `Bearer ${school2Token}` },
      });
      assert.strictEqual(ownSchoolDropboxLookup.data.found, true);
      assert.strictEqual(ownSchoolDropboxLookup.data.belongsToCurrentSchool, true);
      assert.strictEqual(ownSchoolDropboxLookup.data.canSendToDropbox, true);

      const crossSchoolDropboxBlock = await axios.post(
        `${baseUrl}/api/students/stu-2/dropbox`,
        {
          leavingType: 'left_with_tc',
          academicYearLastStudied: '2026-27',
          classLastStudied: 'Class V',
          actualLeavingDate: '10/12/2026',
          tcIssueDate: '12/12/2026',
          daysAttended: 145,
          reason: 'Transfer / Relocation of Parents',
        },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(crossSchoolDropboxBlock.status, 403);

      const missingRequiredDropbox = await axios.post(
        `${baseUrl}/api/students/stu-2/dropbox`,
        { reason: 'Incomplete' },
        { headers: { Authorization: `Bearer ${school2Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(missingRequiredDropbox.status, 400);

      const missingTcDateDropbox = await axios.post(
        `${baseUrl}/api/students/stu-2/dropbox`,
        {
          leavingType: 'left_with_tc',
          academicYearLastStudied: '2026-27',
          classLastStudied: 'Class V',
          actualLeavingDate: '10/12/2026',
          reason: 'Transfer / Relocation of Parents',
        },
        { headers: { Authorization: `Bearer ${school2Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(missingTcDateDropbox.status, 400);

      const moveDropboxRes = await axios.post(
        `${baseUrl}/api/students/stu-2/dropbox`,
        {
          leavingType: 'left_with_tc',
          academicYearLastStudied: '2026-27',
          classLastStudied: 'Class V',
          actualLeavingDate: '10/12/2026',
          tcIssueDate: '12/12/2026',
          daysAttended: 145,
          reason: 'Transfer / Relocation of Parents',
        },
        { headers: { Authorization: `Bearer ${school2Token}` } }
      );
      assert.strictEqual(moveDropboxRes.data.success, true);
      assert.strictEqual(moveDropboxRes.data.student.enrollment_status, 'dropbox');
      assert.strictEqual(moveDropboxRes.data.student.dropbox_leaving_type, 'left_with_tc');
      assert.strictEqual(moveDropboxRes.data.student.dropbox_days_attended, 145);
      assert.strictEqual(moveDropboxRes.data.student.dropbox_tc_issue_date, '2026-12-12');
      assert.ok(
        stub.db.student_audit_logs.some((log) => log.student_id === 'stu-2' && log.action === 'sent_to_dropbox'),
        'Expected sent_to_dropbox audit entry'
      );

      const alreadyDropboxLookup = await axios.get(`${baseUrl}/api/students/dropbox/lookup-by-pen?pen=PEN-999`, {
        headers: { Authorization: `Bearer ${school2Token}` },
      });
      assert.strictEqual(alreadyDropboxLookup.data.alreadyInDropbox, true);
      assert.strictEqual(alreadyDropboxLookup.data.canSendToDropbox, false);

      // Within-State search checks DOB mismatch & blocks cross-state student
      const wrongDobSearch = await axios.get(`${baseUrl}/api/students/import/search?pen=PEN-999&dob=2015-01-01&mode=within_state`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(wrongDobSearch.data.found, true);
      assert.strictEqual(wrongDobSearch.data.dobMatched, false);
      assert.strictEqual(wrongDobSearch.data.eligible, false);

      const crossStateBlocked = await axios.get(`${baseUrl}/api/students/import/search?pen=PEN-MEG-01&mode=within_state`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(crossStateBlocked.data.found, true);
      assert.strictEqual(crossStateBlocked.data.isSameState, false);
      assert.strictEqual(crossStateBlocked.data.eligible, false);

      const withinSearchOk = await axios.get(`${baseUrl}/api/students/import/search?pen=PEN-999&dob=10/03/2015&mode=within_state`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(withinSearchOk.data.found, true);
      assert.strictEqual(withinSearchOk.data.dobMatched, true);
      assert.strictEqual(withinSearchOk.data.isSameState, true);
      assert.strictEqual(withinSearchOk.data.eligible, true);
      assert.strictEqual(withinSearchOk.data.sourceSchool.name, 'Other School');

      // Outside-State search with State selector (validates state mismatch, same-state block, and KV/JNV/NAVY central school pass)
      const outsideStateMismatch = await axios.get(
        `${baseUrl}/api/students/import/search?pen=PEN-MEG-01&state=Maharashtra&mode=outside_state`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(outsideStateMismatch.data.found, true);
      assert.strictEqual(outsideStateMismatch.data.eligible, false);
      assert.strictEqual(outsideStateMismatch.data.eligibilityReasonCode, 'STATE_MISMATCH');

      const outsideSameStateBlocked = await axios.get(
        `${baseUrl}/api/students/import/search?pen=PEN-999&dob=10/03/2015&state=Assam&mode=outside_state`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(outsideSameStateBlocked.data.found, true);
      assert.strictEqual(outsideSameStateBlocked.data.eligible, false);
      assert.strictEqual(outsideSameStateBlocked.data.eligibilityReasonCode, 'SAME_STATE');

      const outsideStateValidSearch = await axios.get(
        `${baseUrl}/api/students/import/search?pen=PEN-MEG-01&dob=20/08/2014&state=Meghalaya&mode=outside_state`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(outsideStateValidSearch.data.found, true);
      assert.strictEqual(outsideStateValidSearch.data.isDropbox, true);
      assert.strictEqual(outsideStateValidSearch.data.eligible, true);

      const kvCentralValidSearch = await axios.get(
        `${baseUrl}/api/students/import/search?pen=PEN-MEG-01&state=${encodeURIComponent('KV/JNV/NAVY')}&mode=outside_state`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(kvCentralValidSearch.data.eligible, true);

      const withinImportRes = await axios.post(
        `${baseUrl}/api/students/stu-2/import`,
        { importScope: 'within_state', grade: 'Class VI', section: 'B', academicSession: '2026-2027' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(withinImportRes.data.student.school_id, 'school-1');
      assert.strictEqual(withinImportRes.data.student.enrollment_status, 'active');
      assert.strictEqual(withinImportRes.data.student.import_scope, 'within_state');
      assert.strictEqual(withinImportRes.data.student.imported_from_school_name, 'Other School');
      assert.strictEqual(withinImportRes.data.student.grade, 'Class VI');

      // Outside-State transfer student registration
      const outsideImportRes = await axios.post(
        `${baseUrl}/api/students/import/outside-state`,
        {
          student_name: 'Aarav Kulkarni',
          previous_state: 'Maharashtra',
          previous_school_name: 'Pune Model High',
          previous_udise_code: '27250500112',
          pen_number: 'PEN-MH-888',
          grade: 'Class VII',
          section: 'A',
          gender: 'Male',
          date_of_birth: '2013-09-12',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(outsideImportRes.status, 201);
      assert.strictEqual(outsideImportRes.data.student.import_scope, 'outside_state');
      assert.strictEqual(outsideImportRes.data.student.imported_from_state, 'Maharashtra');

      // Dropbox student list & restore flow (move outside student temporarily to dropbox and restore)
      const outsideStuId = outsideImportRes.data.student.id;
      await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/dropbox`,
        {
          leavingType: 'left_dropout',
          academicYearLastStudied: '2026-27',
          classLastStudied: 'Class VII',
          actualLeavingDate: '2026-11-15',
          daysAttended: 92,
          reason: 'Migration with Family',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      const dropboxListRes = await axios.get(`${baseUrl}/api/students/dropbox-list?scope=school`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(dropboxListRes.data.students.some((s) => s.id === outsideStuId), true);
      assert.strictEqual(dropboxListRes.data.students.some((s) => s.id === 'stu-meg'), false);

      const globalDropboxRes = await axios.get(`${baseUrl}/api/students/dropbox-list?scope=global&search=PEN-MEG-01`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(globalDropboxRes.data.students.some((s) => s.id === 'stu-meg' && s.school_state === 'Meghalaya'), true);

      // Dropbox Student List - School: cascading schools picker, UDISE Code search, and Source School ID search
      const dropboxSchoolsRes = await axios.get(`${baseUrl}/api/students/dropbox-schools?state=Meghalaya`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(dropboxSchoolsRes.data.success, true);
      assert.strictEqual(dropboxSchoolsRes.data.schools.some((s) => s.id === 'school-3' && s.udise_code === '17010100101'), true);

      const udiseDropboxRes = await axios.get(`${baseUrl}/api/students/dropbox-list?udise_code=17010100101`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      const megRow = udiseDropboxRes.data.students.find((s) => s.id === 'stu-meg');
      assert.ok(megRow, 'Expected dropbox student for school UDISE 17010100101');
      assert.strictEqual(megRow.eligible_class, 'VII');
      assert.strictEqual(megRow.eligible_to_import, true);
      assert.strictEqual(megRow.import_scope_hint, 'outside_state');

      const sourceSchoolDropboxRes = await axios.get(`${baseUrl}/api/students/dropbox-list?source_school_id=school-3`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(sourceSchoolDropboxRes.data.students.some((s) => s.id === 'stu-meg'), true);

      await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/import`,
        { importScope: 'dropbox_restore', grade: 'Class VII', section: 'A' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );

      // Tentative List (Students for Admission)
      const tentRes = await axios.get(`${baseUrl}/api/students/tentative-list`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(tentRes.data.candidates.some((c) => c.id === 'adm-t-1'), true);
      assert.strictEqual(tentRes.data.candidates.some((c) => c.id === 'adm-t-2'), false);

      const admitTentRes = await axios.post(
        `${baseUrl}/api/students/tentative-list/adm-t-1/admit`,
        { grade: 'Class VI', section: 'A', penNumber: 'PEN-RIYA-01' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(admitTentRes.status, 201);
      assert.strictEqual(admitTentRes.data.student.import_scope, 'tentative_admission');
      assert.strictEqual(admitTentRes.data.student.date_of_birth, '2014-06-15');
      assert.ok(admitTentRes.data.tempPassword);
      assert.strictEqual(stub.db.admissions.find((a) => a.id === 'adm-t-1').status, 'accepted');

      const tentAfterRes = await axios.get(`${baseUrl}/api/students/tentative-list`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(tentAfterRes.data.candidates.some((c) => c.id === 'adm-t-1'), false);

      // View Summary endpoint
      const summaryRes = await axios.get(`${baseUrl}/api/students/import/summary`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(summaryRes.data.success, true);
      assert.strictEqual(summaryRes.data.countsByScope.within_state, 1);
      assert.strictEqual(summaryRes.data.countsByScope.dropbox_restore, 1);
      assert.strictEqual(summaryRes.data.countsByScope.tentative_admission, 1);
      assert.ok(summaryRes.data.totalImported >= 3);

      // Inactivate Student Module (With PEN) tests
      const crossSchoolInactivateLookup = await axios.get(
        `${baseUrl}/api/students/inactivate/lookup-by-pen?pen=PEN-001`,
        { headers: { Authorization: `Bearer ${school2Token}` } }
      );
      assert.strictEqual(crossSchoolInactivateLookup.data.found, true);
      assert.strictEqual(crossSchoolInactivateLookup.data.belongsToCurrentSchool, false);
      assert.strictEqual(crossSchoolInactivateLookup.data.canInactivate, false);

      const crossSchoolInactivatePost = await axios.post(
        `${baseUrl}/api/students/stu-1/inactivate`,
        { reason: 'Wrong Entry', remarks: 'Unauthorized attempt' },
        { headers: { Authorization: `Bearer ${school2Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(crossSchoolInactivatePost.status, 403);

      const ownInactivateLookup = await axios.get(
        `${baseUrl}/api/students/inactivate/lookup-by-pen?pen=PEN-MH-888`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(ownInactivateLookup.data.found, true);
      assert.strictEqual(ownInactivateLookup.data.belongsToCurrentSchool, true);
      assert.strictEqual(ownInactivateLookup.data.canInactivate, true);

      const missingDupPenPost = await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/inactivate`,
        { reason: 'Duplicate Entry' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(missingDupPenPost.status, 400);

      const selfDupPenPost = await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/inactivate`,
        { reason: 'Duplicate Entry', duplicatePen: 'PEN-MH-888' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(selfDupPenPost.status, 400);

      const invalidDupPenPost = await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/inactivate`,
        { reason: 'Duplicate Entry', duplicatePen: 'PEN-NONEXISTENT' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(invalidDupPenPost.status, 400);

      const validInactivateRes = await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/inactivate`,
        { reason: 'Duplicate Entry', duplicatePen: 'PEN-001', remarks: 'Verified duplicate of PEN-001' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(validInactivateRes.data.success, true);
      assert.strictEqual(validInactivateRes.data.student.enrollment_status, 'inactive');
      assert.strictEqual(validInactivateRes.data.student.inactive_reason, 'Duplicate Entry');
      assert.strictEqual(validInactivateRes.data.student.inactive_duplicate_pen, 'PEN-001');
      assert.ok(
        stub.db.student_audit_logs.some((log) => log.student_id === outsideStuId && log.action === 'inactivated'),
        'Expected inactivated audit log entry'
      );

      const repeatInactivateRes = await axios.post(
        `${baseUrl}/api/students/${outsideStuId}/inactivate`,
        { reason: 'Wrong Entry' },
        { headers: { Authorization: `Bearer ${school1Token}` }, validateStatus: () => true }
      );
      assert.strictEqual(repeatInactivateRes.status, 409);

      // Inactivated student is blocked in Import Search too
      const inactiveImportCheck = await axios.get(
        `${baseUrl}/api/students/import/search?pen=PEN-MH-888&mode=within_state`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(inactiveImportCheck.data.eligible, false);
      assert.strictEqual(inactiveImportCheck.data.eligibilityReasonCode, 'NOT_DROPBOX');

      // Inactivate Student Module (Without PEN): only returns active/enrolled students without PEN in that school/class/section
      const noPenCreateRes = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Kiran Borah',
          classLevel: 'IX',
          section: 'A',
          academicSession: '2026-2027',
          fatherName: 'Manoj Borah',
          motherName: 'Rekha Borah',
          penNumber: '',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      const noPenId = noPenCreateRes.data.id;

      const withoutPenRes = await axios.get(
        `${baseUrl}/api/students/inactivate/without-pen?grade=IX&section=A`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(withoutPenRes.data.success, true);
      assert.strictEqual(withoutPenRes.data.students.some((s) => s.id === noPenId && s.udise_code === '18160406706'), true);
      // Student with PEN (e.g. stu-1, PEN-001) or different school must never appear in Without PEN
      assert.strictEqual(withoutPenRes.data.students.some((s) => s.id === 'stu-1' || s.id === 'stu-2'), false);

      const inactivateNoPenRes = await axios.post(
        `${baseUrl}/api/students/${noPenId}/inactivate`,
        { reason: 'Wrong Entry', remarks: 'Entered twice without PEN' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(inactivateNoPenRes.data.student.enrollment_status, 'inactive');
      assert.strictEqual(inactivateNoPenRes.data.student.inactive_reason, 'Wrong Entry');

      const withoutPenAfter = await axios.get(
        `${baseUrl}/api/students/inactivate/without-pen?grade=IX&section=A`,
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      assert.strictEqual(withoutPenAfter.data.students.some((s) => s.id === noPenId), false);

      // Duplicate Students Records Module:
      // 1) Baseline scan before adding duplicates -> 0 groups
      const emptyDupScan = await axios.get(`${baseUrl}/api/students/duplicates`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(emptyDupScan.data.success, true);
      assert.strictEqual(emptyDupScan.data.totalGroups, 0);

      // 2) Duplicate AADHAAR matching an existing student (stu-1: aadhar 999988887777, PEN-001)
      const dupAadhaarCreate = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Rohan Kumar Das',
          classLevel: 'IV',
          section: 'B',
          aadharNumber: '9999 8888 7777',
          penNumber: '',
          fatherName: 'Bimal Das',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      const dupAadhaarId = dupAadhaarCreate.data.id;

      // 3) Duplicate Identity (Name + Father + DOB) without PEN or AADHAAR, plus non-duplicate Twin check
      const idDup1 = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Ananya Sen',
          classLevel: 'VII',
          section: 'A',
          dob: '2014-05-12',
          fatherName: 'Pradip Sen',
          motherName: 'Mina Sen',
          penNumber: '',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      const idDup2 = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Ananya Sen',
          classLevel: 'VII',
          section: 'B',
          dob: '2014-05-12',
          fatherName: 'Pradip Sen',
          motherName: 'Mina Sen',
          penNumber: '',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );
      // Twin (same father/mother/DOB, DIFFERENT student_name) must NOT be flagged as duplicate
      const twinRes = await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Rhea Sen',
          classLevel: 'VII',
          section: 'A',
          dob: '2014-05-12',
          fatherName: 'Pradip Sen',
          motherName: 'Mina Sen',
          penNumber: '',
        },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );

      // 4) Cross-school active PEN conflict (School 2 also holds active PEN-001)
      await axios.post(
        `${baseUrl}/api/students`,
        {
          name: 'Rohan Das Remote',
          classLevel: 'IV',
          section: 'A',
          penNumber: 'PEN-001',
          fatherName: 'Bimal Das',
        },
        { headers: { Authorization: `Bearer ${school2Token}` } }
      );

      const fullDupScan = await axios.get(`${baseUrl}/api/students/duplicates`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(fullDupScan.data.totalGroups, 2);
      assert.strictEqual(fullDupScan.data.countsByType.aadhaar, 1);
      assert.strictEqual(fullDupScan.data.countsByType.pen, 1);
      assert.strictEqual(fullDupScan.data.countsByType.identity, 1);
      assert.strictEqual(fullDupScan.data.records.some((r) => r.id === twinRes.data.id), false);

      const rohanGroup = fullDupScan.data.groups.find((g) => g.records.some((r) => r.id === 'stu-1'));
      assert.ok(rohanGroup, 'Expected duplicate group for stu-1');
      assert.ok(rohanGroup.matchTypes.includes('aadhaar'));
      assert.ok(rohanGroup.matchTypes.includes('cross_school_pen'));
      assert.strictEqual(rohanGroup.crossSchoolConflicts[0].udise_code, '18160409999');

      // Filter by identity & search
      const idFilterScan = await axios.get(`${baseUrl}/api/students/duplicates?matchType=identity&search=Ananya`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(idFilterScan.data.totalGroups, 1);
      assert.strictEqual(idFilterScan.data.totalDuplicateRecords, 2);

      // Resolve Aadhaar duplicate via Inactivate (Duplicate Entry referencing sibling PEN-001)
      await axios.post(
        `${baseUrl}/api/students/${dupAadhaarId}/inactivate`,
        { reason: 'Duplicate Entry', duplicatePen: 'PEN-001', remarks: 'Removed duplicate AADHAAR entry' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );

      // Resolve Ananya Sen duplicate via Wrong Entry
      await axios.post(
        `${baseUrl}/api/students/${idDup2.data.id}/inactivate`,
        { reason: 'Wrong Entry', remarks: 'Duplicate entry without PEN' },
        { headers: { Authorization: `Bearer ${school1Token}` } }
      );

      const afterResolveScan = await axios.get(`${baseUrl}/api/students/duplicates`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      // Identity duplicate group for Ananya Sen is resolved; Rohan group still shows cross-school active PEN conflict
      assert.strictEqual(afterResolveScan.data.groups.some((g) => g.records.some((r) => r.id === idDup1.data.id)), false);
      assert.strictEqual(afterResolveScan.data.totalGroups, 1);

      const includeInactiveScan = await axios.get(`${baseUrl}/api/students/duplicates?includeInactive=true`, {
        headers: { Authorization: `Bearer ${school1Token}` },
      });
      assert.strictEqual(includeInactiveScan.data.totalGroups, 2);

      console.log('[PASS] HTTP unified/academic/fees/audit/attendance/promotion endpoints, Import Module workflows & school isolation');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    supabase.from = origFrom;
    supabase.rpc = origRpc;
  }

  console.log('\nALL CENTRALIZED STUDENT DB TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
