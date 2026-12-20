const { BREAK_CONFIG_MARKER_CLASS } = require('../utils/timetableBreakConfig');

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const getDayOfWeekFromDate = (dateStr) => {
  const clean = String(dateStr || '').trim();
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (isNaN(parsed.getTime())) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  return DAY_NAMES[parsed.getUTCDay()];
};

const norm = (val) => String(val || '').trim().toLowerCase();

/**
 * Pure planner that finds uncovered timetable periods for approved leaves on a target date
 * and ranks free teachers by subject affinity and remaining daily workload.
 */
function computeDailySubstitutionPlan({
  dateStr,
  timetableRows = [],
  staffRows = [],
  approvedLeaves = [],
  existingSubstitutions = [],
  classAssignments = [],
}) {
  const dayOfWeek = getDayOfWeekFromDate(dateStr);
  const staffMap = new Map((staffRows || []).map((s) => [String(s.id), s]));

  // Map absent teachers whose approved leave spans dateStr
  const leaveByStaffId = new Map();
  (approvedLeaves || []).forEach((lv) => {
    if (String(lv.status || '').toLowerCase() !== 'approved') return;
    if (!lv.staff_id || !lv.start_date || !lv.end_date) return;
    if (String(lv.start_date) <= dateStr && String(lv.end_date) >= dateStr) {
      leaveByStaffId.set(String(lv.staff_id), lv);
    }
  });

  // Collect subject affinity per teacher from timetable + class_assignments
  const subjectsByStaff = new Map();
  const addSubjectForStaff = (staffId, subjectName) => {
    if (!staffId || !subjectName) return;
    const key = String(staffId);
    if (!subjectsByStaff.has(key)) subjectsByStaff.set(key, new Set());
    subjectsByStaff.get(key).add(norm(subjectName));
  };

  (timetableRows || []).forEach((entry) => {
    if (entry.class_level === BREAK_CONFIG_MARKER_CLASS) return;
    addSubjectForStaff(entry.staff_id, entry.subject);
  });

  (classAssignments || []).forEach((ca) => {
    if (ca.subject_teachers && typeof ca.subject_teachers === 'object') {
      Object.entries(ca.subject_teachers).forEach(([subjectName, teacherId]) => {
        if (Array.isArray(teacherId)) {
          teacherId.forEach((id) => addSubjectForStaff(id, subjectName));
        } else {
          addSubjectForStaff(teacherId, subjectName);
        }
      });
    }
  });

  const dayEntries = (timetableRows || []).filter(
    (entry) =>
      entry.class_level !== BREAK_CONFIG_MARKER_CLASS &&
      norm(entry.day_of_week) === norm(dayOfWeek)
  );

  // Track busy staff per period and daily teaching load
  const busyByPeriod = new Map();
  const dailyLoad = new Map();
  const markBusy = (periodNumber, staffId) => {
    if (!staffId || !periodNumber) return;
    const pKey = Number(periodNumber);
    const sKey = String(staffId);
    if (!busyByPeriod.has(pKey)) busyByPeriod.set(pKey, new Set());
    busyByPeriod.get(pKey).add(sKey);
    dailyLoad.set(sKey, (dailyLoad.get(sKey) || 0) + 1);
  };

  dayEntries.forEach((entry) => {
    if (entry.staff_id) {
      markBusy(entry.period_number, entry.staff_id);
    }
  });

  const activeSubs = (existingSubstitutions || []).filter(
    (sub) => String(sub.substitution_date) === dateStr && (sub.status || 'assigned') === 'assigned'
  );

  const subBySlotKey = new Map();
  activeSubs.forEach((sub) => {
    const slotKey = `${Number(sub.period_number)}|${norm(sub.class_level)}|${norm(sub.section || 'A')}`;
    subBySlotKey.set(slotKey, sub);
    if (sub.substitute_staff_id) {
      markBusy(sub.period_number, sub.substitute_staff_id);
    }
  });

  const affectedSlots = dayEntries
    .filter((entry) => entry.staff_id && leaveByStaffId.has(String(entry.staff_id)))
    .sort((a, b) => Number(a.period_number) - Number(b.period_number) || String(a.class_level).localeCompare(String(b.class_level)))
    .map((entry) => {
      const absentStaffId = String(entry.staff_id);
      const leave = leaveByStaffId.get(absentStaffId);
      const absentTeacher = staffMap.get(absentStaffId);
      const sec = entry.section || 'A';
      const slotKey = `${Number(entry.period_number)}|${norm(entry.class_level)}|${norm(sec)}`;
      const assigned = subBySlotKey.get(slotKey) || null;
      const busySet = busyByPeriod.get(Number(entry.period_number)) || new Set();
      const targetSubjectNorm = norm(entry.subject);

      const recommendedTeachers = (staffRows || [])
        .filter((candidate) => candidate.is_approved !== false)
        .filter((candidate) => {
          const cid = String(candidate.id);
          if (leaveByStaffId.has(cid)) return false; // Also on approved leave
          if (cid === absentStaffId) return false;
          if (assigned && String(assigned.substitute_staff_id) === cid) return true; // Keep currently assigned substitute visible
          return !busySet.has(cid);
        })
        .map((candidate) => {
          const cid = String(candidate.id);
          const roleText = `${candidate.role || ''} ${candidate.job_profile || ''}`.toLowerCase();
          const isTeachingRole = !roleText.includes('non-teaching') && (roleText.includes('teach') || roleText.includes('faculty') || !roleText);
          const teachesSubject = subjectsByStaff.get(cid)?.has(targetSubjectNorm) || false;
          const loadCount = dailyLoad.get(cid) || 0;
          return {
            id: candidate.id,
            name: candidate.name,
            role: candidate.role || 'Teacher',
            email: candidate.email || null,
            isSubjectMatch: teachesSubject,
            isTeachingRole,
            dailyLoad: loadCount,
          };
        })
        .sort((a, b) => {
          if (a.isSubjectMatch !== b.isSubjectMatch) return a.isSubjectMatch ? -1 : 1;
          if (a.isTeachingRole !== b.isTeachingRole) return a.isTeachingRole ? -1 : 1;
          if (a.dailyLoad !== b.dailyLoad) return a.dailyLoad - b.dailyLoad;
          return String(a.name || '').localeCompare(String(b.name || ''));
        });

      const subTeacher = assigned ? staffMap.get(String(assigned.substitute_staff_id)) : null;

      return {
        timetableEntryId: entry.id,
        substitutionDate: dateStr,
        dayOfWeek,
        periodNumber: Number(entry.period_number),
        startTime: entry.start_time || null,
        endTime: entry.end_time || null,
        classLevel: entry.class_level,
        section: sec,
        subject: entry.subject,
        absentStaffId: entry.staff_id,
        absentStaffName: absentTeacher?.name || 'Teacher',
        absentStaffEmail: absentTeacher?.email || null,
        leaveId: leave?.id || null,
        leaveType: leave?.leave_type || null,
        assignedSubstitution: assigned
          ? {
              ...assigned,
              substituteStaffName: subTeacher?.name || 'Substitute Teacher',
            }
          : null,
        recommendedTeachers,
      };
    });

  const teachersOnLeave = Array.from(leaveByStaffId.entries()).map(([sid, lv]) => {
    const st = staffMap.get(sid);
    return {
      staffId: sid,
      name: st?.name || lv.staff?.name || 'Staff',
      email: st?.email || lv.staff?.email || null,
      leaveId: lv.id,
      leaveType: lv.leave_type,
      startDate: lv.start_date,
      endDate: lv.end_date,
    };
  });

  const assignedCount = affectedSlots.filter((s) => Boolean(s.assignedSubstitution)).length;

  return {
    date: dateStr,
    dayOfWeek,
    summary: {
      teachersOnLeaveCount: teachersOnLeave.length,
      totalAffectedPeriods: affectedSlots.length,
      assignedProxies: assignedCount,
      uncoveredPeriods: affectedSlots.length - assignedCount,
    },
    teachersOnLeave,
    affectedSlots,
  };
}

