const BREAK_CONFIG_MARKER_CLASS = '__BREAK_CONFIG__';

const DEFAULT_BREAK_CONFIG = {
  count: 1,
  break1: {
    afterPeriod: 4,
    label: 'Recess / Tiffin Break',
    start: '11:15',
    end: '11:45',
  },
  break2: {
    afterPeriod: 2,
    label: 'Short Break',
    start: '10:15',
    end: '10:30',
  },
};

function cloneDefaultBreakConfig() {
  return {
    count: DEFAULT_BREAK_CONFIG.count,
    break1: { ...DEFAULT_BREAK_CONFIG.break1 },
    break2: { ...DEFAULT_BREAK_CONFIG.break2 },
  };
}

function normalizeBreakSlot(slot, defaults) {
  const afterNum = Number.parseInt(slot?.afterPeriod, 10);
  return {
    afterPeriod: Number.isFinite(afterNum) && afterNum >= 1 ? afterNum : defaults.afterPeriod,
    label: typeof slot?.label === 'string' && slot.label.trim() ? slot.label.trim() : defaults.label,
    start: typeof slot?.start === 'string' ? slot.start.trim() : defaults.start,
    end: typeof slot?.end === 'string' ? slot.end.trim() : defaults.end,
  };
}

function normalizeBreakConfig(input) {
  if (!input || typeof input !== 'object') {
    return cloneDefaultBreakConfig();
  }
  const rawCount = Number.parseInt(input.count, 10);
  const count = [0, 1, 2].includes(rawCount) ? rawCount : DEFAULT_BREAK_CONFIG.count;
  return {
    count,
    break1: normalizeBreakSlot(input.break1, DEFAULT_BREAK_CONFIG.break1),
    break2: normalizeBreakSlot(input.break2, DEFAULT_BREAK_CONFIG.break2),
  };
}

function isMissingColumnError(err) {
  return Boolean(err && (err.code === '42703' || err.code === 'PGRST204'));
}

function buildSchoolSectionKey(schoolId) {
  return schoolId ? String(schoolId) : 'DEFAULT';
}

async function readBreakConfig(supabase, schoolId) {
  try {
    let settingsQuery = supabase.from('site_settings').select('timetable_break_config').limit(1);
    settingsQuery = schoolId ? settingsQuery.eq('school_id', schoolId) : settingsQuery.is('school_id', null);
    const { data, error } = await settingsQuery.maybeSingle();

    if (!error && data && data.timetable_break_config) {
      return normalizeBreakConfig(data.timetable_break_config);
    }

    if (error && !isMissingColumnError(error)) {
      console.error('Error reading timetable_break_config from site_settings:', error.message);
    }
  } catch (err) {
    console.error('Unexpected error reading site_settings break config:', err.message);
  }

  // Fallback when timetable_break_config column has not been added yet
  try {
    const sectionKey = buildSchoolSectionKey(schoolId);
    const { data: markerRows } = await supabase
      .from('class_timetable')
      .select('section, subject')
      .eq('class_level', BREAK_CONFIG_MARKER_CLASS);

    const exact = (markerRows || []).find((r) => String(r.section) === sectionKey);
    const generic = (markerRows || []).find((r) => String(r.section) === 'DEFAULT');
    const chosen = exact || generic;

    if (chosen?.subject) {
      return normalizeBreakConfig(JSON.parse(chosen.subject));
    }
  } catch (err) {
    console.error('Error reading fallback break config:', err.message);
  }

  return cloneDefaultBreakConfig();
}

async function writeBreakConfig(supabase, schoolId, inputConfig) {
  const normalized = normalizeBreakConfig(inputConfig);

  let savedToSiteSettings = false;
  try {
    let existingQuery = supabase.from('site_settings').select('id').limit(1);
    existingQuery = schoolId ? existingQuery.eq('school_id', schoolId) : existingQuery.is('school_id', null);
    const { data: existing, error: fetchErr } = await existingQuery.maybeSingle();

    if (!fetchErr) {
      if (existing?.id) {
        const { error: updateErr } = await supabase
          .from('site_settings')
          .update({ timetable_break_config: normalized })
          .eq('id', existing.id);

        if (!updateErr) {
          savedToSiteSettings = true;
        } else if (!isMissingColumnError(updateErr)) {
          throw updateErr;
        }
      } else {
        const { error: insertErr } = await supabase
          .from('site_settings')
          .insert([{ school_id: schoolId || null, timetable_break_config: normalized }]);

        if (!insertErr) {
          savedToSiteSettings = true;
        } else if (!isMissingColumnError(insertErr)) {
          // site_settings may require NOT NULL school_name on brand-new row; allow fallback below
          console.warn('Could not insert standalone site_settings row, using fallback store:', insertErr.message);
        }
      }
    } else if (!isMissingColumnError(fetchErr)) {
      throw fetchErr;
    }
  } catch (err) {
    if (!isMissingColumnError(err)) throw err;
  }

  if (!savedToSiteSettings) {
    const sectionKey = buildSchoolSectionKey(schoolId);
    const { data: existingMarkers } = await supabase
      .from('class_timetable')
      .select('id, section')
      .eq('class_level', BREAK_CONFIG_MARKER_CLASS);

    const idsToDelete = (existingMarkers || [])
      .filter((r) => String(r.section) === sectionKey)
      .map((r) => r.id);

    if (idsToDelete.length > 0) {
      await supabase.from('class_timetable').delete().in('id', idsToDelete);
    }

    const { error: fallbackInsertErr } = await supabase
      .from('class_timetable')
      .insert([{
        class_level: BREAK_CONFIG_MARKER_CLASS,
        section: sectionKey,
        day_of_week: 'CONFIG',
        period_number: 0,
        subject: JSON.stringify(normalized),
        staff_id: null,
        start_time: null,
        end_time: null,
        is_published: false,
      }]);

    if (fallbackInsertErr) throw fallbackInsertErr;
  }

  return normalized;
}

module.exports = {
  BREAK_CONFIG_MARKER_CLASS,
  DEFAULT_BREAK_CONFIG,
  normalizeBreakConfig,
  readBreakConfig,
  writeBreakConfig,
};
