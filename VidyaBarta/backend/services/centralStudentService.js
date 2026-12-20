const { getEquivalentClasses, parseStudentClass, normalizeClassCode } = require('../utils/classMapping');

const DEFAULT_ACADEMIC_SESSION = '2026-2027';

const PROMOTE_CLASS_MAP = {
  NURSERY: 'LKG',
  LKG: 'UKG',
  UKG: 'I',
  I: 'II',
  II: 'III',
  III: 'IV',
  IV: 'V',
  V: 'VI',
  VI: 'VII',
  VII: 'VIII',
  VIII: 'IX',
  IX: 'X',
  X: 'XI',
  XI: 'XII',
};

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
  parent_status: ['parent_status', 'parentStatus'],
  state_code: ['state_code', 'stateCode'],
  aadhaar_name: ['aadhaar_name', 'aadhaarName', 'aadhar_name', 'aadharName'],
  admission_date: ['admission_date', 'admissionDate'],
  alternate_mobile: ['alternate_mobile', 'alternateMobile', 'alt_phone', 'altPhone'],
  is_cwsn: ['is_cwsn', 'isCwsn', 'cwsn'],
  import_scope: ['import_scope', 'importScope'],
  imported_from_school_id: ['imported_from_school_id', 'importedFromSchoolId'],
  imported_from_school_name: ['imported_from_school_name', 'importedFromSchoolName'],
  imported_from_state: ['imported_from_state', 'importedFromState'],
  imported_from_udise_code: ['imported_from_udise_code', 'importedFromUdiseCode'],
  dropbox_reason: ['dropbox_reason', 'dropboxReason'],
  dropbox_marked_at: ['dropbox_marked_at', 'dropboxMarkedAt'],
  dropbox_leaving_type: ['dropbox_leaving_type', 'dropboxLeavingType', 'leaving_type', 'leavingType'],
  dropbox_academic_year: ['dropbox_academic_year', 'dropboxAcademicYear', 'academic_year_last_studied', 'academicYearLastStudied'],
  dropbox_last_class: ['dropbox_last_class', 'dropboxLastClass', 'class_last_studied', 'classLastStudied'],
  dropbox_leaving_date: ['dropbox_leaving_date', 'dropboxLeavingDate', 'actual_leaving_date', 'actualLeavingDate'],
  dropbox_tc_issue_date: ['dropbox_tc_issue_date', 'dropboxTcIssueDate', 'tc_issue_date', 'tcIssueDate'],
  dropbox_days_attended: ['dropbox_days_attended', 'dropboxDaysAttended', 'days_attended', 'daysAttended'],
  initialised_sdms_year: ['initialised_sdms_year', 'initialisedSdmsYear'],
  inactive_reason: ['inactive_reason', 'inactiveReason'],
  inactive_duplicate_pen: ['inactive_duplicate_pen', 'inactiveDuplicatePen'],
  inactive_remarks: ['inactive_remarks', 'inactiveRemarks'],
  inactive_marked_at: ['inactive_marked_at', 'inactiveMarkedAt'],
  inactive_marked_by: ['inactive_marked_by', 'inactiveMarkedBy'],
  imported_at: ['imported_at', 'importedAt'],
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
  if (common.admission_date !== undefined) {
    common.admission_date = normalizeOptionalDate(common.admission_date);
  }
  if (common.dropbox_leaving_date !== undefined) {
    common.dropbox_leaving_date = canonicalIsoDate(common.dropbox_leaving_date);
  }
  if (common.dropbox_tc_issue_date !== undefined) {
    common.dropbox_tc_issue_date = canonicalIsoDate(common.dropbox_tc_issue_date);
  }
  if (common.aadhar_number !== undefined && common.aadhar_number !== null) {
    const cleanedAadhaar = String(common.aadhar_number).replace(/\s+/g, '').trim();
    common.aadhar_number = cleanedAadhaar || null;
  }
  if (common.is_cwsn !== undefined) {
    const rawCwsn = String(common.is_cwsn).trim().toLowerCase();
    common.is_cwsn = common.is_cwsn === true || rawCwsn === 'true' || rawCwsn === 'yes' || rawCwsn === '1';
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
  auditLogs = null,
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
    parent_status: safeStudent.parent_status ?? null,
    state_code: safeStudent.state_code ?? null,
    aadhaar_name: safeStudent.aadhaar_name ?? null,
    admission_date: safeStudent.admission_date ?? null,
    alternate_mobile: safeStudent.alternate_mobile ?? null,
    is_cwsn: Boolean(safeStudent.is_cwsn),
    aadhaar_status: safeStudent.aadhaar_status || (safeStudent.aadhar_number ? 'Verified From UIDAI against Name, Gender & DOB' : 'Pending'),
    apaar_status: safeStudent.apaar_status || (safeStudent.pen_number ? 'Generated' : 'Pending'),
    name_change_count_school: Number(safeStudent.name_change_count_school || 0),
    name_change_count_admin: Number(safeStudent.name_change_count_admin || 0),
    import_scope: safeStudent.import_scope ?? null,
    imported_from_school_id: safeStudent.imported_from_school_id ?? null,
    imported_from_school_name: safeStudent.imported_from_school_name ?? null,
    imported_from_state: safeStudent.imported_from_state ?? null,
    imported_from_udise_code: safeStudent.imported_from_udise_code ?? null,
    dropbox_reason: safeStudent.dropbox_reason ?? null,
    dropbox_marked_at: safeStudent.dropbox_marked_at ?? null,
    dropbox_leaving_type: safeStudent.dropbox_leaving_type ?? null,
    dropbox_academic_year: safeStudent.dropbox_academic_year ?? null,
    dropbox_last_class: safeStudent.dropbox_last_class ?? null,
    dropbox_leaving_date: safeStudent.dropbox_leaving_date ?? null,
    dropbox_tc_issue_date: safeStudent.dropbox_tc_issue_date ?? null,
    dropbox_days_attended: safeStudent.dropbox_days_attended ?? null,
    initialised_sdms_year: safeStudent.initialised_sdms_year || (safeStudent.created_at ? String(safeStudent.created_at).slice(0, 4) : null),
    inactive_reason: safeStudent.inactive_reason ?? null,
    inactive_duplicate_pen: safeStudent.inactive_duplicate_pen ?? null,
    inactive_remarks: safeStudent.inactive_remarks ?? null,
    inactive_marked_at: safeStudent.inactive_marked_at ?? null,
    inactive_marked_by: safeStudent.inactive_marked_by ?? null,
    imported_at: safeStudent.imported_at ?? null,
    created_at: safeStudent.created_at ?? null,
    updated_at: safeStudent.updated_at ?? null,
  };

  const academic = {
    id: ar.id ?? null,
    student_id: safeStudent.id,
    school_id: ar.school_id ?? safeStudent.school_id ?? null,
    academic_session: ar.academic_session || DEFAULT_ACADEMIC_SESSION,
    grade: ar.grade ?? safeStudent.grade ?? null,
    class_code: ar.class_code || normalizeClassCode(ar.grade ?? safeStudent.grade),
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
    class_code: academic.class_code,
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
    ...(auditLogs ? { auditLogs } : {}),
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
    auditLogRows,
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
    safeOptionalQuery(
      supabase.from('student_audit_logs').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(25),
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
    auditLogs: auditLogRows,
  });
}

const AUDIT_IGNORED_FIELDS = new Set(['password', 'reset_password_token', 'reset_password_expires', 'updated_at', 'created_at']);

async function recordStudentAuditLog(supabase, {
  schoolId = null,
  studentId,
  domain = 'general',
  action,
  changedFields = [],
  oldValues = {},
  newValues = {},
  actor = null,
}) {
  if (!studentId || !action) return null;
  try {
    const payload = {
      school_id: schoolId ?? null,
      student_id: studentId,
      domain,
      action,
      changed_fields: changedFields,
      old_values: oldValues,
      new_values: newValues,
      actor_id: actor?.id ? String(actor.id) : null,
      actor_email: actor?.email || null,
      actor_role: actor?.role || null,
      created_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('student_audit_logs')
      .insert([payload])
      .select()
      .maybeSingle();

    if (error && !isMissingRelationError(error)) {
      console.warn('[CentralStudentService] audit log insert warning:', error.message);
    }
    return data || null;
  } catch (err) {
    console.warn('[CentralStudentService] audit log failed:', err.message);
    return null;
  }
}

async function getStudentAuditLogs(supabase, studentId, { schoolId, limit = 30 } = {}) {
  let checkQuery = supabase.from('students').select('id').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: studentRow, error: checkErr } = await checkQuery.maybeSingle();
  if (checkErr) throw checkErr;
  if (!studentRow) return null;

  return safeOptionalQuery(
    supabase
      .from('student_audit_logs')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .limit(limit),
    []
  );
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
  if (payload.grade !== undefined) {
    payload.class_code = normalizeClassCode(payload.grade);
  }

  let { data, error } = await supabase
    .from('student_academic_records')
    .upsert(payload, { onConflict: 'student_id,academic_session' })
    .select()
    .maybeSingle();

  // Fallback gracefully if class_code column has not yet been applied
  if (error && isMissingRelationError(error) && Object.prototype.hasOwnProperty.call(payload, 'class_code')) {
    const { class_code: _omit, ...legacyPayload } = payload;
    const retry = await supabase
      .from('student_academic_records')
      .upsert(legacyPayload, { onConflict: 'student_id,academic_session' })
      .select()
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }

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
 * Single centralized student creation path writing Part 1, Part 2, and Part 3 cleanly + audit trail.
 */
async function createCentralStudent(supabase, payload, { schoolId, academicSession = DEFAULT_ACADEMIC_SESSION, actor = null } = {}) {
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

  const shaped = shapeUnifiedStudent({
    commonRow: createdStudent,
    academicRow,
    feeRow,
  });

  await recordStudentAuditLog(supabase, {
    schoolId: createdStudent.school_id,
    studentId: createdStudent.id,
    domain: 'general',
    action: 'created',
    changedFields: Object.keys(shaped.merged).filter((k) => shaped.merged[k] !== null && shaped.merged[k] !== undefined),
    oldValues: {},
    newValues: {
      student_name: shaped.common.student_name,
      admission_id: shaped.common.admission_id,
      grade: shaped.academic.grade,
      section: shaped.academic.section,
      fee_category: shaped.fees.fee_category,
    },
    actor,
  });

  return shaped;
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
      class_code: normalizeClassCode(partitioned[idx]?.academic?.grade ?? stu.grade),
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

    let { error: arErr } = await supabase
      .from('student_academic_records')
      .upsert(academicRows, { onConflict: 'student_id,academic_session' });
    if (arErr && isMissingRelationError(arErr)) {
      const stripClassCode = academicRows.map(({ class_code: _omit, ...rest }) => rest);
      const retryAr = await supabase
        .from('student_academic_records')
        .upsert(stripClassCode, { onConflict: 'student_id,academic_session' });
      arErr = retryAr.error;
    }
    if (arErr && !isMissingRelationError(arErr)) throw arErr;

    const { error: fpErr } = await supabase
      .from('student_fee_profiles')
      .upsert(feeRows, { onConflict: 'student_id' });
    if (fpErr && !isMissingRelationError(fpErr)) throw fpErr;
  }

  return { insertedCount, students: createdStudents };
}

