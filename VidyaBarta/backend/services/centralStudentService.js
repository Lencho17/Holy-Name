const { getEquivalentClasses, parseStudentClass } = require('../utils/classMapping');

const DEFAULT_ACADEMIC_SESSION = '2026-2027';

// Declarative field aliases partitioned strictly across the 3 centralized student databases.
const COMMON_FIELD_MAP = {
  student_name: ['student_name', 'studentName', 'name'],
  admission_id: ['admission_id', 'admissionId'],
  father_name: ['father_name', 'fatherName'],
  mother_name: ['mother_name', 'motherName'],
  guardian_name: ['guardian_name', 'guardianName', 'parents_name', 'parentsName'],
  guardian_phone: ['guardian_phone', 'guardianPhone', 'parents_phone', 'parentsPhone'],
  contact_number: ['contact_number', 'contactNumber', 'phone'],
  email: ['email'],
  aadhar_number: ['aadhar_number', 'aadharNumber', 'aadhaar_number', 'aadhaarNumber'],
  pen_number: ['pen_number', 'penNumber'],
  address: ['address'],
  date_of_birth: ['date_of_birth', 'dateOfBirth', 'dob'],
  gender: ['gender'],
  blood_group: ['blood_group', 'bloodGroup'],
  photo_url: ['photo_url', 'photoUrl'],
  religion: ['religion'],
  caste: ['caste'],
  password: ['password'],
  school_id: ['school_id', 'schoolId'],
};

const ACADEMIC_FIELD_MAP = {
  academic_session: ['academic_session', 'academicSession'],
  grade: ['grade', 'classLevel', 'class_level', 'className', 'class_name'],
  section: ['section'],
  roll_number: ['roll_number', 'rollNumber'],
  stream: ['stream'],
  enrollment_status: ['enrollment_status', 'enrollmentStatus', 'status'],
  mil_subject: ['mil_subject', 'milSubject'],
  elective_subject: ['elective_subject', 'electiveSubject'],
  selected_subjects: ['selected_subjects', 'selectedSubjects'],
  previous_school: ['previous_school', 'previousSchool'],
  attendance_percentage: ['attendance_percentage', 'attendancePercentage'],
  remarks: ['remarks'],
  is_current: ['is_current', 'isCurrent'],
};

const FEE_FIELD_MAP = {
  admission_fee_paid: ['admission_fee_paid', 'admissionFeePaid'],
  readmission_deadline: ['readmission_deadline', 'readmissionDeadline'],
  readmission_verified: ['readmission_verified', 'readmissionVerified'],
  fee_category: ['fee_category', 'feeCategory'],
  concession_percentage: ['concession_percentage', 'concessionPercentage'],
  concession_note: ['concession_note', 'concessionNote'],
  total_paid: ['total_paid', 'totalPaid'],
  total_pending: ['total_pending', 'totalPending'],
  total_fines_due: ['total_fines_due', 'totalFinesDue'],
  last_payment_at: ['last_payment_at', 'lastPaymentAt'],
};

const LEGACY_ACADEMIC_MIRROR_FIELDS = [
  'grade',
  'section',
  'roll_number',
  'enrollment_status',
  'mil_subject',
  'elective_subject',
];

const LEGACY_FEE_MIRROR_FIELDS = [
  'admission_fee_paid',
  'readmission_deadline',
  'readmission_verified',
];

const pickFirstDefined = (source, keys) => {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      return source[key];
    }
  }
  return undefined;
};

const extractMappedFields = (source, fieldMap) => {
  const result = {};
  for (const [canonicalKey, aliases] of Object.entries(fieldMap)) {
    const value = pickFirstDefined(source, aliases);
    if (value !== undefined) {
      result[canonicalKey] = value;
    }
  }
  return result;
};

const normalizeOptionalDate = (val) => {
  if (val === '') return null;
  return val;
};

const normalizeNumericOrZero = (val) => {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
};

const isMissingRelationError = (err) => {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    msg.includes('does not exist') ||
    msg.includes('Could not find the table')
  );
};

const applySchoolScope = (query, schoolId) => {
  if (!schoolId) return query;
  return query.or(`school_id.eq.${schoolId},school_id.is.null`);
};

const sanitizeStudentRow = (row) => {
  if (!row || typeof row !== 'object') return row;
  const {
    password: _password,
    reset_password_token: _resetToken,
    reset_password_expires: _resetExpires,
    ...safe
  } = row;
  return safe;
};

/**
 * Splits any incoming payload (snake_case or legacy camelCase) into the 3 centralized DB domains
 * plus mirrored legacy fields on public.students for 100% backward compatibility.
 */