async function fetchDailySubstitutionPlan(supabase, { dateStr, schoolId }) {
  const targetDate = String(dateStr || new Date().toISOString().split('T')[0]).trim();

  const [leavesRes, ttRes, staffRes, assignRes, subsRes] = await Promise.all([
    supabase
      .from('leave_applications')
      .select('*, staff:staff_id(id, name, email)')
      .eq('status', 'Approved')
      .lte('start_date', targetDate)
      .gte('end_date', targetDate),
    supabase
      .from('class_timetable')
      .select('*')
      .neq('class_level', BREAK_CONFIG_MARKER_CLASS),
    supabase
      .from('staff')
      .select('id, name, email, role, job_profile, is_approved')
      .order('name', { ascending: true }),
    schoolId
      ? supabase.from('class_assignments').select('class_name, section, subject_teachers').eq('school_id', schoolId)
      : supabase.from('class_assignments').select('class_name, section, subject_teachers'),
    supabase
      .from('teacher_substitutions')
      .select('*')
      .eq('substitution_date', targetDate)
      .eq('status', 'assigned'),
  ]);

  if (leavesRes.error) throw leavesRes.error;
  if (ttRes.error) throw ttRes.error;
  if (staffRes.error) throw staffRes.error;

  // Gracefully tolerate absent teacher_substitutions table before migration
  const subsData = subsRes.error && /relation|does not exist/i.test(subsRes.error.message || '')
    ? []
    : (subsRes.data || []);

  if (subsRes.error && !/relation|does not exist/i.test(subsRes.error.message || '')) {
    throw subsRes.error;
  }

  return computeDailySubstitutionPlan({
    dateStr: targetDate,
    timetableRows: ttRes.data || [],
    staffRows: staffRes.data || [],
    approvedLeaves: leavesRes.data || [],
    existingSubstitutions: subsData,
    classAssignments: assignRes.data || [],
  });
}

