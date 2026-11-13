require('dotenv').config({ path: __dirname + '/../.env' });
const supabase = require('../config/supabase');
const { getEquivalentClasses } = require('../utils/classMapping');
const { getStudents, getStudentStats } = require('../controllers/studentController');

async function mockRequest(handler, req) {
  return new Promise((resolve) => {
    const res = {
      json: (data) => resolve({ status: 200, data }),
      status: (code) => ({
        json: (data) => resolve({ status: code, data })
      })
    };
    handler(req, res);
  });
}

async function runVerification() {
  console.log('=== STARTING STUDENTS & TEACHERS DATABASE FETCH VERIFICATION ===\n');
  let passed = 0;
  let failed = 0;

  function assert(desc, condition, details = '') {
    if (condition) {
      console.log(`[PASS] ${desc}`);
      passed++;
    } else {
      console.error(`[FAIL] ${desc} - ${details}`);
      failed++;
    }
  }

  const schoolId = 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a';

  // 1. All Students Query
  console.log('--- 1. Testing Student Controller Queries ---');
  const allRes = await mockRequest(getStudents, {
    query: {},
    user: { school_id: schoolId }
  });
  assert('Fetch all active students', allRes.status === 200 && allRes.data.data.length === 102, `Got ${allRes.data?.data?.length}`);

  // 2. Class Level Variations
  const classVariations = [
    { inputClass: 'Class 4', inputSec: 'A', expected: 4 },
    { inputClass: 'IV', inputSec: 'a', expected: 4 }, // lowercase section
    { inputClass: '4', inputSec: 'A', expected: 4 },
    { inputClass: 'Class IV', inputSec: 'A', expected: 4 },
    { inputClass: 'Class 4 A', inputSec: null, expected: 4 }, // embedded section
    { inputClass: 'IV A', inputSec: null, expected: 4 },
    { inputClass: 'Class 4', inputSec: null, expected: 11 }, // all Class 4 sections
    { inputClass: 'IV', inputSec: null, expected: 11 },
    { inputClass: 'Class 10', inputSec: 'B', expected: 2 },
    { inputClass: 'X', inputSec: 'b', expected: 2 },
    { inputClass: 'Class 10', inputSec: null, expected: 10 },
    { inputClass: 'X', inputSec: null, expected: 10 }
  ];

  for (const v of classVariations) {
    const res = await mockRequest(getStudents, {
      query: { class_level: v.inputClass, section: v.inputSec },
      user: { school_id: schoolId }
    });
    assert(
      `Query (${v.inputClass}, ${v.inputSec || 'null'}): matches ${v.expected} students`,
      res.status === 200 && res.data.pagination.total === v.expected,
      `Got total = ${res.data?.pagination?.total}`
    );
  }

  // 3. Search Queries
  console.log('\n--- 2. Testing Student Search Queries ---');
  const searchIra = await mockRequest(getStudents, {
    query: { search: 'Ira' },
    user: { school_id: schoolId }
  });
  assert('Search student by name "Ira"', searchIra.status === 200 && searchIra.data.pagination.total === 7, `Got ${searchIra.data?.pagination?.total}`);

  // 4. Student Stats
  console.log('\n--- 3. Testing Student Directory Stats ---');
  const statsRes = await mockRequest(getStudentStats, {
    user: { school_id: schoolId }
  });
  assert('Get student stats successfully', statsRes.status === 200 && statsRes.data.success, 'Stats call failed');
  assert('Total students in stats equals 102', statsRes.data.stats.total === 102, `Got ${statsRes.data.stats.total}`);
  assert('Gender breakdown valid (boys > 0 and girls > 0)', statsRes.data.stats.boys > 0 && statsRes.data.stats.girls > 0, `Boys: ${statsRes.data.stats.boys}, Girls: ${statsRes.data.stats.girls}`);
  assert('Class IV breakdown exists and has total 11', statsRes.data.stats.classes['IV']?.total === 11, `Got ${statsRes.data.stats.classes['IV']?.total}`);

  // 5. Teachers & Staff Queries
  console.log('\n--- 4. Testing Teachers & Staff Queries ---');
  const { data: teachersList, error: tListErr } = await supabase
    .from('staff')
    .select('id, name, email, phone, role, job_profile, gender, total_cl, used_cl, is_approved, created_at, photo_url')
    .order('name', { ascending: true });
  assert('staff/admin/teachers-list query works without error', !tListErr, tListErr?.message);
  assert('staff/admin/teachers-list returns 41 staff members', teachersList?.length === 41, `Got ${teachersList?.length}`);

  const { data: allStaff, error: allStaffErr } = await supabase
    .from('staff')
    .select('id, name, email, role');
  assert('staff/admin/all-staff query works without error', !allStaffErr, allStaffErr?.message);
  assert('staff/admin/all-staff returns 41 staff members', allStaff?.length === 41, `Got ${allStaff?.length}`);

  // 6. Attendance queries (staff & student)
  console.log('\n--- 5. Testing Attendance Queries ---');
  const { data: staffAttList, error: sAttErr } = await supabase
    .from('staff')
    .select('id, name, role, job_profile');
  assert('Staff attendance select (id, name, role, job_profile) works without department column crash', !sAttErr && staffAttList.length === 41, sAttErr?.message);

  const equiv4 = getEquivalentClasses('Class 4');
  const { data: stuAttList, error: stuAttErr } = await supabase
    .from('students')
    .select('id, student_name, admission_id, grade, section')
    .in('grade', equiv4);
  assert('Student attendance query with equivalent classes returns all 11 Class IV students', !stuAttErr && stuAttList.length === 11, `Got ${stuAttList?.length}`);

  // 7. Student Portal Timetable query
  console.log('\n--- 6. Testing Student Portal Queries ---');
  const equivX = getEquivalentClasses('Class 10');
  const { data: ttX, error: ttErr } = await supabase
    .from('class_timetable')
    .select('id, class_level, section, subject')
    .in('class_level', equivX)
    .in('section', ['A', 'a']);
  assert('Student portal timetable matches Class X entries regardless of Roman/Arabic', !ttErr && ttX.length > 0, `Entries: ${ttX?.length}`);

  // 8. Superadmin ID cards fetch
  console.log('\n--- 7. Testing Superadmin ID Cards Endpoint Data ---');
  const { data: superStudents, error: superStuErr } = await supabase
    .from('students')
    .select('id, student_name, admission_id, roll_number, grade, section, blood_group, guardian_name, contact_number, address, date_of_birth')
    .or(`school_id.eq.${schoolId},school_id.is.null`);
  assert('Superadmin student query works without column error', !superStuErr && superStudents.length === 102, `Got ${superStudents?.length}`);

  const { data: superStaff, error: superStaffErr } = await supabase
    .from('staff')
    .select('id, name, role, job_profile, blood_group, phone, address, dob, photo_url');
  assert('Superadmin staff query works without column error', !superStaffErr && superStaff.length === 41, `Got ${superStaff?.length}`);

  console.log('\n=======================================');
  console.log(`SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('=======================================');

  if (failed > 0) process.exit(1);
}

runVerification().catch(err => {
  console.error('Fatal Verification Error:', err);
  process.exit(1);
});

