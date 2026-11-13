const {
  generateSchoolTimetable,
  parseClassLevel,
  isMatchingClass,
  normalizeClassName
} = require('../services/timetableGenerator');

// Simple assertion helper
function assert(condition, message) {
  if (!condition) {
    console.error('FAIL:', message);
    process.exit(1);
  } else {
    console.log('PASS:', message);
  }
}

async function runTests() {
  console.log('--- Testing Class Parsing and Matching ---');
  assert(parseClassLevel('Class 1') === 1, 'Class 1 should parse to 1');
  assert(parseClassLevel('I') === 1, 'I should parse to 1');
  assert(parseClassLevel('Class 10') === 10, 'Class 10 should parse to 10');
  assert(parseClassLevel('X') === 10, 'X should parse to 10');
  assert(parseClassLevel('Class 11') === 11, 'Class 11 should parse to 11');
  assert(parseClassLevel('XI-Science') === 11, 'XI-Science should parse to 11');
  assert(parseClassLevel('XII-Com') === 12, 'XII-Com should parse to 12');

  assert(isMatchingClass('Class 10', 'X'), 'Class 10 should match X');
  assert(isMatchingClass('10', 'Class 10'), '10 should match Class 10');
  assert(isMatchingClass('Class 1', 'I'), 'Class 1 should match I');
  assert(isMatchingClass('XI-Science', 'Class XI (Science)'), 'XI-Science should match Class XI (Science)');
  assert(!isMatchingClass('XI-Science', 'XI-Com'), 'XI-Science should not match XI-Com');
  assert(!isMatchingClass('Class 10', 'Class 9'), 'Class 10 should not match Class 9');

  console.log('--- Testing Timetable Generator with mock Supabase ---');
  
  const mockTeachers = [
    { id: 't1', name: 'John Doe', role: 'Teacher' },
    { id: 't2', name: 'Jane Smith', role: 'Teacher' },
    { id: 't3', name: 'Drill Master', role: 'Physical Education / Sports' },
    { id: 't4', name: 'Games Coach', role: 'Sports / Drill' },
    { id: 't5', name: 'Alice Brown', role: 'Teacher' },
    { id: 't6', name: 'Bob White', role: 'Teacher' }
  ];

  const mockSupabase = {
    from: (table) => {
      const queryObj = {
        select: (cols) => queryObj,
        eq: (col, val) => queryObj,
        single: () => Promise.resolve({ data: null, error: null }),
        then: (resolve) => {
          if (table === 'staff') return resolve({ data: mockTeachers, error: null });
          if (table === 'school_class_configs') return resolve({ data: [], error: null });
          if (table === 'class_assignments') return resolve({ data: [], error: null });
          if (table === 'school_subjects') return resolve({ data: [], error: null });
          return resolve({ data: [], error: null });
        }
      };
      return queryObj;
    }
  };

  // Test single class auto-fill for Class 10
  const result10 = await generateSchoolTimetable({
    supabase: mockSupabase,
    school_id: 'test-school-id',
    targetClassLevels: ['Class 10'],
    weekdayPeriods: 7,
    saturdayPeriods: 5
  });

  assert(result10.success, 'Generation should succeed for Class 10');
  assert(result10.timetables.length > 0, 'Class 10 should produce timetable entries');
  assert(result10.timetables.every(t => isMatchingClass(t.class_level, 'Class 10')), 'All entries must belong to Class 10');

  // Test single class auto-fill for Class 1
  const result1 = await generateSchoolTimetable({
    supabase: mockSupabase,
    school_id: 'test-school-id',
    targetClassLevels: ['Class 1'],
    weekdayPeriods: 7,
    saturdayPeriods: 5
  });

  assert(result1.success, 'Generation should succeed for Class 1');
  assert(result1.timetables.length > 0, 'Class 1 should produce timetable entries');
  assert(result1.timetables.every(t => isMatchingClass(t.class_level, 'Class 1')), 'All entries must belong to Class 1');

  // Check that subject names are standard clean names
  const class1Subjects = new Set(result1.timetables.map(t => t.subject));
  console.log('Class 1 Subjects generated:', Array.from(class1Subjects));
  assert(!Array.from(class1Subjects).some(s => s.includes('(') && s.includes(')') && !s.includes('BOTANY')), 'No ugly unmapped parentheses in core subject names');

  console.log('ALL TESTS PASSED!');
}

runTests().catch(err => {
  console.error('Test run failed:', err);
  process.exit(1);
});