async function assignSubstitution(
  supabase,
  {
    schoolId,
    substitution_date,
    period_number,
    class_level,
    section = 'A',
    subject,
    absent_staff_id,
    substitute_staff_id,
    leave_id = null,
    notes = null,
    assigned_by = null,
  }
) {
  if (!substitution_date || !period_number || !class_level || !subject || !substitute_staff_id) {
    const err = new Error('substitution_date, period_number, class_level, subject, and substitute_staff_id are required');
    err.status = 400;
    throw err;
  }

  if (absent_staff_id && String(absent_staff_id) === String(substitute_staff_id)) {
    const err = new Error('Substitute teacher cannot be the same as the absent teacher');
    err.status = 400;
    throw err;
  }

  const dayOfWeek = getDayOfWeekFromDate(substitution_date);
  const periodNum = Number(period_number);

  // 1. Check regular timetable clash for the substitute teacher at that day + period
  const { data: regularClashes, error: ttErr } = await supabase
    .from('class_timetable')
    .select('id, day_of_week, class_level, section, subject')
    .eq('staff_id', substitute_staff_id)
    .eq('period_number', periodNum);
  if (ttErr) throw ttErr;

  const sameDayClash = (regularClashes || []).find((r) => norm(r.day_of_week) === norm(dayOfWeek));
  if (sameDayClash) {
    const err = new Error(
      `Substitute teacher already has a regular class (${sameDayClash.class_level}-${sameDayClash.section} ${sameDayClash.subject}) during Period ${periodNum} on ${dayOfWeek}`
    );
    err.status = 409;
    throw err;
  }

  // 2. Check existing proxy clash for same teacher on the same date + period (different class/section)
  const { data: proxyClashes, error: subErr } = await supabase
    .from('teacher_substitutions')
    .select('id, class_level, section, subject')
    .eq('substitution_date', substitution_date)
    .eq('period_number', periodNum)
    .eq('substitute_staff_id', substitute_staff_id)
    .eq('status', 'assigned');
  if (subErr) throw subErr;

  const otherProxyClash = (proxyClashes || []).find(
    (s) => !(norm(s.class_level) === norm(class_level) && norm(s.section || 'A') === norm(section || 'A'))
  );
  if (otherProxyClash) {
    const err = new Error(
      `Substitute teacher is already assigned a proxy in ${otherProxyClash.class_level}-${otherProxyClash.section} during Period ${periodNum}`
    );
    err.status = 409;
    throw err;
  }

  // 3. Cancel any previous assigned substitution for this exact slot before inserting new assignment
  const { data: slotExisting } = await supabase
    .from('teacher_substitutions')
    .select('id, class_level, section')
    .eq('substitution_date', substitution_date)
    .eq('period_number', periodNum)
    .eq('status', 'assigned');

  const matchingSlotIds = (slotExisting || [])
    .filter((s) => norm(s.class_level) === norm(class_level) && norm(s.section || 'A') === norm(section || 'A'))
    .map((s) => s.id);

  if (matchingSlotIds.length > 0) {
    await supabase
      .from('teacher_substitutions')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .in('id', matchingSlotIds);
  }

  const insertPayload = {
    school_id: schoolId || null,
    substitution_date,
    day_of_week: dayOfWeek,
    period_number: periodNum,
    class_level,
    section: section || 'A',
    subject,
    absent_staff_id: absent_staff_id || null,
    substitute_staff_id,
    leave_id: leave_id || null,
    status: 'assigned',
    notes: notes || null,
    assigned_by: /^[0-9a-f-]{36}$/i.test(String(assigned_by || '')) ? assigned_by : null,
  };

  const { data: created, error: insertErr } = await supabase
    .from('teacher_substitutions')
    .insert([insertPayload])
    .select()
    .single();

  if (insertErr) throw insertErr;
  return created;
}

module.exports = {
  getDayOfWeekFromDate,
  computeDailySubstitutionPlan,
  fetchDailySubstitutionPlan,
  assignSubstitution,
};