function buildFieldDiffs(beforeObj = {}, patchObj = {}) {
  const changedFields = [];
  const oldValues = {};
  const newValues = {};
  for (const [k, nextVal] of Object.entries(patchObj)) {
    if (AUDIT_IGNORED_FIELDS.has(k)) continue;
    const prevVal = beforeObj[k] ?? null;
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal ?? null)) {
      changedFields.push(k);
      oldValues[k] = prevVal;
      newValues[k] = nextVal ?? null;
    }
  }
  return { changedFields, oldValues, newValues };
}

/**
 * Single centralized update path: edits Part 1 (common), Part 2 (academic), and/or Part 3 (fees),
 * keeps mirrored legacy columns on public.students synchronized, enforces school_id isolation,
 * and logs granular changes to student_audit_logs.
 */
async function updateCentralStudent(supabase, studentId, payload, { schoolId, academicSession = DEFAULT_ACADEMIC_SESSION, actor = null } = {}) {
  let checkQuery = supabase.from('students').select('*').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: existing, error: fetchError } = await checkQuery.maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) return null;

  const [existingAr, existingFp] = await Promise.all([
    safeOptionalQuery(
      supabase.from('student_academic_records').select('*').eq('student_id', studentId).eq('is_current', true).maybeSingle(),
      null
    ),
    safeOptionalQuery(
      supabase.from('student_fee_profiles').select('*').eq('student_id', studentId).maybeSingle(),
      null
    ),
  ]);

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

  let academicRow = existingAr;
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
  }

  let feeRow = existingFp;
  if (Object.keys(fees).length > 0 || common.school_id !== undefined) {
    feeRow = await upsertFeePart(supabase, studentId, effectiveSchoolId, {
      admission_fee_paid: Boolean(updatedStudent.admission_fee_paid),
      readmission_deadline: updatedStudent.readmission_deadline ?? null,
      readmission_verified: Boolean(updatedStudent.readmission_verified),
      ...fees,
    });
  }

  const beforeMerged = shapeUnifiedStudent({ commonRow: existing, academicRow: existingAr, feeRow: existingFp }).merged;
  const combinedPatch = { ...common, ...academic, ...fees };
  const diff = buildFieldDiffs(beforeMerged, combinedPatch);
  if (diff.changedFields.length > 0) {
    const touchedDomains = [
      Object.keys(common).some((k) => diff.changedFields.includes(k)) ? 'common' : null,
      Object.keys(academic).some((k) => diff.changedFields.includes(k)) ? 'academic' : null,
      Object.keys(fees).some((k) => diff.changedFields.includes(k)) ? 'fees' : null,
    ].filter(Boolean);
    const domain = touchedDomains.length === 1 ? touchedDomains[0] : 'general';
    await recordStudentAuditLog(supabase, {
      schoolId: effectiveSchoolId,
      studentId,
      domain,
      action: diff.changedFields.includes('enrollment_status') && diff.changedFields.length === 1 ? 'status_changed' : 'updated',
      changedFields: diff.changedFields,
      oldValues: diff.oldValues,
      newValues: diff.newValues,
      actor,
    });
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
 * Queries centralized_student_directory with safe fallback to public.students when the view is absent.
 */
async function listStudentsForClass(supabase, {
  schoolId,
  classLevel,
  section,
  statuses = null,
  columns = 'id, student_name, admission_id, roll_number, grade, section, guardian_name, contact_number, email, admission_fee_paid, enrollment_status, school_id',
} = {}) {
  const execQuery = async (tableName) => {
    let query = supabase.from(tableName).select(columns);
    query = applySchoolScope(query, schoolId);

    if (Array.isArray(statuses) && statuses.length > 0) {
      query = query.in('enrollment_status', statuses);
    }

    if (classLevel) {
      const variants = getEquivalentClasses(classLevel);
      const orClauses = [];
      variants.forEach((v) => {
        orClauses.push(`grade.eq."${v}"`);
        orClauses.push(`grade.ilike."${v} %"`);
        orClauses.push(`grade.ilike."Class ${v}%"`);
      });
      if (orClauses.length > 0) {
        query = query.or(orClauses.join(','));
      }
    }

    if (section && String(section).trim().toLowerCase() !== 'all' && String(section).trim() !== '') {
      const secUpper = String(section).toUpperCase().trim();
      const secLower = String(section).toLowerCase().trim();
      query = query.or(`section.in.(${secUpper},${secLower}),grade.ilike."% ${secUpper}"`);
    }

    return query.order('student_name', { ascending: true });
  };

  let res = await execQuery('centralized_student_directory');
  if (res.error && isMissingRelationError(res.error)) {
    res = await execQuery('students');
  }
  if (res.error) throw res.error;
  return (res.data || []).map(sanitizeStudentRow);
}

/**
 * Looks up a student record by admission_id or email across centralized directory (sanitized)
 * or raw students table (when includeAuthSecret is needed for login verification).
 */
async function findCentralStudentByIdentifier(supabase, { identifier, schoolId, includeAuthSecret = false } = {}) {
  if (!identifier) return [];
  const cleanId = String(identifier).replace(/"/g, '').trim();
  const table = includeAuthSecret ? 'students' : 'centralized_student_directory';

  const runLookup = async (targetTable) => {
    let query = supabase
      .from(targetTable)
      .select('*')
      .or(`email.ilike."${cleanId}",admission_id.eq."${cleanId}"`);
    if (schoolId) {
      query = applySchoolScope(query, schoolId);
    }
    return query;
  };

  let res = await runLookup(table);
  if (res.error && targetIsDirectory(table) && isMissingRelationError(res.error)) {
    res = await runLookup('students');
  }
  if (res.error) throw res.error;
  const rows = res.data || [];
  return includeAuthSecret ? rows : rows.map(sanitizeStudentRow);
}

function targetIsDirectory(table) {
  return table === 'centralized_student_directory';
}

/**
 * Atomic Academic Session Promotion across Common, Academic, Fee, and Audit tables.
 * Uses Postgres RPC `promote_school_academic_session` when present, with safe JS fallback.
 */
async function promoteAcademicSession(supabase, schoolId, {
  fromSession = DEFAULT_ACADEMIC_SESSION,
  toSession,
  resetReadmission = true,
  deadline = null,
  resetRollNumbers = false,
  actor = null,
} = {}) {
  if (!schoolId) throw new Error('school_id is required to promote session');
  if (!toSession || !String(toSession).trim()) throw new Error('Target academic session is required');
  if (String(fromSession || '').trim() === String(toSession).trim()) {
    throw new Error('Source and target academic sessions must be different');
  }

  if (typeof supabase.rpc === 'function') {
    const rpcRes = await supabase.rpc('promote_school_academic_session', {
      p_school_id: schoolId,
      p_from_session: fromSession || DEFAULT_ACADEMIC_SESSION,
      p_to_session: String(toSession).trim(),
      p_reset_readmission: Boolean(resetReadmission),
      p_deadline: normalizeOptionalDate(deadline),
      p_reset_roll_numbers: Boolean(resetRollNumbers),
      p_actor_id: actor?.id ? String(actor.id) : null,
      p_actor_email: actor?.email || null,
      p_actor_role: actor?.role || null,
    });
    if (!rpcRes.error && rpcRes.data) {
      return rpcRes.data;
    }
    const errCode = String(rpcRes.error?.code || '');
    const errMsg = String(rpcRes.error?.message || '');
    const isMissingFunction =
      errCode === 'PGRST202' ||
      errCode === '42883' ||
      isMissingRelationError(rpcRes.error) ||
      errMsg.includes('Could not find the function');
    if (rpcRes.error && !isMissingFunction) {
      throw rpcRes.error;
    }
  }

  // Deterministic JS fallback when RPC is absent in stubbed/unmigrated environments
  const { data: candidates, error: listErr } = await listStudentsForClass(supabase, {
    schoolId,
    statuses: ['active'],
    columns: '*',
  }).then((data) => ({ data, error: null })).catch((error) => ({ data: null, error }));

  if (listErr) throw listErr;

  let promotedCount = 0;
  let graduatedCount = 0;
  let skippedCount = 0;

  for (const stu of (candidates || [])) {
    const curSession = stu.academic_session || DEFAULT_ACADEMIC_SESSION;
    if (fromSession && curSession !== fromSession) {
      skippedCount += 1;
      continue;
    }

    const code = normalizeClassCode(stu.grade);
    if (!code) {
      skippedCount += 1;
      continue;
    }

    if (code === 'XII' || code.startsWith('XII-')) {
      await updateCentralStudent(supabase, stu.id, { enrollment_status: 'alumni' }, { schoolId, actor });
      graduatedCount += 1;
      continue;
    }

    let nextGrade = PROMOTE_CLASS_MAP[code] || null;
    if (!nextGrade && code.startsWith('XI-')) {
      const suffix = code.split('-')[1];
      const titleCase = suffix.charAt(0).toUpperCase() + suffix.slice(1).toLowerCase();
      nextGrade = `XII-${titleCase}`;
    }

    if (!nextGrade) {
      skippedCount += 1;
      continue;
    }

    try {
      await supabase
        .from('student_academic_records')
        .update({ is_current: false, updated_at: new Date().toISOString() })
        .eq('student_id', stu.id)
        .eq('is_current', true);
    } catch {
      // ignore if part table is unavailable
    }

    const patch = {
      academic_session: String(toSession).trim(),
      grade: nextGrade,
      roll_number: resetRollNumbers ? null : stu.roll_number,
      enrollment_status: 'active',
    };
    if (resetReadmission) {
      patch.admission_fee_paid = false;
      patch.readmission_verified = false;
      patch.readmission_deadline = normalizeOptionalDate(deadline);
    }

    await updateCentralStudent(supabase, stu.id, patch, {
      schoolId,
      academicSession: String(toSession).trim(),
      actor,
    });
    promotedCount += 1;
  }

  return {
    school_id: schoolId,
    from_session: fromSession || DEFAULT_ACADEMIC_SESSION,
    to_session: String(toSession).trim(),
    promoted_count: promotedCount,
    graduated_count: graduatedCount,
    skipped_count: skippedCount,
  };
}

/**
 * Checks whether an AADHAAR number already exists in the school's centralized student directory.
 */
async function checkAadhaarAvailability(supabase, { aadhaar, schoolId } = {}) {
  const cleanAadhaar = String(aadhaar || '').replace(/[^0-9]/g, '').trim();
  if (!/^\d{12}$/.test(cleanAadhaar)) {
    const err = new Error('Please enter a valid 12-digit AADHAAR number');
    err.status = 400;
    throw err;
  }

  const runCheck = async (tableName) => {
    let query = supabase
      .from(tableName)
      .select('id, student_name, admission_id, grade, section, enrollment_status, aadhar_number')
      .eq('aadhar_number', cleanAadhaar);
    query = applySchoolScope(query, schoolId);
    return query.limit(5);
  };

  let res = await runCheck('centralized_student_directory');
  if (res.error && isMissingRelationError(res.error)) {
    res = await runCheck('students');
  }
  if (res.error) throw res.error;

  const existing = (res.data || []).map(sanitizeStudentRow);
  return {
    cleanAadhaar,
    available: existing.length === 0,
    matches: existing,
  };
}

/**
 * Looks up an active student in the current academic year by PEN (with school context)
 * for the UDISE-style "Finding Student & Update Name" workflow.
 */
async function lookupActiveStudentByPen(supabase, { pen, schoolId } = {}) {
  const cleanPen = String(pen || '').replace(/"/g, '').trim();
  if (!cleanPen) {
    const err = new Error('Student PEN is required');
    err.status = 400;
    throw err;
  }

  const runLookup = async (tableName) => {
    let query = supabase
      .from(tableName)
      .select('*')
      .ilike('pen_number', cleanPen);
    query = applySchoolScope(query, schoolId);
    return query.limit(2);
  };

  let res = await runLookup('centralized_student_directory');
  if (res.error && isMissingRelationError(res.error)) {
    res = await runLookup('students');
  }
  if (res.error) throw res.error;

  const matches = (res.data || []).map(sanitizeStudentRow);
  if (matches.length === 0) {
    return { found: false, student: null, school: null };
  }

  const student = matches[0];
  const targetSchoolId = student.school_id || schoolId || null;

  let schoolInfo = { id: targetSchoolId, name: '', udise_code: '' };
  if (targetSchoolId) {
    const [schoolRow, settingsRow] = await Promise.all([
      safeOptionalQuery(
        supabase.from('schools').select('id, name, udise_code').eq('id', targetSchoolId).maybeSingle(),
        null
      ),
      safeOptionalQuery(
        supabase.from('site_settings').select('school_name').eq('school_id', targetSchoolId).maybeSingle(),
        null
      ),
    ]);
    schoolInfo = {
      id: targetSchoolId,
      name: (schoolRow?.name || settingsRow?.school_name || '').toUpperCase(),
      udise_code: schoolRow?.udise_code || '',
    };
  }

  const shaped = shapeUnifiedStudent({ commonRow: student, academicRow: student, feeRow: student }).merged;
  return {
    found: true,
    isActive: String(shaped.enrollment_status || 'active').toLowerCase() === 'active',
    student: shaped,
    school: schoolInfo,
  };
}

/**
 * Updates a student's official register name in the Active Student module with the strict
 * "changed only once by school" safeguard + audit trail.
 */
async function updateStudentNameByRule(supabase, studentId, { newName, schoolId, actor = null } = {}) {
  const cleanName = String(newName || '').replace(/\s+/g, ' ').trim();
  if (!cleanName || cleanName.length < 2) {
    const err = new Error("Student's Name (as per School Admission Register) is required");
    err.status = 400;
    throw err;
  }

  let checkQuery = supabase.from('students').select('*').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: existing, error: fetchError } = await checkQuery.maybeSingle();
  if (fetchError) throw fetchError;
  if (!existing) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }

  const currentStatus = String(existing.enrollment_status || 'active').toLowerCase();
  if (currentStatus !== 'active') {
    const err = new Error('Only students studying in the current active academic year can have their name updated');
    err.status = 400;
    throw err;
  }

  const role = String(actor?.role || '').toLowerCase();
  const isPlatformAdmin = role === 'superadmin' || role === 'developer';
  const schoolCount = Number(existing.name_change_count_school || 0);
  const adminCount = Number(existing.name_change_count_admin || 0);

  if (!isPlatformAdmin && schoolCount >= 1) {
    const err = new Error("Student's name can be changed only once by school.");
    err.status = 409;
    throw err;
  }

  if (String(existing.student_name || '').trim() === cleanName) {
    const err = new Error("The new Student's Name must be different from the current name");
    err.status = 400;
    throw err;
  }

  const nextSchoolCount = isPlatformAdmin ? schoolCount : schoolCount + 1;
  const nextAdminCount = isPlatformAdmin ? adminCount + 1 : adminCount;
  const nowIso = new Date().toISOString();

  let updQuery = supabase
    .from('students')
    .update({
      student_name: cleanName,
      name_change_count_school: nextSchoolCount,
      name_change_count_admin: nextAdminCount,
      updated_at: nowIso,
    })
    .eq('id', studentId);
  updQuery = applySchoolScope(updQuery, schoolId);

  let { data: updatedRow, error: updErr } = await updQuery.select().single();
  // Graceful fallback if name_change_count_* columns have not been migrated yet in an environment
  if (updErr && isMissingRelationError(updErr)) {
    let fallbackUpd = supabase
      .from('students')
      .update({ student_name: cleanName, updated_at: nowIso })
      .eq('id', studentId);
    fallbackUpd = applySchoolScope(fallbackUpd, schoolId);
    const retry = await fallbackUpd.select().single();
    updatedRow = retry.data;
    updErr = retry.error;
  }
  if (updErr) throw updErr;

  await recordStudentAuditLog(supabase, {
    schoolId: updatedRow.school_id,
    studentId,
    domain: 'common',
    action: 'name_updated',
    changedFields: ['student_name'],
    oldValues: { student_name: existing.student_name, name_change_count_school: schoolCount, name_change_count_admin: adminCount },
    newValues: { student_name: cleanName, name_change_count_school: nextSchoolCount, name_change_count_admin: nextAdminCount },
    actor,
  });

  const unified = await getCentralStudentById(supabase, studentId, { schoolId });
  return {
    ...(unified?.merged || sanitizeStudentRow(updatedRow)),
    name_change_count_school: nextSchoolCount,
    name_change_count_admin: nextAdminCount,
  };
}

const canonicalIsoDate = (val) => {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return s;
};

const normalizeStateName = (val) => String(val || '').replace(/\s+/g, ' ').trim().toLowerCase();

const inferStatePrefix = (udise) => {
  const digits = String(udise || '').replace(/[^0-9]/g, '');
  return digits.length >= 2 ? digits.slice(0, 2) : '';
};

async function fetchSchoolMetadataMap(supabase, schoolIds = []) {
  const uniqueIds = Array.from(new Set(schoolIds.filter(Boolean).map(String)));
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  let res = await supabase
    .from('schools')
    .select('id, name, udise_code, state, district, block, email, phone, address')
    .in('id', uniqueIds);
  if (res.error && isMissingRelationError(res.error)) {
    res = await supabase
      .from('schools')
      .select('id, name, udise_code, state, address')
      .in('id', uniqueIds);
  }
  const rows = res.error ? [] : (res.data || []);
  rows.forEach((s) => {
    map.set(String(s.id), {
      id: s.id,
      name: s.name || '',
      udise_code: s.udise_code || '',
      state: s.state || '',
      district: s.district || '',
      block: s.block || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
    });
  });
  return map;
}

const checkSameStateSchools = (sourceSchool, targetSchool) => {
  if (!sourceSchool || !targetSchool) return true;
  const sState = normalizeStateName(sourceSchool.state);
  const tState = normalizeStateName(targetSchool.state);
  if (sState && tState) return sState === tState;
  const sPre = inferStatePrefix(sourceSchool.udise_code);
  const tPre = inferStatePrefix(targetSchool.udise_code);
  if (sPre && tPre) return sPre === tPre;
  return true;
};

async function queryDirectoryWithFallback(supabase, runQuery) {
  let res = await runQuery('centralized_student_directory');
  if (res.error && isMissingRelationError(res.error)) {
    res = await runQuery('students');
  }
  if (res.error) throw res.error;
  return res.data || [];
}

/**
 * Searches any student by Student PEN (+ optional DOB verification) for UDISE+ Within-State
 * or Outside-State transfer import workflows. Inspects live enrollment status so callers see
 * full Student Basic & Current Schooling details, while strictly permitting import ONLY when the
 * student has been placed in Dropbox by the previous school.
 */
async function searchDropboxForImport(supabase, { pen, dob = '', state = '', targetSchoolId = null, mode = 'within_state' } = {}) {
  const cleanPen = String(pen || '').trim();
  if (!cleanPen) {
    const err = new Error('Student PEN is required to search for transfer import');
    err.status = 400;
    throw err;
  }

  const candidates = await queryDirectoryWithFallback(supabase, (table) =>
    supabase.from(table).select('*').ilike('pen_number', cleanPen)
  );

  const studentRow = (candidates || []).find(
    (s) => String(s.pen_number || '').trim().toUpperCase() === cleanPen.toUpperCase()
  ) || (candidates || [])[0] || null;

  if (!studentRow) {
    return {
      found: false,
      dobMatched: false,
      isDropbox: false,
      eligible: false,
      eligibilityReasonCode: 'NOT_FOUND',
      eligibilityMessage: 'No student record found for this PEN.',
      student: null,
      sourceSchool: null,
      targetSchool: null,
      previousSchooling: null,
    };
  }

  const cleanDobInput = canonicalIsoDate(dob);
  const studentDob = canonicalIsoDate(studentRow.date_of_birth);
  const dobMatched = !cleanDobInput || Boolean(studentDob && cleanDobInput === studentDob);

  const pastRecords = await safeOptionalQuery(
    supabase
      .from('student_academic_records')
      .select('grade, academic_session, school_id, is_current, updated_at')
      .eq('student_id', studentRow.id)
      .order('updated_at', { ascending: false }),
    []
  );
  const prevAr = (pastRecords || []).find((r) => r.is_current === false) || null;

  const schoolIds = [studentRow.school_id, studentRow.imported_from_school_id, prevAr?.school_id, targetSchoolId];
  const schoolMap = await fetchSchoolMetadataMap(supabase, schoolIds);
  const sourceSchool = studentRow.school_id ? (schoolMap.get(String(studentRow.school_id)) || null) : null;
  const targetSchool = targetSchoolId ? (schoolMap.get(String(targetSchoolId)) || null) : null;
  const prevArSchool = prevAr?.school_id ? (schoolMap.get(String(prevAr.school_id)) || null) : null;
  const importedFromSchool = studentRow.imported_from_school_id
    ? (schoolMap.get(String(studentRow.imported_from_school_id)) || null)
    : null;

  const shaped = shapeUnifiedStudent({ commonRow: studentRow, academicRow: studentRow, feeRow: studentRow }).merged;
  const normalizedStatus = String(shaped.enrollment_status || 'active').toLowerCase();
  const isDropbox = normalizedStatus === 'dropbox';
  const isSameState = checkSameStateSchools(sourceSchool, targetSchool);
  const selectedStateNorm = normalizeStateName(state);
  const isCentralOrgFilter =
    selectedStateNorm.includes('kv') ||
    selectedStateNorm.includes('jnv') ||
    selectedStateNorm.includes('navy') ||
    selectedStateNorm.includes('iaf');
  const isCentralSchool =
    isCentralOrgFilter || /kendriya|jnv|navodaya|navy|air force|\bkv\b/i.test(sourceSchool?.name || '');

  let eligible = true;
  let eligibilityReasonCode = 'ELIGIBLE';
  let eligibilityMessage = '';

  if (!dobMatched) {
    eligible = false;
    eligibilityReasonCode = 'DOB_MISMATCH';
    eligibilityMessage = 'Date of Birth does not match the student record on file.';
  } else if (!isDropbox) {
    eligible = false;
    eligibilityReasonCode = 'NOT_DROPBOX';
    eligibilityMessage = 'Import is not allowed because the student is currently in Active or Inactive status';
  } else if (mode === 'within_state' && !isSameState) {
    eligible = false;
    eligibilityReasonCode = 'DIFFERENT_STATE';
    eligibilityMessage = `Student's previous school belongs to ${sourceSchool?.state || 'another state'}. Please use Import -> Outside State.`;
  } else if (mode === 'outside_state') {
    if (selectedStateNorm && !isCentralOrgFilter && sourceSchool?.state && normalizeStateName(sourceSchool.state) !== selectedStateNorm) {
      eligible = false;
      eligibilityReasonCode = 'STATE_MISMATCH';
      eligibilityMessage = `Selected state (${state}) does not match the student's current school state (${sourceSchool.state}).`;
    } else if (isSameState && !isCentralSchool && sourceSchool?.state && targetSchool?.state) {
      eligible = false;
      eligibilityReasonCode = 'SAME_STATE';
      eligibilityMessage = `Student's previous school is inside ${sourceSchool.state}. Please use Import -> Within State.`;
    }
  }

  const previousSchooling = {
    grade: prevAr?.grade || shaped.grade || null,
    academic_session: prevAr?.academic_session || null,
    school_name: shaped.imported_from_school_name || prevArSchool?.name || shaped.previous_school || importedFromSchool?.name || sourceSchool?.name || null,
    udise_code: shaped.imported_from_udise_code || prevArSchool?.udise_code || importedFromSchool?.udise_code || sourceSchool?.udise_code || null,
  };

  return {
    found: true,
    dobMatched,
    isDropbox,
    isSameState,
    eligible,
    eligibilityReasonCode,
    eligibilityMessage,
    sourceSchool,
    targetSchool,
    previousSchooling,
    student: shaped,
  };
}

/**
 * Looks up Student PEN & DOB by 12-digit AADHAAR and Year of Birth ("Get PEN & DOB" modal).
 */
async function lookupPenByAadhaarForImport(supabase, { aadhaar, yob = '' } = {}) {
  const cleanAadhaar = String(aadhaar || '').replace(/[^0-9]/g, '').trim();
  if (cleanAadhaar.length !== 12) {
    const err = new Error('Please enter a valid 12-digit AADHAAR number');
    err.status = 400;
    throw err;
  }
  const cleanYob = String(yob || '').replace(/[^0-9]/g, '').trim();
  if (cleanYob && cleanYob.length !== 4) {
    const err = new Error('Year of Birth must be 4 digits (YYYY)');
    err.status = 400;
    throw err;
  }

  const { data: rows, error } = await supabase
    .from('students')
    .select('id, student_name, pen_number, date_of_birth, enrollment_status, school_id, aadhar_number')
    .ilike('aadhar_number', `%${cleanAadhaar}%`);
  if (error) throw error;

  const matches = (rows || []).filter((r) => {
    const digits = String(r.aadhar_number || '').replace(/[^0-9]/g, '');
    if (digits !== cleanAadhaar) return false;
    if (cleanYob) {
      const dob = canonicalIsoDate(r.date_of_birth);
      if (!dob || !dob.startsWith(cleanYob)) return false;
    }
    return true;
  });

  if (matches.length === 0) {
    return { found: false, student: null };
  }

  const match = matches[0];
  const schoolMap = await fetchSchoolMetadataMap(supabase, [match.school_id]);
  const sch = match.school_id ? schoolMap.get(String(match.school_id)) : null;
  return {
    found: true,
    student: {
      id: match.id,
      student_name: match.student_name,
      pen_number: match.pen_number || '',
      date_of_birth: canonicalIsoDate(match.date_of_birth),
      enrollment_status: match.enrollment_status || 'active',
      school_name: sch?.name || '',
    },
  };
}

/**
 * Transfers a dropboxed student into the importing school across Common, Academic, and Fee DBs.
 */
async function importCentralStudentByTransfer(supabase, studentId, {
  targetSchoolId,
  importScope = '',
  grade = '',
  section = '',
  academicSession = DEFAULT_ACADEMIC_SESSION,
  admissionDate = null,
  previousSchoolName = '',
  previousState = '',
  previousUdiseCode = '',
  actor = null,
} = {}) {
  if (!targetSchoolId) {
    const err = new Error('School ID required for import');
    err.status = 403;
    throw err;
  }

  const { data: studentCheck, error: checkError } = await supabase
    .from('students')
    .select('*')
    .eq('id', studentId)
    .maybeSingle();
  if (checkError) throw checkError;
  if (!studentCheck) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  if (String(studentCheck.enrollment_status || '').toLowerCase() !== 'dropbox') {
    const err = new Error('Import is not allowed because the student is currently in Active or Inactive status. Only students placed in Dropbox by their previous school can be imported.');
    err.status = 400;
    throw err;
  }

  const schoolMap = await fetchSchoolMetadataMap(supabase, [studentCheck.school_id, targetSchoolId]);
  const sourceSchool = studentCheck.school_id ? schoolMap.get(String(studentCheck.school_id)) : null;
  const targetSchool = schoolMap.get(String(targetSchoolId)) || null;

  const isRestoreSameSchool = String(studentCheck.school_id || '') === String(targetSchoolId);
  let resolvedScope = String(importScope || '').trim();
  if (!resolvedScope) {
    if (isRestoreSameSchool) {
      resolvedScope = 'dropbox_restore';
    } else if (!checkSameStateSchools(sourceSchool, targetSchool)) {
      resolvedScope = 'outside_state';
    } else {
      resolvedScope = 'within_state';
    }
  }

  if (resolvedScope === 'within_state' && !checkSameStateSchools(sourceSchool, targetSchool)) {
    const err = new Error(`Within-State import blocked: student's previous school belongs to ${sourceSchool?.state || 'another state'}. Use Import -> Outside State.`);
    err.status = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const originSchoolName = previousSchoolName || sourceSchool?.name || studentCheck.previous_school || null;
  const originState = previousState || sourceSchool?.state || null;
  const originUdise = previousUdiseCode || sourceSchool?.udise_code || null;

  const patch = {
    school_id: targetSchoolId,
    enrollment_status: 'active',
    academic_session: academicSession || DEFAULT_ACADEMIC_SESSION,
    import_scope: resolvedScope,
    imported_from_school_id: studentCheck.school_id || null,
    imported_from_school_name: originSchoolName,
    imported_from_state: originState,
    imported_from_udise_code: originUdise,
    previous_school: originSchoolName || studentCheck.previous_school || null,
    dropbox_reason: null,
    imported_at: nowIso,
  };
  if (grade) patch.grade = String(grade).trim();
  if (section) patch.section = String(section).trim();
  if (admissionDate) patch.admission_date = admissionDate;

  const unified = await updateCentralStudent(supabase, studentId, patch, {
    academicSession: academicSession || DEFAULT_ACADEMIC_SESSION,
    actor,
  });

  await recordStudentAuditLog(supabase, {
    schoolId: targetSchoolId,
    studentId,
    domain: 'common',
    action: 'imported',
    changedFields: ['school_id', 'enrollment_status', 'import_scope'],
    oldValues: {
      school_id: studentCheck.school_id || null,
      enrollment_status: studentCheck.enrollment_status,
    },
    newValues: {
      school_id: targetSchoolId,
      enrollment_status: 'active',
      import_scope: resolvedScope,
      imported_from_school_name: originSchoolName,
      imported_from_state: originState,
    },
    actor,
  });

  return unified;
}

/**
 * Registers an inter-state transfer student into the importing school's Centralized Student DB.
 */
async function createOutsideStateImportedStudent(supabase, payload, { targetSchoolId, actor = null } = {}) {
  if (!targetSchoolId) {
    const err = new Error('School ID required for outside-state import');
    err.status = 403;
    throw err;
  }
  const cleanName = String(payload.student_name ?? payload.studentName ?? payload.name ?? '').trim();
  const prevState = String(payload.previous_state ?? payload.previousState ?? payload.imported_from_state ?? '').trim();
  const prevSchool = String(payload.previous_school_name ?? payload.previousSchoolName ?? payload.previous_school ?? payload.previousSchool ?? '').trim();
  const grade = String(payload.grade ?? payload.classLevel ?? payload.class_level ?? '').trim();

  if (!cleanName || !prevState || !prevSchool || !grade) {
    const err = new Error('Student name, target class, previous state, and previous school name are required');
    err.status = 400;
    throw err;
  }

  const cleanPen = String(payload.pen_number ?? payload.penNumber ?? '').trim();
  if (cleanPen) {
    const { data: penMatch } = await supabase
      .from('students')
      .select('id, school_id, enrollment_status')
      .ilike('pen_number', cleanPen)
      .maybeSingle();

    if (penMatch) {
      if (String(penMatch.enrollment_status || '').toLowerCase() === 'dropbox') {
        return importCentralStudentByTransfer(supabase, penMatch.id, {
          targetSchoolId,
          importScope: 'outside_state',
          grade,
          section: payload.section || 'A',
          academicSession: payload.academic_session || payload.academicSession || DEFAULT_ACADEMIC_SESSION,
          admissionDate: payload.admission_date || payload.admissionDate || null,
          previousSchoolName: prevSchool,
          previousState: prevState,
          previousUdiseCode: payload.previous_udise_code || payload.previousUdiseCode || null,
          actor,
        });
      }
      const err = new Error('An active student with this PEN already exists in the centralized directory');
      err.status = 409;
      throw err;
    }
  }

  const nowIso = new Date().toISOString();
  return createCentralStudent(
    supabase,
    {
      ...payload,
      student_name: cleanName,
      grade,
      section: payload.section || 'A',
      enrollment_status: 'active',
      previous_school: prevSchool,
      import_scope: 'outside_state',
      imported_from_school_name: prevSchool,
      imported_from_state: prevState,
      imported_from_udise_code: payload.previous_udise_code || payload.previousUdiseCode || null,
      imported_at: nowIso,
    },
    { schoolId: targetSchoolId, actor }
  );
}

async function findStudentOwnershipByPen(supabase, { pen, schoolId } = {}) {
  const cleanPen = String(pen || '').trim();
  if (!cleanPen) {
    const err = new Error('Student PEN is required');
    err.status = 400;
    throw err;
  }

  const candidates = await queryDirectoryWithFallback(supabase, (table) =>
    supabase.from(table).select('*').ilike('pen_number', cleanPen)
  );
  const studentRow = (candidates || []).find(
    (s) => String(s.pen_number || '').trim().toUpperCase() === cleanPen.toUpperCase()
  ) || (candidates || [])[0] || null;

  if (!studentRow) {
    return { found: false, studentRow: null, shaped: null, sourceSchool: null, targetSchool: null, belongsToCurrentSchool: false };
  }

  const schoolMap = await fetchSchoolMetadataMap(supabase, [studentRow.school_id, studentRow.imported_from_school_id, schoolId]);
  const sourceSchool = studentRow.school_id ? (schoolMap.get(String(studentRow.school_id)) || null) : null;
  const targetSchool = schoolId ? (schoolMap.get(String(schoolId)) || null) : null;
  const importedFromSchool = studentRow.imported_from_school_id
    ? (schoolMap.get(String(studentRow.imported_from_school_id)) || null)
    : null;
  const shaped = shapeUnifiedStudent({ commonRow: studentRow, academicRow: studentRow, feeRow: studentRow }).merged;
  const belongsToCurrentSchool = Boolean(schoolId && String(studentRow.school_id || '') === String(schoolId));

  return { found: true, studentRow, shaped, sourceSchool, targetSchool, importedFromSchool, belongsToCurrentSchool };
}

/**
 * Looks up a student by PEN specifically for the "Send to Dropbox" workflow.
 * Verifies whether the student currently belongs to the requesting school and is not already in Dropbox.
 */
async function lookupStudentForSendToDropbox(supabase, { pen, schoolId } = {}) {
  const { found, shaped, sourceSchool, belongsToCurrentSchool } = await findStudentOwnershipByPen(supabase, { pen, schoolId });

  if (!found) {
    return {
      found: false,
      belongsToCurrentSchool: false,
      alreadyInDropbox: false,
      canSendToDropbox: false,
      blockReason: 'No student found with this PEN.',
      student: null,
      school: null,
    };
  }

  const statusNorm = String(shaped.enrollment_status || 'active').toLowerCase();
  const alreadyInDropbox = statusNorm === 'dropbox';
  const eligibleStatuses = ['active', 'inactive', 'not_progressed', 'prev_session'];
  const canSendToDropbox = belongsToCurrentSchool && !alreadyInDropbox && eligibleStatuses.includes(statusNorm);

  let blockReason = '';
  if (!belongsToCurrentSchool) {
    blockReason = `This student currently belongs to ${sourceSchool?.name || 'another school'}. A school can send a student to Dropbox only if the student is currently studying in that school.`;
  } else if (alreadyInDropbox) {
    blockReason = 'This student is already in Dropbox.';
  } else if (!eligibleStatuses.includes(statusNorm)) {
    blockReason = `Students with '${statusNorm}' status cannot be sent to Dropbox.`;
  }

  return {
    found: true,
    belongsToCurrentSchool,
    alreadyInDropbox,
    canSendToDropbox,
    blockReason,
    student: shaped,
    school: sourceSchool,
  };
}

/**
 * Moves a currently enrolled student of the requesting school into the Dropbox after validating
 * all required leaving/TC/attendance/reason metadata.
 */
async function markStudentDropbox(supabase, studentId, {
  schoolId,
  leavingType = '',
  academicYear = '',
  lastClass = '',
  leavingDate = '',
  tcIssueDate = '',
  daysAttended = null,
  reason = '',
  actor = null,
} = {}) {
  if (!schoolId) {
    const err = new Error('School ID is required to send a student to Dropbox');
    err.status = 403;
    throw err;
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('students')
    .select('id, school_id, student_name, enrollment_status')
    .eq('id', studentId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  if (String(existing.school_id || '') !== String(schoolId)) {
    const err = new Error('A school can send a student to Dropbox only if the student is currently enrolled in that school.');
    err.status = 403;
    throw err;
  }
  if (String(existing.enrollment_status || '').toLowerCase() === 'dropbox') {
    const err = new Error('This student is already placed in Dropbox.');
    err.status = 409;
    throw err;
  }

  const cleanType = String(leavingType || '').trim().toLowerCase();
  if (!['left_with_tc', 'left_dropout'].includes(cleanType)) {
    const err = new Error('Please select whether the student Left School With TC or Left School (Dropout).');
    err.status = 400;
    throw err;
  }

  const cleanYear = String(academicYear || '').trim();
  const cleanClass = String(lastClass || '').trim();
  const cleanLeavingDate = canonicalIsoDate(leavingDate);
  const cleanTcDate = canonicalIsoDate(tcIssueDate);
  const cleanReason = String(reason || '').trim();

  if (!cleanYear || !cleanClass || !cleanLeavingDate || !cleanReason) {
    const err = new Error('Academic Year Last Studied, Class Last Studied, Actual Date of Leaving, and Reason are required.');
    err.status = 400;
    throw err;
  }
  if (cleanType === 'left_with_tc' && !cleanTcDate) {
    const err = new Error('Date of Issue of Transfer Certificate (TC) is required when Left School With TC is selected.');
    err.status = 400;
    throw err;
  }

  let parsedDays = null;
  if (daysAttended !== null && daysAttended !== undefined && String(daysAttended).trim() !== '') {
    const num = Number(daysAttended);
    if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
      const err = new Error('Days attended must be a valid non-negative whole number.');
      err.status = 400;
      throw err;
    }
    parsedDays = num;
  }

  const nowIso = new Date().toISOString();
  const updated = await updateCentralStudent(
    supabase,
    studentId,
    {
      enrollment_status: 'dropbox',
      dropbox_reason: cleanReason,
      dropbox_marked_at: nowIso,
      dropbox_leaving_type: cleanType,
      dropbox_academic_year: cleanYear,
      dropbox_last_class: cleanClass,
      dropbox_leaving_date: cleanLeavingDate,
      dropbox_tc_issue_date: cleanType === 'left_with_tc' ? cleanTcDate : null,
      dropbox_days_attended: parsedDays,
    },
    { schoolId, actor }
  );

  await recordStudentAuditLog(supabase, {
    schoolId,
    studentId,
    domain: 'common',
    action: 'sent_to_dropbox',
    changedFields: [
      'enrollment_status',
      'dropbox_leaving_type',
      'dropbox_academic_year',
      'dropbox_last_class',
      'dropbox_leaving_date',
      'dropbox_tc_issue_date',
      'dropbox_days_attended',
      'dropbox_reason',
    ],
    oldValues: { enrollment_status: existing.enrollment_status },
    newValues: {
      enrollment_status: 'dropbox',
      dropbox_leaving_type: cleanType,
      dropbox_academic_year: cleanYear,
      dropbox_last_class: cleanClass,
      dropbox_leaving_date: cleanLeavingDate,
      dropbox_tc_issue_date: cleanType === 'left_with_tc' ? cleanTcDate : null,
      dropbox_days_attended: parsedDays,
      dropbox_reason: cleanReason,
    },
    actor,
  });

  return updated;
}

const VALID_INACTIVE_REASONS = new Set(['Duplicate Entry', 'Wrong Entry', 'Due to Death']);

/**
 * Looks up a student by PEN for the "Inactivate Student Module (With PEN)" workflow.
 */
async function lookupStudentForInactivate(supabase, { pen, schoolId } = {}) {
  const { found, shaped, sourceSchool, importedFromSchool, belongsToCurrentSchool } = await findStudentOwnershipByPen(supabase, {
    pen,
    schoolId,
  });

  if (!found) {
    return {
      found: false,
      belongsToCurrentSchool: false,
      alreadyInactive: false,
      canInactivate: false,
      blockReason: 'No student found with this PEN.',
      student: null,
      school: null,
      previousSchooling: null,
    };
  }

  const statusNorm = String(shaped.enrollment_status || 'active').toLowerCase();
  const alreadyInactive = statusNorm === 'inactive';
  const isDropbox = statusNorm === 'dropbox';
  const canInactivate = belongsToCurrentSchool && !alreadyInactive && !isDropbox && ['active', 'not_progressed', 'prev_session'].includes(statusNorm);

  let blockReason = '';
  if (!belongsToCurrentSchool) {
    blockReason = `This student currently belongs to ${sourceSchool?.name || 'another school'}. Only a student enrolled in your school can be inactivated here.`;
  } else if (alreadyInactive) {
    blockReason = 'This student is already marked as inactive.';
  } else if (isDropbox) {
    blockReason = 'Dropboxed students cannot be inactivated directly.';
  }

  const previousSchooling = {
    school_name: shaped.imported_from_school_name || importedFromSchool?.name || shaped.previous_school || sourceSchool?.name || null,
    udise_code: shaped.imported_from_udise_code || importedFromSchool?.udise_code || sourceSchool?.udise_code || null,
  };

  return {
    found: true,
    belongsToCurrentSchool,
    alreadyInactive,
    canInactivate,
    blockReason,
    student: shaped,
    school: sourceSchool,
    previousSchooling,
  };
}

/**
 * Marks an enrolled student as inactive with mandatory UDISE+ reason (and verified Duplicate PEN if Duplicate Entry).
 */
async function inactivateStudentByRule(supabase, studentId, {
  schoolId,
  reason = '',
  duplicatePen = '',
  remarks = '',
  actor = null,
} = {}) {
  if (!schoolId) {
    const err = new Error('School ID is required to mark a student inactive');
    err.status = 403;
    throw err;
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('students')
    .select('id, school_id, student_name, pen_number, enrollment_status')
    .eq('id', studentId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }
  if (String(existing.school_id || '') !== String(schoolId)) {
    const err = new Error('A school can mark a student inactive only if the student is currently enrolled in that school.');
    err.status = 403;
    throw err;
  }

  const curStatus = String(existing.enrollment_status || 'active').toLowerCase();
  if (curStatus === 'inactive') {
    const err = new Error('Student is already marked as inactive.');
    err.status = 409;
    throw err;
  }
  if (curStatus === 'dropbox') {
    const err = new Error('Students in Dropbox cannot be marked as inactive directly.');
    err.status = 400;
    throw err;
  }

  const cleanReason = String(reason || '').trim();
  if (!VALID_INACTIVE_REASONS.has(cleanReason)) {
    const err = new Error('Please select a valid reason: Duplicate Entry, Wrong Entry, or Due to Death.');
    err.status = 400;
    throw err;
  }

  let cleanDupPen = null;
  if (cleanReason === 'Duplicate Entry') {
    cleanDupPen = String(duplicatePen || '').trim();
    if (!cleanDupPen) {
      const err = new Error('Enter PEN with Duplicate is required when Duplicate Entry is selected.');
      err.status = 400;
      throw err;
    }

    const { data: dupMatches } = await supabase
      .from('students')
      .select('id, pen_number, enrollment_status')
      .ilike('pen_number', cleanDupPen);
    const otherActiveMatch = (dupMatches || []).find(
      (s) =>
        String(s.id) !== String(studentId) &&
        String(s.pen_number || '').trim().toUpperCase() === cleanDupPen.toUpperCase() &&
        String(s.enrollment_status || '').toLowerCase() !== 'inactive'
    );
    if (existing.pen_number && cleanDupPen.toUpperCase() === String(existing.pen_number).trim().toUpperCase() && !otherActiveMatch) {
      const err = new Error("Duplicate PEN cannot be the same as the student's own PEN.");
      err.status = 400;
      throw err;
    }
    if (!otherActiveMatch) {
      const err = new Error('No active or valid student record found matching the entered Duplicate PEN.');
      err.status = 400;
      throw err;
    }
  }

  const schoolMap = await fetchSchoolMetadataMap(supabase, [schoolId]);
  const ownerSchool = schoolMap.get(String(schoolId)) || null;
  const markedBy = ownerSchool?.udise_code || actor?.email || actor?.name || 'Admin';
  const nowIso = new Date().toISOString();
  const cleanRemarks = String(remarks || '').trim() || null;

  const updated = await updateCentralStudent(
    supabase,
    studentId,
    {
      enrollment_status: 'inactive',
      inactive_reason: cleanReason,
      inactive_duplicate_pen: cleanDupPen,
      inactive_remarks: cleanRemarks,
      inactive_marked_at: nowIso,
      inactive_marked_by: markedBy,
    },
    { schoolId, actor }
  );

  await recordStudentAuditLog(supabase, {
    schoolId,
    studentId,
    domain: 'common',
    action: 'inactivated',
    changedFields: ['enrollment_status', 'inactive_reason', 'inactive_duplicate_pen', 'inactive_remarks'],
    oldValues: { enrollment_status: existing.enrollment_status },
    newValues: {
      enrollment_status: 'inactive',
      inactive_reason: cleanReason,
      inactive_duplicate_pen: cleanDupPen,
      inactive_remarks: cleanRemarks,
    },
    actor,
  });

  return updated;
}

/**
 * Lists students belonging to the requesting school who do NOT yet have a PEN
 * (used by Inactivate Student Module (Without PEN)).
 */
async function listStudentsWithoutPenForInactivate(supabase, {
  schoolId,
  grade = '',
  section = '',
  search = '',
} = {}) {
  if (!schoolId) {
    const err = new Error('School ID is required');
    err.status = 403;
    throw err;
  }

  const dirRows = await queryDirectoryWithFallback(supabase, (table) => {
    let q = supabase
      .from(table)
      .select('*')
      .in('enrollment_status', ['active', 'not_progressed', 'prev_session']);
    q = applySchoolScope(q, schoolId);
    if (grade && String(grade).trim()) {
      const equivalents = getEquivalentClasses(grade);
      q = q.in('grade', equivalents.length ? equivalents : [String(grade).trim()]);
    }
    if (search && String(search).trim()) {
      const term = String(search).trim();
      q = q.or(`student_name.ilike.%${term}%,father_name.ilike.%${term}%,mother_name.ilike.%${term}%,admission_id.ilike.%${term}%`);
    }
    return q.order('student_name', { ascending: true });
  });

  const cleanSection = String(section || '').trim().toUpperCase();
  const withoutPen = (dirRows || [])
    .map((r) => shapeUnifiedStudent({ commonRow: r, academicRow: r, feeRow: r }).merged)
    .filter((stu) => {
      const penVal = String(stu.pen_number || '').trim().toUpperCase();
      if (penVal && penVal !== 'NA' && penVal !== 'N/A' && penVal !== '-') return false;
      if (cleanSection) {
        const stuSec = String(stu.section || 'A').trim().toUpperCase();
        if (stuSec !== cleanSection) return false;
      }
      return true;
    });

  const schoolMap = await fetchSchoolMetadataMap(supabase, [schoolId]);
  const ownerSchool = schoolMap.get(String(schoolId)) || null;
  const enriched = withoutPen.map((s) => ({
    ...s,
    udise_code: ownerSchool?.udise_code || '',
    school_name: ownerSchool?.name || '',
  }));

  return {
    school: ownerSchool,
    students: enriched,
  };
}

const normalizePenToken = (val) => {
  const clean = String(val || '').trim().toUpperCase();
  if (!clean || clean === 'NA' || clean === 'N/A' || clean === '-') return '';
  return clean;
};

const normalizeAadhaarToken = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  if (digits.length < 8 || /^0+$/.test(digits)) return '';
  return digits;
};

const normalizeIdentityToken = (val) => {
  const clean = String(val || '').toUpperCase().replace(/[._,]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || ['NA', 'N/A', 'NONE', '-', 'NULL'].includes(clean)) return '';
  return clean;
};

/**
 * Scans students belonging to the requesting school (and cross-school active PEN conflicts)
 * to detect potential duplicate entries across PEN, AADHAAR, and Name/Parents/DOB.
 */
async function findDuplicateStudentRecords(supabase, {
  schoolId,
  matchType = 'all',
  search = '',
  includeInactive = false,
} = {}) {
  if (!schoolId) {
    const err = new Error('School ID is required to scan duplicate records');
    err.status = 403;
    throw err;
  }

  const allowInactive = includeInactive === true || String(includeInactive).toLowerCase() === 'true';
  const statusList = allowInactive
    ? ['active', 'not_progressed', 'prev_session', 'inactive']
    : ['active', 'not_progressed', 'prev_session'];

  const dirRows = await queryDirectoryWithFallback(supabase, (table) => {
    let q = supabase
      .from(table)
      .select('*')
      .in('enrollment_status', statusList);
    q = applySchoolScope(q, schoolId);
    return q.order('student_name', { ascending: true });
  });

  const students = (dirRows || []).map(
    (r) => shapeUnifiedStudent({ commonRow: r, academicRow: r, feeRow: r }).merged
  );

  // Batch check active PENs across other schools in the centralized directory
  const rawPenLookupSet = new Set();
  students.forEach((s) => {
    const norm = normalizePenToken(s.pen_number);
    if (norm) {
      rawPenLookupSet.add(String(s.pen_number).trim());
      rawPenLookupSet.add(norm);
    }
  });

  const crossSchoolConflictMap = new Map();
  const conflictSchoolIds = [schoolId];
  const penCandidates = Array.from(rawPenLookupSet);
  for (let i = 0; i < penCandidates.length; i += 150) {
    const batch = penCandidates.slice(i, i + 150);
    const otherRows = await queryDirectoryWithFallback(supabase, (table) =>
      supabase
        .from(table)
        .select('id, school_id, pen_number, grade, section, enrollment_status')
        .in('pen_number', batch)
        .in('enrollment_status', ['active', 'not_progressed', 'prev_session'])
    );
    (otherRows || []).forEach((other) => {
      if (!other.school_id || String(other.school_id) === String(schoolId)) return;
      const penKey = normalizePenToken(other.pen_number);
      if (!penKey) return;
      conflictSchoolIds.push(other.school_id);
      if (!crossSchoolConflictMap.has(penKey)) crossSchoolConflictMap.set(penKey, []);
      crossSchoolConflictMap.get(penKey).push(other);
    });
  }

  const schoolMap = await fetchSchoolMetadataMap(supabase, conflictSchoolIds);
  const ownerSchool = schoolMap.get(String(schoolId)) || null;

  // Disjoint-set Union-Find across intra-school records
  const parent = students.map((_, idx) => idx);
  const findRoot = (idx) => {
    let cur = idx;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]];
      cur = parent[cur];
    }
    return cur;
  };
  const edgeReasons = [];
  const addLink = (a, b, type, label) => {
    edgeReasons.push({ a, b, type, label });
    const ra = findRoot(a);
    const rb = findRoot(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const buckets = {
    pen: new Map(),
    aadhaar: new Map(),
    nfd: new Map(),
    nmd: new Map(),
    nfm: new Map(),
    nfc: new Map(),
  };

  const pushBucket = (map, key, idx) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(idx);
  };

  const metaByIdx = students.map((stu, idx) => {
    const pen = normalizePenToken(stu.pen_number);
    const aadhaar = normalizeAadhaarToken(stu.aadhar_number);
    const name = normalizeIdentityToken(stu.student_name);
    const father = normalizeIdentityToken(stu.father_name);
    const mother = normalizeIdentityToken(stu.mother_name);
    const dob = canonicalIsoDate(stu.date_of_birth) || '';
    const gradeCode = normalizeClassCode(stu.grade) || '';

    pushBucket(buckets.pen, pen, idx);
    pushBucket(buckets.aadhaar, aadhaar, idx);
    if (name && father && dob) pushBucket(buckets.nfd, `${name}|${father}|${dob}`, idx);
    if (name && mother && dob) pushBucket(buckets.nmd, `${name}|${mother}|${dob}`, idx);
    if (name && father && mother) pushBucket(buckets.nfm, `${name}|${father}|${mother}`, idx);
    if (name && father && gradeCode) pushBucket(buckets.nfc, `${name}|${father}|${gradeCode}`, idx);

    return { pen, aadhaar, name, father, mother, dob, gradeCode };
  });

  const linkBucket = (map, type, label, guardFn = null) => {
    for (const indices of map.values()) {
      if (indices.length < 2) continue;
      for (let i = 0; i < indices.length; i += 1) {
        for (let j = i + 1; j < indices.length; j += 1) {
          const idxA = indices[i];
          const idxB = indices[j];
          if (!guardFn || guardFn(metaByIdx[idxA], metaByIdx[idxB])) {
            addLink(idxA, idxB, type, label);
          }
        }
      }
    }
  };

  linkBucket(buckets.pen, 'pen', 'Duplicate PEN');
  linkBucket(buckets.aadhaar, 'aadhaar', 'Duplicate AADHAAR');
  linkBucket(buckets.nfd, 'identity', 'Matching Name, Father & DOB');
  linkBucket(buckets.nmd, 'identity', 'Matching Name, Mother & DOB');
  linkBucket(buckets.nfm, 'identity', 'Matching Name & Parents', (a, b) => !a.dob || !b.dob || a.dob === b.dob);
  linkBucket(
    buckets.nfc,
    'identity',
    'Matching Name, Father & Class',
    (a, b) => (!a.dob || !b.dob) && (!a.dob || !b.dob || a.dob === b.dob)
  );

  // Assemble connected components
  const compMap = new Map();
  students.forEach((stu, idx) => {
    const root = findRoot(idx);
    if (!compMap.has(root)) {
      compMap.set(root, {
        indices: [],
        matchTypes: new Set(),
        matchLabels: new Set(),
      });
    }
    compMap.get(root).indices.push(idx);
  });

  edgeReasons.forEach(({ a, type, label }) => {
    const comp = compMap.get(findRoot(a));
    if (comp) {
      comp.matchTypes.add(type);
      comp.matchLabels.add(label);
    }
  });

  const rawGroups = [];
  for (const comp of compMap.values()) {
    const conflictsForGroup = [];
    const seenConflictIds = new Set();
    comp.indices.forEach((idx) => {
      const penKey = metaByIdx[idx].pen;
      if (!penKey) return;
      const hits = crossSchoolConflictMap.get(penKey) || [];
      hits.forEach((hit) => {
        if (seenConflictIds.has(String(hit.id))) return;
        seenConflictIds.add(String(hit.id));
        const sch = schoolMap.get(String(hit.school_id)) || null;
        conflictsForGroup.push({
          student_id: hit.id,
          school_id: hit.school_id,
          school_name: sch?.name || 'Other School',
          udise_code: sch?.udise_code || '',
          state: sch?.state || '',
          district: sch?.district || '',
          pen_number: hit.pen_number,
          grade: hit.grade || null,
          section: hit.section || 'A',
          enrollment_status: hit.enrollment_status || 'active',
        });
      });
    });

    const hasIntraDuplicate = comp.indices.length >= 2;
    const hasCrossConflict = conflictsForGroup.length > 0;
    if (!hasIntraDuplicate && !hasCrossConflict) continue;

    if (hasCrossConflict) {
      comp.matchTypes.add('pen');
      comp.matchTypes.add('cross_school_pen');
      comp.matchLabels.add('Active PEN in Another School');
    }

    const members = comp.indices.map((idx) => students[idx]);
    members.sort((a, b) => {
      const aActive = String(a.enrollment_status || '').toLowerCase() !== 'inactive' ? 0 : 1;
      const bActive = String(b.enrollment_status || '').toLowerCase() !== 'inactive' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const aHasPen = normalizePenToken(a.pen_number) ? 0 : 1;
      const bHasPen = normalizePenToken(b.pen_number) ? 0 : 1;
      if (aHasPen !== bHasPen) return aHasPen - bHasPen;
      return String(a.student_name || '').localeCompare(String(b.student_name || ''));
    });

    const matchTypes = Array.from(comp.matchTypes);
    const matchLabels = Array.from(comp.matchLabels);
    const preferredKeep = members.find(
      (m) => String(m.enrollment_status || '').toLowerCase() !== 'inactive' && normalizePenToken(m.pen_number)
    ) || members.find((m) => normalizePenToken(m.pen_number)) || null;
    const suggestedKeepPen = preferredKeep ? String(preferredKeep.pen_number).trim() : '';

    rawGroups.push({
      matchTypes,
      matchLabels,
      suggestedKeepPen,
      crossSchoolConflicts: conflictsForGroup,
      memberCount: members.length,
      members,
    });
  }

  rawGroups.sort((a, b) =>
    String(a.members[0]?.student_name || '').localeCompare(String(b.members[0]?.student_name || ''))
  );

  const numberedGroups = rawGroups.map((grp, idx) => {
    const groupIndex = idx + 1;
    const groupKey = `DUP-${String(groupIndex).padStart(3, '0')}`;
    const records = grp.members.map((stu) => ({
      ...stu,
      udise_code: ownerSchool?.udise_code || '',
      school_name: ownerSchool?.name || '',
      group_key: groupKey,
      group_index: groupIndex,
      match_types: grp.matchTypes,
      match_labels: grp.matchLabels,
      suggested_keep_pen: grp.suggestedKeepPen,
      cross_school_conflicts: grp.crossSchoolConflicts,
    }));
    return {
      groupIndex,
      groupKey,
      matchTypes: grp.matchTypes,
      matchLabels: grp.matchLabels,
      suggestedKeepPen: grp.suggestedKeepPen,
      crossSchoolConflicts: grp.crossSchoolConflicts,
      memberCount: records.length,
      records,
    };
  });

  const countsByType = {
    all: numberedGroups.length,
    pen: numberedGroups.filter((g) => g.matchTypes.includes('pen')).length,
    aadhaar: numberedGroups.filter((g) => g.matchTypes.includes('aadhaar')).length,
    identity: numberedGroups.filter((g) => g.matchTypes.includes('identity')).length,
  };

  const cleanType = String(matchType || 'all').trim().toLowerCase();
  const typeFiltered = cleanType !== 'all'
    ? numberedGroups.filter((g) => {
        if (cleanType === 'pen') return g.matchTypes.includes('pen') || g.matchTypes.includes('cross_school_pen');
        return g.matchTypes.includes(cleanType);
      })
    : numberedGroups;

  const cleanSearch = String(search || '').trim().toLowerCase();
  const finalGroups = cleanSearch
    ? typeFiltered.filter((g) => {
        const hay = [
          g.groupKey,
          ...g.matchLabels,
          ...g.crossSchoolConflicts.flatMap((c) => [c.school_name, c.udise_code, c.pen_number]),
          ...g.records.flatMap((r) => [
            r.student_name,
            r.pen_number,
            r.father_name,
            r.mother_name,
            r.aadhar_number,
            r.grade,
            r.section,
            r.admission_id,
          ]),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(cleanSearch);
      })
    : typeFiltered;

  const flatRecords = finalGroups.flatMap((g) => g.records);

  return {
    school: ownerSchool,
    totalGroups: finalGroups.length,
    totalDuplicateRecords: flatRecords.length,
    countsByType,
    groups: finalGroups,
    records: flatRecords,
  };
}

const isCentralOrgNameOrState = (val) =>
  /\bkv\b|jnv|navy|iaf|kendriya|navodaya|air force/i.test(String(val || ''));

const resolveNextEligibleClass = (grade) => {
  const code = normalizeClassCode(grade);
  if (!code) return grade || null;
  if (PROMOTE_CLASS_MAP[code]) return PROMOTE_CLASS_MAP[code];
  if (code.startsWith('XI-')) {
    const suffix = code.split('-')[1];
    return `XII-${suffix.charAt(0).toUpperCase()}${suffix.slice(1).toLowerCase()}`;
  }
  return grade || null;
};

/**
 * Lists schools available for the Dropbox Student List UDISE / State-District-Block picker.
 */
async function listDropboxSchoolsForFilter(supabase, { state = '', district = '', block = '', udiseCode = '' } = {}) {
  let res = await supabase
    .from('schools')
    .select('id, name, udise_code, state, district, block, email, phone, address');
  if (res.error && isMissingRelationError(res.error)) {
    res = await supabase.from('schools').select('id, name, udise_code, state, address');
  }
  if (res.error) throw res.error;

  const cleanState = normalizeStateName(state);
  const cleanDist = normalizeStateName(district);
  const cleanBlock = normalizeStateName(block);
  const cleanUdise = String(udiseCode || '').replace(/\s+/g, '').trim();

  const schools = (res.data || []).filter((s) => {
    if (cleanUdise) {
      const code = String(s.udise_code || '').trim();
      if (code !== cleanUdise && !code.includes(cleanUdise)) return false;
    }
    if (cleanState) {
      if (isCentralOrgNameOrState(cleanState)) {
        if (!isCentralOrgNameOrState(s.name) && !isCentralOrgNameOrState(s.state)) return false;
      } else if (normalizeStateName(s.state) !== cleanState) {
        return false;
      }
    }
    if (cleanDist && normalizeStateName(s.district) !== cleanDist) return false;
    if (cleanBlock && normalizeStateName(s.block) !== cleanBlock) return false;
    return true;
  });

  schools.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  return schools;
}

/**
 * Lists dropboxed students for the Dropbox Student List card, supporting UDISE Code, Source School, or global/own-school scope.
 */
async function listDropboxStudentsForModule(supabase, {
  schoolId,
  search = '',
  grade = '',
  scope = 'school',
  udiseCode = '',
  sourceSchoolId = '',
} = {}) {
  const cleanUdise = String(udiseCode || '').replace(/\s+/g, '').trim();
  const cleanSourceId = String(sourceSchoolId || '').trim();

  let matchedSchoolIds = null;
  let matchedSchool = null;
  if (cleanUdise) {
    const matchingSchools = await listDropboxSchoolsForFilter(supabase, { udiseCode: cleanUdise });
    if (matchingSchools.length === 0) {
      return [];
    }
    matchedSchoolIds = matchingSchools.map((s) => s.id);
    matchedSchool = matchingSchools[0];
  } else if (cleanSourceId) {
    matchedSchoolIds = [cleanSourceId];
    const map = await fetchSchoolMetadataMap(supabase, [cleanSourceId]);
    matchedSchool = map.get(cleanSourceId) || null;
  }

  const dirRows = await queryDirectoryWithFallback(supabase, (table) => {
    let q = supabase.from(table).select('*').eq('enrollment_status', 'dropbox');
    if (matchedSchoolIds) {
      q = q.in('school_id', matchedSchoolIds);
    } else if (scope !== 'global') {
      q = applySchoolScope(q, schoolId);
    }
    if (search && String(search).trim()) {
      const term = String(search).trim();
      q = q.or(`student_name.ilike.%${term}%,pen_number.ilike.%${term}%,father_name.ilike.%${term}%,admission_id.ilike.%${term}%`);
    }
    if (grade && String(grade).trim()) {
      const equivalents = getEquivalentClasses(grade);
      q = q.in('grade', equivalents.length ? equivalents : [String(grade).trim()]);
    }
    return q.order('updated_at', { ascending: false });
  });

  const rows = (dirRows || []).map((r) => shapeUnifiedStudent({ commonRow: r, academicRow: r, feeRow: r }).merged);
  const allSchoolIds = rows.map((r) => r.school_id).concat(schoolId ? [schoolId] : []);
  const schoolMap = await fetchSchoolMetadataMap(supabase, allSchoolIds);
  const mySchool = schoolId ? (schoolMap.get(String(schoolId)) || null) : null;

  return rows.map((r) => {
    const sch = (r.school_id ? schoolMap.get(String(r.school_id)) : null) || matchedSchool;
    const isSameSchool = Boolean(schoolId && String(r.school_id || '') === String(schoolId));
    const isSameState = checkSameStateSchools(sch, mySchool) && !isCentralOrgNameOrState(sch?.name) && !isCentralOrgNameOrState(sch?.state);
    const importScopeHint = isSameSchool ? 'dropbox_restore' : (isSameState ? 'within_state' : 'outside_state');
    return {
      ...r,
      school_name: sch?.name || null,
      school_state: sch?.state || null,
      school_district: sch?.district || null,
      school_block: sch?.block || null,
      school_udise_code: sch?.udise_code || null,
      eligible_class: resolveNextEligibleClass(r.grade),
      eligible_to_import: true,
      import_scope_hint: importScopeHint,
    };
  });
}

/**
 * Summarizes imported students for a school ("View Summary" under Import Within State / Module).
 */
async function getImportSummaryReport(supabase, { schoolId, scope = 'all' } = {}) {
  const dirRows = await queryDirectoryWithFallback(supabase, (table) => {
    let q = supabase.from(table).select('*');
    q = applySchoolScope(q, schoolId);
    return q.order('updated_at', { ascending: false });
  });

  const allImported = (dirRows || [])
    .map((r) => shapeUnifiedStudent({ commonRow: r, academicRow: r, feeRow: r }).merged)
    .filter((r) => Boolean(r.import_scope));

  const countsByScope = {
    within_state: 0,
    outside_state: 0,
    dropbox_restore: 0,
    tentative_admission: 0,
  };
  allImported.forEach((r) => {
    if (countsByScope[r.import_scope] !== undefined) {
      countsByScope[r.import_scope] += 1;
    }
  });

  const cleanScope = String(scope || 'all').trim();
  const filtered = cleanScope !== 'all'
    ? allImported.filter((r) => r.import_scope === cleanScope)
    : allImported;

  filtered.sort((a, b) => String(b.imported_at || b.updated_at || '').localeCompare(String(a.imported_at || a.updated_at || '')));

  return {
    totalImported: allImported.length,
    countsByScope,
    records: filtered,
  };
}

/**
 * Lists un-enrolled / pending admission applications as the UDISE+ "Tentative List" for the school.
 */
async function listTentativeAdmissionsForSchool(supabase, { schoolId, search = '', grade = '' } = {}) {
  let query = supabase
    .from('admissions')
    .select('*')
    .in('status', ['pending', 'under_review', 'accepted']);
  query = applySchoolScope(query, schoolId);
  if (search && String(search).trim()) {
    const term = String(search).trim();
    query = query.or(`student_name.ilike.%${term}%,reference_number.ilike.%${term}%,pen_number.ilike.%${term}%,contact_number.ilike.%${term}%`);
  }

  const { data: rows, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;

  const candidates = rows || [];
  const refs = candidates.map((a) => a.reference_number).filter(Boolean);
  let enrolledSet = new Set();
  if (refs.length > 0) {
    let stuQ = supabase.from('students').select('admission_id').in('admission_id', refs);
    stuQ = applySchoolScope(stuQ, schoolId);
    const enrolled = await safeOptionalQuery(stuQ, []);
    enrolledSet = new Set((enrolled || []).map((s) => s.admission_id));
  }

  const normGradeFilter = normalizeClassCode(grade);
  return candidates.filter((a) => {
    if (a.reference_number && enrolledSet.has(a.reference_number)) return false;
    if (normGradeFilter && normalizeClassCode(a.grade_applied) !== normGradeFilter) return false;
    return true;
  });
}

/**
 * Enrolls a Tentative Admission candidate directly into the Centralized 3-Part Student Database.
 */
async function admitTentativeStudent(supabase, admissionId, {
  schoolId,
  grade = '',
  section = 'A',
  academicSession = DEFAULT_ACADEMIC_SESSION,
  admissionDate = null,
  penNumber = '',
  actor = null,
} = {}) {
  if (!schoolId) {
    const err = new Error('School ID required to enroll tentative admission');
    err.status = 403;
    throw err;
  }

  let admQuery = supabase.from('admissions').select('*').eq('id', admissionId);
  admQuery = applySchoolScope(admQuery, schoolId);
  const { data: admission, error: admErr } = await admQuery.maybeSingle();
  if (admErr) throw admErr;
  if (!admission) {
    const err = new Error('Tentative admission record not found');
    err.status = 404;
    throw err;
  }

  if (admission.reference_number) {
    const { data: existingStu } = await supabase
      .from('students')
      .select('id')
      .eq('school_id', schoolId)
      .eq('admission_id', admission.reference_number)
      .maybeSingle();
    if (existingStu) {
      const err = new Error('This student is already enrolled in your Student Directory');
      err.status = 409;
      throw err;
    }
  }

  const targetGrade = String(grade || admission.grade_applied || '').trim();
  if (!targetGrade) {
    const err = new Error('Class / Grade is required to enroll from Tentative List');
    err.status = 400;
    throw err;
  }

  const crypto = require('crypto');
  const bcrypt = require('bcryptjs');
  const tempPassword = crypto.randomBytes(4).toString('hex').toLowerCase();
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(tempPassword, salt);
  const nowIso = new Date().toISOString();

  const created = await createCentralStudent(
    supabase,
    {
      student_name: admission.student_name,
      date_of_birth: canonicalIsoDate(admission.date_of_birth),
      gender: admission.gender,
      blood_group: admission.blood_group,
      religion: admission.religion,
      caste: admission.caste,
      father_name: admission.father_name,
      mother_name: admission.mother_name,
      guardian_name: admission.guardian_name || admission.father_name || admission.mother_name,
      contact_number: admission.contact_number,
      email: admission.email,
      address: admission.address,
      admission_id: admission.reference_number,
      pen_number: String(penNumber || admission.pen_number || '').trim() || null,
      aadhar_number: admission.aadhar_number,
      stream: admission.stream,
      mil_subject: admission.mil,
      elective_subject: admission.elective,
      selected_subjects: Array.isArray(admission.selected_subjects) ? admission.selected_subjects : [],
      photo_url: admission.student_photo || null,
      grade: targetGrade,
      section: String(section || 'A').trim(),
      academic_session: academicSession || DEFAULT_ACADEMIC_SESSION,
      admission_date: admissionDate || nowIso.slice(0, 10),
      previous_school: admission.previous_school || null,
      import_scope: 'tentative_admission',
      imported_from_school_name: admission.previous_school || null,
      imported_at: nowIso,
      enrollment_status: 'active',
      password: hashedPassword,
    },
    { schoolId, actor }
  );

  await safeOptionalQuery(
    supabase
      .from('admissions')
      .update({
        status: 'accepted',
        status_date: nowIso.slice(0, 10),
        status_remark: 'Enrolled via Import Module Tentative List',
      })
      .eq('id', admissionId)
      .eq('school_id', schoolId),
    null
  );

  return { student: created.merged || created, tempPassword, admission };
}

/**
 * Deletes a student from master Common Student DB (cascading cleanly to Academic & Fee parts).
 */
async function deleteCentralStudent(supabase, studentId, { schoolId, actor = null } = {}) {
  let checkQuery = supabase.from('students').select('id, school_id, student_name, admission_id').eq('id', studentId);
  checkQuery = applySchoolScope(checkQuery, schoolId);
  const { data: existing, error: fetchError } = await checkQuery.maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) return null;

  await recordStudentAuditLog(supabase, {
    schoolId: existing.school_id,
    studentId,
    domain: 'general',
    action: 'deleted',
    changedFields: ['deleted'],
    oldValues: { student_name: existing.student_name, admission_id: existing.admission_id },
    newValues: {},
    actor,
  });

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
  listStudentsForClass,
  findCentralStudentByIdentifier,
  checkAadhaarAvailability,
  lookupActiveStudentByPen,
  updateStudentNameByRule,
  searchDropboxForImport,
  lookupPenByAadhaarForImport,
  importCentralStudentByTransfer,
  createOutsideStateImportedStudent,
  lookupStudentForSendToDropbox,
  markStudentDropbox,
  lookupStudentForInactivate,
  listStudentsWithoutPenForInactivate,
  findDuplicateStudentRecords,
  inactivateStudentByRule,
  listDropboxSchoolsForFilter,
  listDropboxStudentsForModule,
  getImportSummaryReport,
  listTentativeAdmissionsForSchool,
  admitTentativeStudent,
  computeCentralStudentStats,
  getCentralStudentById,
  getStudentAuditLogs,
  recordStudentAuditLog,
  createCentralStudent,
  bulkCreateCentralStudents,
  updateCentralStudent,
  updateCentralStudentFeeState,
  syncCentralStudentFeeSummary,
  issueCentralReadmissionCampaign,
  promoteAcademicSession,
  deleteCentralStudent,
  isMissingRelationError,
};