function partitionStudentPayload(payload = {}, options = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const common = extractMappedFields(source, COMMON_FIELD_MAP);
  const academic = extractMappedFields(source, ACADEMIC_FIELD_MAP);
  const fees = extractMappedFields(source, FEE_FIELD_MAP);

  if (options.schoolId !== undefined && common.school_id === undefined) {
    common.school_id = options.schoolId;
  }
  if (common.date_of_birth !== undefined) {
    common.date_of_birth = normalizeOptionalDate(common.date_of_birth);
  }
  if (fees.readmission_deadline !== undefined) {
    fees.readmission_deadline = normalizeOptionalDate(fees.readmission_deadline);
  }
  if (academic.selected_subjects !== undefined && !Array.isArray(academic.selected_subjects)) {
    academic.selected_subjects = [];
  }
  if (fees.concession_percentage !== undefined) {
    fees.concession_percentage = normalizeNumericOrZero(fees.concession_percentage);
  }
  if (academic.enrollment_status && typeof academic.enrollment_status === 'string') {
    academic.enrollment_status = academic.enrollment_status.trim().toLowerCase();
  }

  const mirrorPatch = {};
  for (const field of LEGACY_ACADEMIC_MIRROR_FIELDS) {
    if (academic[field] !== undefined) {
      mirrorPatch[field] = academic[field];
    }
  }
  for (const field of LEGACY_FEE_MIRROR_FIELDS) {
    if (fees[field] !== undefined) {
      mirrorPatch[field] = fees[field];
    }
  }

  return { common, academic, fees, mirrorPatch };
}

/**
 * Builds the unified 3-part student structure (Part 1 Common, Part 2 Academic, Part 3 Fees)
 * alongside a flattened `merged` representation for legacy consumers.
 */
function shapeUnifiedStudent({
  commonRow,
  academicRow = null,
  feeRow = null,
  academicHistory = null,
  relations = null,
  ledger = null,
}) {
  const safeStudent = sanitizeStudentRow(commonRow) || {};
  const ar = academicRow || {};
  const fp = feeRow || {};

  const common = {
    id: safeStudent.id,
    school_id: safeStudent.school_id ?? null,
    admission_id: safeStudent.admission_id ?? null,
    student_name: safeStudent.student_name ?? null,
    father_name: safeStudent.father_name ?? null,
    mother_name: safeStudent.mother_name ?? null,
    guardian_name: safeStudent.guardian_name ?? null,
    guardian_phone: safeStudent.guardian_phone ?? null,
    contact_number: safeStudent.contact_number ?? null,
    email: safeStudent.email ?? null,
    aadhar_number: safeStudent.aadhar_number ?? null,
    pen_number: safeStudent.pen_number ?? null,
    address: safeStudent.address ?? null,
    date_of_birth: safeStudent.date_of_birth ?? null,
    gender: safeStudent.gender ?? null,
    blood_group: safeStudent.blood_group ?? null,
    photo_url: safeStudent.photo_url ?? null,
    religion: safeStudent.religion ?? null,
    caste: safeStudent.caste ?? null,
    created_at: safeStudent.created_at ?? null,
    updated_at: safeStudent.updated_at ?? null,
  };

  const academic = {
    id: ar.id ?? null,
    student_id: safeStudent.id,
    school_id: ar.school_id ?? safeStudent.school_id ?? null,
    academic_session: ar.academic_session || DEFAULT_ACADEMIC_SESSION,
    grade: ar.grade ?? safeStudent.grade ?? null,
    section: ar.section ?? safeStudent.section ?? null,
    roll_number: ar.roll_number ?? safeStudent.roll_number ?? null,
    stream: ar.stream ?? safeStudent.stream ?? null,
    enrollment_status: ar.enrollment_status ?? safeStudent.enrollment_status ?? 'active',
    mil_subject: ar.mil_subject ?? safeStudent.mil_subject ?? null,
    elective_subject: ar.elective_subject ?? safeStudent.elective_subject ?? null,
    selected_subjects: Array.isArray(ar.selected_subjects)
      ? ar.selected_subjects
      : (Array.isArray(safeStudent.selected_subjects) ? safeStudent.selected_subjects : []),
    previous_school: ar.previous_school ?? null,
    attendance_percentage: ar.attendance_percentage ?? null,
    remarks: ar.remarks ?? '',
    is_current: ar.is_current !== undefined ? ar.is_current : true,
    updated_at: ar.updated_at ?? safeStudent.updated_at ?? null,
  };
  if (academicHistory) academic.history = academicHistory;
  if (relations) academic.relations = relations;

  const fees = {
    id: fp.id ?? null,
    student_id: safeStudent.id,
    school_id: fp.school_id ?? safeStudent.school_id ?? null,
    admission_fee_paid: fp.admission_fee_paid ?? safeStudent.admission_fee_paid ?? false,
    readmission_deadline: fp.readmission_deadline ?? safeStudent.readmission_deadline ?? null,
    readmission_verified: fp.readmission_verified ?? safeStudent.readmission_verified ?? false,
    fee_category: fp.fee_category ?? 'Regular',
    concession_percentage: Number(fp.concession_percentage ?? 0),
    concession_note: fp.concession_note ?? '',
    total_paid: Number(fp.total_paid ?? safeStudent.total_paid ?? 0),
    total_pending: Number(fp.total_pending ?? safeStudent.total_pending ?? 0),
    total_fines_due: Number(fp.total_fines_due ?? safeStudent.total_fines_due ?? 0),
    last_payment_at: fp.last_payment_at ?? null,
    updated_at: fp.updated_at ?? safeStudent.updated_at ?? null,
  };
  if (ledger) fees.ledger = ledger;

  const merged = {
    ...common,
    grade: academic.grade,
    section: academic.section,
    roll_number: academic.roll_number,
    stream: academic.stream,
    enrollment_status: academic.enrollment_status,
    mil_subject: academic.mil_subject,
    elective_subject: academic.elective_subject,
    selected_subjects: academic.selected_subjects,
    academic_session: academic.academic_session,
    previous_school: academic.previous_school,
    attendance_percentage: academic.attendance_percentage,
    admission_fee_paid: fees.admission_fee_paid,
    readmission_deadline: fees.readmission_deadline,
    readmission_verified: fees.readmission_verified,
    fee_category: fees.fee_category,
    concession_percentage: fees.concession_percentage,
    concession_note: fees.concession_note,
    total_paid: fees.total_paid,
    total_pending: fees.total_pending,
    total_fines_due: fees.total_fines_due,
    last_payment_at: fees.last_payment_at,
  };

  return {
    studentId: safeStudent.id,
    common,
    academic,
    fees,
    merged,
  };
}

