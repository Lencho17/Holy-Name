require('dotenv').config({ path: __dirname + '/../.env' });
const supabase = require('../config/supabase');
const { calculateStudentFee } = require('../utils/feeCalculator');

async function runTests() {
  console.log('=== STARTING SEMESTER & CLASS FEE OPTIONS VERIFICATION ===\n');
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
  const testClass = 'X';

  // 1. Configure all 10 fee heads for Semester 1 and Semester 2 for Class X
  console.log('--- 1. Testing Saving All 10 Fee Heads in Each Semester for Class X ---');

  const sem1Config = {
    tuition_fee: 7000,
    lab_fees: 1500,
    fines: 100,
    library_fees: 400,
    smart_board_fees: 600,
    id_card_fees: 200,
    photo_fees: 150,
    new_admission_fees: 18000,
    readmission_fees: 4000,
    books_fees: 3200,
    other_fees: 500,
    other_fees_description: 'Annual Sports & Cultural Meet'
  };

  const sem2Config = {
    tuition_fee: 7000,
    lab_fees: 1500,
    fines: 0,
    library_fees: 400,
    smart_board_fees: 600,
    id_card_fees: 0,
    photo_fees: 0,
    new_admission_fees: 0,
    readmission_fees: 0,
    books_fees: 800,
    other_fees: 300,
    other_fees_description: 'Board Exam Preparation & Mock Papers'
  };

  const payload = {
    school_id: schoolId,
    class_level: testClass,
    base_tuition_fee: sem1Config.tuition_fee,
    admission_fee: sem1Config.new_admission_fees,
    subject_fees: {
      semester_fees: {
        '1': sem1Config,
        '2': sem2Config
      },
      semesters_count: 2,
      subjects: {
        'Computer Science': 600
      }
    },
    updated_at: new Date()
  };

  const { data: savedStructure, error: saveErr } = await supabase
    .from('fee_structures')
    .upsert(payload, { onConflict: 'school_id, class_level' })
    .select()
    .single();

  assert('Save fee structure with all 10 heads for Class X', !saveErr && savedStructure, saveErr?.message);
  assert('Semester 1 fees saved in subject_fees JSONB', savedStructure?.subject_fees?.semester_fees?.['1']?.lab_fees === 1500);
  assert('Semester 2 fees saved in subject_fees JSONB', savedStructure?.subject_fees?.semester_fees?.['2']?.other_fees_description === 'Board Exam Preparation & Mock Papers');

  // 2. Fetch a student in Class X to verify fee calculation
  console.log('\n--- 2. Testing Fee Calculation with All 10 Heads ---');
  const { data: students } = await supabase
    .from('students')
    .select('id, student_name, grade')
    .eq('grade', testClass)
    .limit(1);

  const student = students && students.length > 0 ? students[0] : null;
  assert('Found student in Class X for calculation test', !!student, 'No student found in Class X');

  if (student) {
    // Calculate Semester 1 fee (with isNewAdmission = false, isReadmission = false)
    const sem1Result = await calculateStudentFee(student.id, 1, false, false);
    console.log('Semester 1 Fee Breakdown for', student.student_name, ':', sem1Result.breakdown);

    assert('Semester 1 Tuition Fee matches', sem1Result.breakdown['Tuition Fee (Semester 1)'] === 7000);
    assert('Semester 1 Lab Fees matches (₹1500)', sem1Result.breakdown['Lab Fees'] === 1500);
    assert('Semester 1 Fines matches (₹100)', sem1Result.breakdown['Fines & Late Charges'] === 100);
    assert('Semester 1 Library Fees matches (₹400)', sem1Result.breakdown['Library Fees'] === 400);
    assert('Semester 1 Smart Board Fees matches (₹600)', sem1Result.breakdown['Smart Board Fees'] === 600);
    assert('Semester 1 ID Card Fee matches (₹200)', sem1Result.breakdown['ID Card Fee'] === 200);
    assert('Semester 1 Photo Fee matches (₹150)', sem1Result.breakdown['Photo Fee'] === 150);
    assert('Semester 1 Books Fees matches (₹3200)', sem1Result.breakdown['Books & Syllabus Materials'] === 3200);
    assert('Semester 1 Other Fees with custom description matches (₹500)', sem1Result.breakdown['Annual Sports & Cultural Meet'] === 500);
    assert('Semester 1 Total matches sum of all components', sem1Result.total === (7000 + 1500 + 100 + 400 + 600 + 200 + 150 + 3200 + 500), `Total was ${sem1Result.total}`);

    // Calculate Semester 1 fee for a New Admission
    const sem1NewAdmResult = await calculateStudentFee(student.id, 1, true, false);
    assert('New Admission Fee (₹18000) added when isNewAdmission is true', sem1NewAdmResult.breakdown['New Admission Fee'] === 18000);
    assert('New Admission Total includes 18000', sem1NewAdmResult.total === sem1Result.total + 18000);

    // Calculate Semester 1 fee for a Re-Admission
    const sem1ReadmResult = await calculateStudentFee(student.id, 1, false, true);
    assert('Re-Admission Fee (₹4000) added when isReadmission is true', sem1ReadmResult.breakdown['Re-Admission Fee'] === 4000);

    // Calculate Semester 2 fee
    const sem2Result = await calculateStudentFee(student.id, 2, false, false);
    console.log('Semester 2 Fee Breakdown for', student.student_name, ':', sem2Result.breakdown);
    assert('Semester 2 Tuition Fee matches', sem2Result.breakdown['Tuition Fee (Semester 2)'] === 7000);
    assert('Semester 2 Lab Fees matches (₹1500)', sem2Result.breakdown['Lab Fees'] === 1500);
    assert('Semester 2 Books Fees matches (₹800)', sem2Result.breakdown['Books & Syllabus Materials'] === 800);
    assert('Semester 2 Other Fees description matches "Board Exam Preparation & Mock Papers"', sem2Result.breakdown['Board Exam Preparation & Mock Papers'] === 300);
    assert('Semester 2 ID Card Fee is 0 / not in breakdown', sem2Result.breakdown['ID Card Fee'] === undefined);
    assert('Semester 2 Photo Fee is 0 / not in breakdown', sem2Result.breakdown['Photo Fee'] === undefined);
  }

  // 3. Test Copying Fee Structure to Another Class
  console.log('\n--- 3. Testing Batch Copying Fee Structure Across Classes ---');
  const targetClass = 'IX';
  const copyRow = {
    school_id: schoolId,
    class_level: targetClass,
    base_tuition_fee: sem1Config.tuition_fee,
    admission_fee: sem1Config.new_admission_fees,
    subject_fees: savedStructure.subject_fees,
    updated_at: new Date()
  };

  const { data: copied, error: copyErr } = await supabase
    .from('fee_structures')
    .upsert(copyRow, { onConflict: 'school_id, class_level' })
    .select()
    .single();

  assert('Successfully copied fee structure to Class IX', !copyErr && copied);
  assert('Copied structure in Class IX retains Semester 1 lab_fees (₹1500)', copied?.subject_fees?.semester_fees?.['1']?.lab_fees === 1500);
  assert('Copied structure in Class IX retains Semester 2 books_fees (₹800)', copied?.subject_fees?.semester_fees?.['2']?.books_fees === 800);

  console.log('\n=======================================');
  console.log(`SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('=======================================');

  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});

