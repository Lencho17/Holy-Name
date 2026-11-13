require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const supabase = require('../config/supabase');
const { generateSchoolTimetable } = require('../services/timetableGenerator');

async function testRealDatabaseGeneration() {
  console.log('Testing generateSchoolTimetable with REAL Supabase client...');
  try {
    // 1. Fetch schools or test with null school_id (or first school found)
    const { data: schools, error: schoolErr } = await supabase.from('schools').select('id, name').limit(3);
    console.log('Schools found:', schools, 'Error:', schoolErr);
    
    const schoolId = schools && schools.length > 0 ? schools[0].id : null;
    console.log('Using schoolId:', schoolId);

    // Test with whole school (targetClassLevels = null)
    console.log('\n--- Test 1: Whole School Generation ---');
    const resultAll = await generateSchoolTimetable({
      supabase,
      school_id: schoolId,
      targetClassLevels: null,
      weekdayPeriods: 7,
      saturdayPeriods: 5
    });

    console.log('Test 1 Success:', resultAll.success);
    console.log('Test 1 Summary:', resultAll.summary);
    console.log('Timetable entries count:', resultAll.timetables?.length);
    if (resultAll.timetables?.length > 0) {
      console.log('Sample entry:', resultAll.timetables[0]);
    }

    // Test with single class target (e.g. Class 10 or X or Class 1)
    console.log('\n--- Test 2: Target Single Class (Class 10) ---');
    const result10 = await generateSchoolTimetable({
      supabase,
      school_id: schoolId,
      targetClassLevels: ['Class 10'],
      weekdayPeriods: 7,
      saturdayPeriods: 5
    });
    console.log('Test 2 Success:', result10.success);
    console.log('Test 2 Summary:', result10.summary);
    console.log('Test 2 Timetable entries count:', result10.timetables?.length);

  } catch (err) {
    console.error('ERROR during generation:', err);
  }
}

testRealDatabaseGeneration();