async function safeOptionalQuery(queryPromise, fallbackValue = []) {
  try {
    const { data, error } = await queryPromise;
    if (error) {
      if (isMissingRelationError(error)) return fallbackValue;
      console.warn('[CentralStudentService] optional query warning:', error.message);
      return fallbackValue;
    }
    return data ?? fallbackValue;
  } catch (err) {
    console.warn('[CentralStudentService] optional query failed:', err.message);
    return fallbackValue;
  }
}

async function buildStudentListQuery(supabase, tableName, {
  schoolId,
  search,
  status,
  classLevel: rawClassLevel,
  section: rawSection,
  sortBy = 'name_asc',
  page = 1,
  limit = 10000,
  all = false,
}) {
  let query = supabase.from(tableName).select('*', { count: 'exact' });
  query = applySchoolScope(query, schoolId);

  if (status && status !== 'all') {
    query = query.eq('enrollment_status', status);
  } else if (!status) {
    query = query.eq('enrollment_status', 'active');
  }

  let classLevel = rawClassLevel;
  let section = rawSection;

  if (!section && classLevel) {
    const parsed = parseStudentClass({ grade: classLevel, section: '' });
    if (parsed.classLevel && parsed.classLevel !== String(classLevel).trim()) {
      classLevel = parsed.classLevel;
      section = parsed.section;
    }
  }

  if (classLevel && section) {
    const secUpper = String(section).toUpperCase().trim();
    const secLower = String(section).toLowerCase().trim();
    const classLevelVariants = getEquivalentClasses(classLevel);
    const gradeIn = classLevelVariants.map((v) => `"${v}"`).join(',');

    const combinedVariants = [];
    classLevelVariants.forEach((v) => {
      combinedVariants.push(`"${v} ${secUpper}"`);
      combinedVariants.push(`"${v} ${secLower}"`);
      combinedVariants.push(`"${v}-${secUpper}"`);
      combinedVariants.push(`"${v}-${secLower}"`);
    });
    const combinedIn = combinedVariants.join(',');

    query = query.or(`grade.in.(${combinedIn}),and(grade.in.(${gradeIn}),section.in.(${secUpper},${secLower}))`);
  } else if (classLevel) {
    const classLevelVariants = getEquivalentClasses(classLevel);
    const orConditions = [];
    classLevelVariants.forEach((v) => {
      orConditions.push(`grade.eq."${v}"`);
      orConditions.push(`grade.ilike."${v} %"`);
    });
    if (orConditions.length > 0) {
      query = query.or(orConditions.join(','));
    }
  } else if (section) {
    const secUpper = String(section).toUpperCase().trim();
    const secLower = String(section).toLowerCase().trim();
    query = query.or(`section.in.(${secUpper},${secLower}),grade.ilike."% ${secUpper}",grade.ilike."% ${secLower}"`);
  }

  if (search) {
    const cleanSearch = String(search).replace(/"/g, '').trim();
    query = query.or(
      `student_name.ilike."%${cleanSearch}%",admission_id.ilike."%${cleanSearch}%",roll_number.ilike."%${cleanSearch}%",guardian_name.ilike."%${cleanSearch}%",email.ilike."%${cleanSearch}%",contact_number.ilike."%${cleanSearch}%",pen_number.ilike."%${cleanSearch}%"`
    );
  }

  if (sortBy === 'name_asc') query = query.order('student_name', { ascending: true });
  else if (sortBy === 'name_desc') query = query.order('student_name', { ascending: false });
  else if (sortBy === 'roll_asc') query = query.order('roll_number', { ascending: true });
  else if (sortBy === 'roll_desc') query = query.order('roll_number', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  if (!all && limit > 0) {
    const offset = (Math.max(1, page) - 1) * limit;
    query = query.range(offset, offset + limit - 1);
  }

  return query;
}

/**
 * Reads centralized student directory across Common, Academic, and Fee parts.
 */
async function listCentralStudents(supabase, options = {}) {
  const {
    schoolId,
    page = 1,
    limit = 10000,
    all = false,
  } = options;

  let response = await buildStudentListQuery(supabase, 'centralized_student_directory', {
    ...options,
    page,
    limit,
    all,
  });

  if (response.error && isMissingRelationError(response.error)) {
    response = await buildStudentListQuery(supabase, 'students', {
      ...options,
      page,
      limit,
      all,
    });
  }

  if (response.error) {
    throw response.error;
  }

  const rows = (response.data || []).map(sanitizeStudentRow);
  const totalCount = response.count ?? rows.length;
  const effectiveLimit = all ? Math.max(totalCount, 1) : limit;

  return {
    data: rows,
    pagination: {
      total: totalCount,
      page: all ? 1 : page,
      pages: Math.ceil(totalCount / Math.max(effectiveLimit, 1)) || 1,
      limit: all ? totalCount : limit,
    },
  };
}

const ROMAN_CLASS_MAP = {
  1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V',
  6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X',
  11: 'XI', 12: 'XII',
};

const normalizeClassKey = (val) => {
  if (!val) return 'I';
  const clean = String(val).replace(/^Class\s*/i, '').trim().toUpperCase();
  return ROMAN_CLASS_MAP[clean] || clean || 'I';
};

/**
 * Computes canonical student statistics using centralized directory & parseStudentClass.
 */
async function computeCentralStudentStats(supabase, schoolId) {
  let query = supabase
    .from('centralized_student_directory')
    .select('grade, section, gender, pen_number, aadhar_number, father_name, enrollment_status, admission_fee_paid, readmission_verified, total_fines_due');
  query = applySchoolScope(query, schoolId);

  let { data: allStudents, error } = await query;

  if (error && isMissingRelationError(error)) {
    let fallbackQuery = supabase
      .from('students')
      .select('grade, section, gender, pen_number, aadhar_number, father_name, enrollment_status, admission_fee_paid, readmission_verified');
    fallbackQuery = applySchoolScope(fallbackQuery, schoolId);
    const fallbackRes = await fallbackQuery;
    allStudents = fallbackRes.data;
    error = fallbackRes.error;
  }

  if (error) throw error;

  const stats = {
    total: 0,
    totalActive: 0,
    totalDropbox: 0,
    totalAlumni: 0,
    boys: 0,
    girls: 0,
    transgender: 0,
    incomplete: 0,
    admissionFeesPaidCount: 0,
    readmissionVerifiedCount: 0,
    studentsWithUnpaidFinesCount: 0,
    classes: {},
    byClass: {},
    byClassSection: {},
  };

  (allStudents || []).forEach((s) => {
    const status = String(s.enrollment_status || 'active').toLowerCase();
    if (status === 'dropbox') {
      stats.totalDropbox += 1;
      return;
    }
    if (status === 'alumni') {
      stats.totalAlumni += 1;
      return;
    }
    if (status !== 'active') {
      return;
    }

    stats.total += 1;
    stats.totalActive += 1;
    if (s.admission_fee_paid) stats.admissionFeesPaidCount += 1;
    if (s.readmission_verified) stats.readmissionVerifiedCount += 1;
    if (Number(s.total_fines_due || 0) > 0) stats.studentsWithUnpaidFinesCount += 1;

    const gender = String(s.gender || '').toLowerCase().trim();
    const isBoy = gender === 'male' || gender === 'boy';
    const isGirl = gender === 'female' || gender === 'girl';
    const isTrans = gender === 'transgender';
    const isIncomplete = !s.pen_number || !s.aadhar_number || !s.father_name;

    if (isBoy) stats.boys += 1;
    if (isGirl) stats.girls += 1;
    if (isTrans) stats.transgender += 1;
    if (isIncomplete) stats.incomplete += 1;

    const parsed = parseStudentClass(s);
    const cls = parsed.classLevel || 'Unassigned';
    const normalizedClass = normalizeClassKey(cls);
    const sec = parsed.section || 'A';

    stats.byClass[cls] = (stats.byClass[cls] || 0) + 1;
    const clsSecKey = `${cls} - ${sec}`;
    stats.byClassSection[clsSecKey] = (stats.byClassSection[clsSecKey] || 0) + 1;

    if (!stats.classes[normalizedClass]) {
      stats.classes[normalizedClass] = {
        boys: 0,
        girls: 0,
        transgender: 0,
        total: 0,
        incomplete: 0,
        sections: {},
      };
    }

    if (!stats.classes[normalizedClass].sections[sec]) {
      stats.classes[normalizedClass].sections[sec] = {
        boys: 0,
        girls: 0,
        transgender: 0,
        total: 0,
        incomplete: 0,
      };
    }

    stats.classes[normalizedClass].total += 1;
    stats.classes[normalizedClass].sections[sec].total += 1;

    if (isBoy) {
      stats.classes[normalizedClass].boys += 1;
      stats.classes[normalizedClass].sections[sec].boys += 1;
    }
    if (isGirl) {
      stats.classes[normalizedClass].girls += 1;
      stats.classes[normalizedClass].sections[sec].girls += 1;
    }
    if (isTrans) {
      stats.classes[normalizedClass].transgender += 1;
      stats.classes[normalizedClass].sections[sec].transgender += 1;
    }
    if (isIncomplete) {
      stats.classes[normalizedClass].incomplete += 1;
      stats.classes[normalizedClass].sections[sec].incomplete += 1;
    }
  });

  return stats;
}

/**
 * Fetches one student's complete 3-part centralized profile (and optionally linked academic/fee ledgers).
 */
async function getCentralStudentById(supabase, studentId, { schoolId, includeRelations = false } = {}) {
  let studentQuery = supabase.from('students').select('*').eq('id', studentId);
  studentQuery = applySchoolScope(studentQuery, schoolId);
  const { data: studentRow, error } = await studentQuery.maybeSingle();

  if (error) throw error;
  if (!studentRow) return null;

  const [academicRows, feeRow] = await Promise.all([
    safeOptionalQuery(
      supabase
        .from('student_academic_records')
        .select('*')
        .eq('student_id', studentId)
        .order('is_current', { ascending: false })
        .order('academic_session', { ascending: false }),
      []
    ),
    safeOptionalQuery(
      supabase
        .from('student_fee_profiles')
        .select('*')
        .eq('student_id', studentId)
        .maybeSingle(),
      null
    ),
  ]);

  const currentAcademic = academicRows.find((r) => r.is_current) || academicRows[0] || null;

  if (!includeRelations) {
    return shapeUnifiedStudent({
      commonRow: studentRow,
      academicRow: currentAcademic,
      feeRow,
    });
  }

  const [
    udiseRow,
    marksRows,
    attendanceRows,
    admitCardRows,
    certificateRows,
    feeRecordRows,
    concessionRows,
    fineRows,
    transactionRows,
  ] = await Promise.all([
    safeOptionalQuery(supabase.from('udise_profiles').select('*').eq('student_id', studentId).maybeSingle(), null),
    safeOptionalQuery(
      supabase.from('marks').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(30),
      []
    ),
    safeOptionalQuery(
      supabase.from('student_attendance').select('id, date, status').eq('student_id', studentId).order('date', { ascending: false }).limit(60),
      []
    ),
    safeOptionalQuery(
      supabase.from('admit_cards').select('id, exam_id, status, fee_eligibility, outstanding_fee, manual_override, release_date').eq('student_id', studentId),
      []
    ),
    safeOptionalQuery(
      supabase.from('certificates_issued').select('*').eq('student_id', studentId).order('issue_date', { ascending: false }),
      []
    ),
    safeOptionalQuery(
      supabase.from('fee_records').select('*').eq('student_id', studentId).order('created_at', { ascending: false }),
      []
    ),
    safeOptionalQuery(
      supabase.from('fee_concessions').select('*').eq('student_id', studentId).order('created_at', { ascending: false }),
      []
    ),
    safeOptionalQuery(
      supabase.from('student_fines').select('*').eq('student_id', studentId).order('created_at', { ascending: false }),
      []
    ),
    safeOptionalQuery(
      supabase.from('transactions').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(30),
      []
    ),
  ]);

  const presentCount = attendanceRows.filter((a) => String(a.status).toLowerCase() === 'present').length;
  const attendanceSummary = {
    totalRecorded: attendanceRows.length,
    presentCount,
    absentCount: attendanceRows.filter((a) => String(a.status).toLowerCase() === 'absent').length,
    percentage: attendanceRows.length > 0 ? Number(((presentCount / attendanceRows.length) * 100).toFixed(1)) : null,
  };

  return shapeUnifiedStudent({
    commonRow: studentRow,
    academicRow: currentAcademic,
    feeRow,
    academicHistory: academicRows,
    relations: {
      udise: udiseRow,
      marks: marksRows,
      attendanceSummary,
      admitCards: admitCardRows,
      certificates: certificateRows,
    },
    ledger: {
      feeRecords: feeRecordRows,
      concessions: concessionRows,
      fines: fineRows,
      transactions: transactionRows,
    },
  });
}

async function upsertAcademicPart(supabase, studentId, schoolId, academicPatch, academicSession) {
  const sessionKey = academicPatch.academic_session || academicSession || DEFAULT_ACADEMIC_SESSION;
  const payload = {
    student_id: studentId,
    school_id: schoolId ?? null,
    academic_session: sessionKey,
    enrollment_status: 'active',
    is_current: true,
    ...academicPatch,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('student_academic_records')
    .upsert(payload, { onConflict: 'student_id,academic_session' })
    .select()
    .maybeSingle();

  if (error && !isMissingRelationError(error)) {
    throw error;
  }
  return data || null;
}

async function upsertFeePart(supabase, studentId, schoolId, feePatch) {
  const payload = {
    student_id: studentId,
    school_id: schoolId ?? null,
    ...feePatch,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('student_fee_profiles')
    .upsert(payload, { onConflict: 'student_id' })
    .select()
    .maybeSingle();

  if (error && !isMissingRelationError(error)) {
    throw error;
  }
  return data || null;
}

/**
 * Single centralized student creation path writing Part 1, Part 2, and Part 3 cleanly.
 */
async function createCentralStudent(supabase, payload, { schoolId, academicSession = DEFAULT_ACADEMIC_SESSION } = {}) {
  const { common, academic, fees, mirrorPatch } = partitionStudentPayload(payload, { schoolId });
  const nowIso = new Date().toISOString();

  const studentInsert = {
    ...common,
    enrollment_status: mirrorPatch.enrollment_status || 'active',
    ...mirrorPatch,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { data: createdStudent, error } = await supabase
    .from('students')
    .insert([studentInsert])
    .select()
    .single();

  if (error) throw error;

  const [academicRow, feeRow] = await Promise.all([
    upsertAcademicPart(supabase, createdStudent.id, createdStudent.school_id, academic, academicSession),
    upsertFeePart(supabase, createdStudent.id, createdStudent.school_id, fees),
  ]);

  return shapeUnifiedStudent({
    commonRow: createdStudent,
    academicRow,
    feeRow,
  });
}

/**
 * Bulk centralized creation for Excel/CSV student uploads: inserts Part 1 in batches and syncs Parts 2 & 3.
 */
async function bulkCreateCentralStudents(supabase, items, { schoolId, academicSession = DEFAULT_ACADEMIC_SESSION } = {}) {
  if (!Array.isArray(items) || items.length === 0) return { insertedCount: 0, students: [] };

  const chunkSize = 100;
  let insertedCount = 0;
  const createdStudents = [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < items.length; i += chunkSize) {
    const rawChunk = items.slice(i, i + chunkSize);
    const partitioned = rawChunk.map((item) => partitionStudentPayload(item, { schoolId }));

    const studentRows = partitioned.map(({ common, mirrorPatch }) => ({
      ...common,
      enrollment_status: mirrorPatch.enrollment_status || 'active',
      ...mirrorPatch,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const { data: insertedRows, error: insertError } = await supabase
      .from('students')
      .insert(studentRows)
      .select();

    if (insertError) throw insertError;

    const rows = insertedRows || [];
    insertedCount += rows.length;
    rows.forEach((r) => createdStudents.push(sanitizeStudentRow(r)));

    const academicRows = rows.map((stu, idx) => ({
      student_id: stu.id,
      school_id: stu.school_id ?? null,
      academic_session: partitioned[idx]?.academic?.academic_session || academicSession,
      grade: stu.grade ?? null,
      section: stu.section ?? null,
      roll_number: stu.roll_number ?? null,
      enrollment_status: stu.enrollment_status || 'active',
      mil_subject: stu.mil_subject ?? null,
      elective_subject: stu.elective_subject ?? null,
      ...(partitioned[idx]?.academic || {}),
      is_current: true,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const feeRows = rows.map((stu, idx) => ({
      student_id: stu.id,
      school_id: stu.school_id ?? null,
      admission_fee_paid: Boolean(stu.admission_fee_paid),
      readmission_deadline: stu.readmission_deadline ?? null,
      readmission_verified: Boolean(stu.readmission_verified),
      ...(partitioned[idx]?.fees || {}),
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const { error: arErr } = await supabase
      .from('student_academic_records')
      .upsert(academicRows, { onConflict: 'student_id,academic_session' });
    if (arErr && !isMissingRelationError(arErr)) throw arErr;

    const { error: fpErr } = await supabase
      .from('student_fee_profiles')
      .upsert(feeRows, { onConflict: 'student_id' });
    if (fpErr && !isMissingRelationError(fpErr)) throw fpErr;
  }

  return { insertedCount, students: createdStudents };
}

/**
 * Single centralized update path: edits Part 1 (common), Part 2 (academic), and/or Part 3 (fees),
 * keeps mirrored legacy columns on public.students synchronized, and enforces school_id isolation.
 */
async function updateCentralStudent(supabase, studentId, payload, { schoolId, academicSession = DEFAULT_ACADEMIC_SESSION } = {}) {
  let checkQuery = supabase.from('students').select('*').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: existing, error: fetchError } = await checkQuery.maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) return null;

  const { common, academic, fees, mirrorPatch } = partitionStudentPayload(payload);
  const nowIso = new Date().toISOString();

  const effectiveSchoolId = common.school_id !== undefined ? common.school_id : existing.school_id;
  const studentPatch = {
    ...common,
    ...mirrorPatch,
    updated_at: nowIso,
  };

  let updatedStudent = existing;
  if (Object.keys(common).length > 0 || Object.keys(mirrorPatch).length > 0) {
    let updateQuery = supabase
      .from('students')
      .update(studentPatch)
      .eq('id', studentId);
    updateQuery = applySchoolScope(updateQuery, schoolId);
    const { data, error } = await updateQuery.select().single();
    if (error) throw error;
    updatedStudent = data;
  }

  let academicRow = null;
  if (Object.keys(academic).length > 0 || common.school_id !== undefined) {
    academicRow = await upsertAcademicPart(
      supabase,
      studentId,
      effectiveSchoolId,
      {
        grade: updatedStudent.grade,
        section: updatedStudent.section,
        roll_number: updatedStudent.roll_number,
        enrollment_status: updatedStudent.enrollment_status || 'active',
        mil_subject: updatedStudent.mil_subject,
        elective_subject: updatedStudent.elective_subject,
        ...academic,
      },
      academicSession
    );
  } else {
    academicRow = await safeOptionalQuery(
      supabase.from('student_academic_records').select('*').eq('student_id', studentId).eq('is_current', true).maybeSingle(),
      null
    );
  }

  let feeRow = null;
  if (Object.keys(fees).length > 0 || common.school_id !== undefined) {
    feeRow = await upsertFeePart(supabase, studentId, effectiveSchoolId, {
      admission_fee_paid: Boolean(updatedStudent.admission_fee_paid),
      readmission_deadline: updatedStudent.readmission_deadline ?? null,
      readmission_verified: Boolean(updatedStudent.readmission_verified),
      ...fees,
    });
  } else {
    feeRow = await safeOptionalQuery(
      supabase.from('student_fee_profiles').select('*').eq('student_id', studentId).maybeSingle(),
      null
    );
  }

  return shapeUnifiedStudent({
    commonRow: updatedStudent,
    academicRow,
    feeRow,
  });
}

/**
 * Convenience helper for fee routes/reconciliation to update Part 3 Fee Profile + mirrored student flags.
 */
async function updateCentralStudentFeeState(supabase, studentId, feePatch, options = {}) {
  return updateCentralStudent(supabase, studentId, feePatch, options);
}

/**
 * Recomputes verified transaction payments and unpaid fines into Part 3 student_fee_profiles.
 */
async function syncCentralStudentFeeSummary(supabase, studentId) {
  if (!studentId) return null;

  const [txRows, fineRows, existingStudent] = await Promise.all([
    safeOptionalQuery(
      supabase.from('transactions').select('gross_amount, status, created_at').eq('student_id', studentId),
      []
    ),
    safeOptionalQuery(
      supabase.from('student_fines').select('amount, status').eq('student_id', studentId),
      []
    ),
    safeOptionalQuery(
      supabase.from('students').select('id, school_id').eq('id', studentId).maybeSingle(),
      null
    ),
  ]);

  if (!existingStudent) return null;

  const verifiedStatuses = new Set(['success', 'verified', 'completed', 'paid']);
  const verifiedTxs = (txRows || []).filter((t) => verifiedStatuses.has(String(t.status || '').toLowerCase()));
  const totalPaid = verifiedTxs.reduce((sum, t) => sum + normalizeNumericOrZero(t.gross_amount), 0);
  const latestPayment = verifiedTxs
    .map((t) => t.created_at)
    .filter(Boolean)
    .sort()
    .pop() || null;

  const totalFinesDue = (fineRows || [])
    .filter((f) => String(f.status || '').toLowerCase() === 'unpaid')
    .reduce((sum, f) => sum + normalizeNumericOrZero(f.amount), 0);

  return upsertFeePart(supabase, studentId, existingStudent.school_id, {
    total_paid: totalPaid,
    total_fines_due: totalFinesDue,
    ...(latestPayment ? { last_payment_at: latestPayment } : {}),
  });
}

/**
 * Runs a readmission campaign across matching active students and syncs Part 3 Fee Profiles + students.
 */
async function issueCentralReadmissionCampaign(supabase, schoolId, { classes, deadline }) {
  let query = supabase
    .from('students')
    .update({
      admission_fee_paid: false,
      readmission_deadline: deadline,
      updated_at: new Date().toISOString(),
    })
    .eq('school_id', schoolId)
    .eq('enrollment_status', 'active');

  if (!classes.includes('ALL')) {
    const orConditions = [];
    classes.forEach((cls) => {
      const variants = getEquivalentClasses(cls);
      variants.forEach((v) => {
        orConditions.push(`grade.ilike."${v}"`);
        orConditions.push(`grade.ilike."${v} %"`);
        orConditions.push(`grade.ilike."Class ${v}"`);
      });
    });
    if (orConditions.length > 0) {
      query = query.or(orConditions.join(','));
    }
  }

  const { data, error } = await query.select('id, school_id');
  if (error) throw error;

  const updatedStudents = data || [];
  if (updatedStudents.length > 0) {
    const nowIso = new Date().toISOString();
    const feePatches = updatedStudents.map((stu) => ({
      student_id: stu.id,
      school_id: stu.school_id ?? schoolId ?? null,
      admission_fee_paid: false,
      readmission_deadline: deadline,
      updated_at: nowIso,
    }));

    for (let i = 0; i < feePatches.length; i += 100) {
      const chunk = feePatches.slice(i, i + 100);
      const { error: fpErr } = await supabase
        .from('student_fee_profiles')
        .upsert(chunk, { onConflict: 'student_id' });
      if (fpErr && !isMissingRelationError(fpErr)) {
        throw fpErr;
      }
    }
  }

  return updatedStudents.length;
}

/**
 * Deletes a student from master Common Student DB (cascading cleanly to Academic & Fee parts).
 */
async function deleteCentralStudent(supabase, studentId, { schoolId } = {}) {
  let checkQuery = supabase.from('students').select('id, school_id').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: existing, error: fetchError } = await checkQuery.maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) return null;

  let delQuery = supabase.from('students').delete().eq('id', studentId);
  delQuery = applySchoolScope(delQuery, schoolId);
  const { error } = await delQuery;
  if (error) throw error;

  return existing;
}

module.exports = {
  DEFAULT_ACADEMIC_SESSION,
  partitionStudentPayload,
  shapeUnifiedStudent,
  sanitizeStudentRow,
  listCentralStudents,
  computeCentralStudentStats,
  getCentralStudentById,
  createCentralStudent,
  bulkCreateCentralStudents,
  updateCentralStudent,
  updateCentralStudentFeeState,
  syncCentralStudentFeeSummary,
  issueCentralReadmissionCampaign,
  deleteCentralStudent,
  isMissingRelationError,
};
