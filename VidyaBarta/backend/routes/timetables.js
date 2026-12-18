const express = require('express');
const router = express.Router();
const { protect, protectAnyStaff } = require('../middleware/auth');
const supabase = require('../config/supabase');
const { generateSchoolTimetable, isMatchingClass, normalizeClassName } = require('../services/timetableGenerator');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');
const { BREAK_CONFIG_MARKER_CLASS, readBreakConfig, writeBreakConfig } = require('../utils/timetableBreakConfig');

// Helper to resolve school_id from request or defaults
const resolveSchoolId = async (req) => {
  let school_id = await resolveSchoolIdFromAuth(req, supabase);
  if (!school_id) {
    // Default to Holy Name High School if nothing else resolved
    const { data: holyName } = await supabase.from('schools').select('id').ilike('name', '%Holy Name%').limit(1).maybeSingle();
    if (holyName?.id) school_id = holyName.id;
    else {
      const { data: firstSchool } = await supabase.from('schools').select('id').limit(1).maybeSingle();
      if (firstSchool) school_id = firstSchool.id;
    }
  }
  return school_id;
};

// @desc    Get saved Recess / Tiffin break configuration for the school
// @route   GET /api/timetables/break-config
// @access  Private (Admin / Staff)
router.get('/break-config', protectAnyStaff, async (req, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const breakConfig = await readBreakConfig(supabase, schoolId);
    res.json({ breakConfig });
  } catch (err) {
    console.error('Error loading break config:', err);
    res.status(500).json({ message: 'Failed to load break configuration' });
  }
});

// @desc    Update Recess / Tiffin break configuration for the school
// @route   PUT /api/timetables/break-config
// @access  Private (Admin)
router.put('/break-config', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const breakConfig = await writeBreakConfig(supabase, schoolId, req.body?.breakConfig || req.body);
    res.json({ breakConfig });
  } catch (err) {
    console.error('Error saving break config:', err);
    res.status(500).json({ message: 'Failed to save break configuration' });
  }
});

// @desc    Get all timetables for the school (used for clash detection and overview)
// @route   GET /api/timetables/all
// @access  Private
router.get('/all', protect, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('class_timetable')
      .select('*')
      .neq('class_level', BREAK_CONFIG_MARKER_CLASS)
      .order('day_of_week', { ascending: true })
      .order('period_number', { ascending: true });
      
    if (error) throw error;
    res.json((data || []).filter((r) => r.class_level !== BREAK_CONFIG_MARKER_CLASS));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server Error' });
  }
});

// @desc    Get timetable for a specific class & section
// @route   GET /api/timetables/:class_level/:section
// @access  Private
router.get('/:class_level/:section', protect, async (req, res) => {
  try {
    const { data: allTimetables, error } = await supabase
      .from('class_timetable')
      .select('*')
      .order('day_of_week', { ascending: true })
      .order('period_number', { ascending: true });
      
    if (error) throw error;
    
    const targetClass = req.params.class_level;
    const targetSec = String(req.params.section || '').trim().toUpperCase();

    const filtered = (allTimetables || []).filter(t => 
      isMatchingClass(t.class_level, targetClass) &&
      String(t.section || '').trim().toUpperCase() === targetSec
    );

    res.json(filtered);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server Error' });
  }
});

// @desc    Save/Update timetable entries
// @route   POST /api/timetables
// @access  Private (Admin)
router.post('/', protect, async (req, res) => {
  try {
    const { class_level, section, entries, breakConfig } = req.body; 
    
    // 1. Validate max 6 classes per day for each teacher across all classes in the school
    if (entries && entries.length > 0) {
      const { data: allTimetables, error: fetchErr } = await supabase
        .from('class_timetable')
        .select('id, day_of_week, period_number, staff_id, subject, class_level, section');

      if (fetchErr) throw fetchErr;

      // Filter out entries belonging to the class and section being updated (fuzzy match) or internal config rows
      const otherEntries = (allTimetables || []).filter(t => 
        t.class_level !== BREAK_CONFIG_MARKER_CLASS &&
        !(isMatchingClass(t.class_level, class_level) && String(t.section || '').trim().toUpperCase() === String(section).trim().toUpperCase())
      );

      // Track distinct slots per teacher per day in other classes
      const dailySlots = {}; // key: `${staff_id}_${day_of_week}` => Set of slot strings
      otherEntries.forEach(t => {
        if (t.staff_id && t.subject && !t.subject.toLowerCase().includes('recess') && !t.subject.toLowerCase().includes('break')) {
          const key = `${t.staff_id}_${t.day_of_week}`;
          if (!dailySlots[key]) dailySlots[key] = new Set();
          dailySlots[key].add(`${t.class_level}_${t.section}_${t.period_number}`);
        }
      });

      // Add incoming slots
      entries.forEach(e => {
        if (e.staff_id && e.subject && !e.subject.toLowerCase().includes('recess') && !e.subject.toLowerCase().includes('break')) {
          const key = `${e.staff_id}_${e.day_of_week}`;
          if (!dailySlots[key]) dailySlots[key] = new Set();
          dailySlots[key].add(`${class_level}_${section}_${e.period_number}`);
        }
      });

      // Check for duplicate teacher assignment in the same slot within incoming entries
      const slotTeacherSet = new Set();
      for (const e of entries) {
        if (e.staff_id && e.day_of_week && e.period_number) {
          const slotKey = `${e.day_of_week}_${e.period_number}_${e.staff_id}`;
          if (slotTeacherSet.has(slotKey)) {
            return res.status(400).json({
              message: `Validation Error: The same teacher cannot be assigned twice for Period ${e.period_number} on ${e.day_of_week}.`
            });
          }
          slotTeacherSet.add(slotKey);
        }
      }

      // Check double-booking clash with other classes for that day & period
      for (const e of entries) {
        if (e.staff_id && e.day_of_week && e.period_number) {
          const clash = otherEntries.find(t => 
            t.day_of_week === e.day_of_week &&
            t.period_number === e.period_number &&
            t.staff_id === e.staff_id
          );
          if (clash) {
            const { data: teacher } = await supabase
              .from('staff')
              .select('name')
              .eq('id', e.staff_id)
              .maybeSingle();
            const teacherName = teacher?.name || 'Staff member';
            return res.status(400).json({
              message: `Schedule Conflict: Teacher "${teacherName}" is already scheduled in Class ${clash.class_level}-${clash.section} at Period ${e.period_number} on ${e.day_of_week}.`
            });
          }
        }
      }

      // Check if any teacher exceeds 6 classes on any single day
      for (const [key, slots] of Object.entries(dailySlots)) {
        if (slots.size > 6) {
          const [staff_id, day_of_week] = key.split('_');
          const { data: teacher } = await supabase
            .from('staff')
            .select('name')
            .eq('id', staff_id)
            .maybeSingle();

          const teacherName = teacher?.name || 'Staff member';
          return res.status(400).json({
            message: `Validation Error: Teacher "${teacherName}" has ${slots.size} classes assigned on ${day_of_week}. A teacher cannot have more than 6 classes in a single day.`
          });
        }
      }
    }

    // 2. Delete existing entries for this class level and section (clean all aliases)
    const { data: existingRows } = await supabase
      .from('class_timetable')
      .select('id, class_level, section');
    const idsToDelete = (existingRows || [])
      .filter(r => isMatchingClass(r.class_level, class_level) && String(r.section || '').trim().toUpperCase() === String(section).trim().toUpperCase())
      .map(r => r.id);

    if (idsToDelete.length > 0) {
      for (let i = 0; i < idsToDelete.length; i += 500) {
        await supabase.from('class_timetable').delete().in('id', idsToDelete.slice(i, i + 500));
      }
    }
      
    if (entries && entries.length > 0) {
      const insertData = entries.map(e => ({
        class_level,
        section,
        day_of_week: e.day_of_week,
        period_number: e.period_number,
        subject: e.subject || null,
        staff_id: e.staff_id || null,
        start_time: e.start_time || null,
        end_time: e.end_time || null,
        is_published: e.is_published !== false
      }));
      
      const { data, error } = await supabase
        .from('class_timetable')
        .insert(insertData)
        .select();
        
      if (error) throw error;
      if (breakConfig) {
        const schoolId = await resolveSchoolId(req);
        await writeBreakConfig(supabase, schoolId, breakConfig);
      }
      res.status(201).json(data);
    } else {
      if (breakConfig) {
        const schoolId = await resolveSchoolId(req);
        await writeBreakConfig(supabase, schoolId, breakConfig);
      }
      res.json([]);
    }
  } catch (err) {
    console.error('Error saving timetable:', err);
    res.status(500).json({ message: err.message || 'Server Error' });
  }
});

// @desc    Automatic Timetable Generation (Preview or Direct Save)
// @route   POST /api/timetables/auto-generate
// @access  Private (Admin)
router.post('/auto-generate', protect, async (req, res) => {
  try {
    const { 
      school_id, 
      targetClassLevels, 
      weekdayPeriods = 7, 
      saturdayPeriods = 5,
      tiffinBreakAfterPeriod = 4,
      startTime = '09:00',
      endTime = '14:00',
      periodDuration = 40,
      breakDuration = 30,
      save = false,
      is_published = true
    } = req.body;

    const resolvedSchoolId = await resolveSchoolId(req);

    const generationResult = await generateSchoolTimetable({
      supabase,
      school_id: resolvedSchoolId,
      targetClassLevels,
      weekdayPeriods: parseInt(weekdayPeriods) || 7,
      saturdayPeriods: parseInt(saturdayPeriods) || 5,
      tiffinBreakAfterPeriod: parseInt(tiffinBreakAfterPeriod) || 4,
      startTime,
      endTime,
      periodDuration: parseInt(periodDuration) || 40,
      breakDuration: parseInt(breakDuration) || 30,
      is_published: is_published !== false
    });

    if (save && generationResult.timetables && generationResult.timetables.length > 0) {
      const classesToUpdate = Array.from(new Set(generationResult.timetables.map(e => e.class_level)));
      
      const { data: existingRows } = await supabase.from('class_timetable').select('id, class_level');
      const idsToDelete = (existingRows || [])
        .filter(r => classesToUpdate.some(cls => isMatchingClass(r.class_level, cls)))
        .map(r => r.id);

      if (idsToDelete.length > 0) {
        for (let i = 0; i < idsToDelete.length; i += 500) {
          await supabase.from('class_timetable').delete().in('id', idsToDelete.slice(i, i + 500));
        }
      }

      const chunkSize = 500;
      for (let i = 0; i < generationResult.timetables.length; i += chunkSize) {
        const chunk = generationResult.timetables.slice(i, i + chunkSize);
        const { error: insertErr } = await supabase
          .from('class_timetable')
          .insert(chunk);
        if (insertErr) throw insertErr;
      }

      generationResult.saved = true;
    }

    res.json(generationResult);
  } catch (err) {
    console.error('Error during auto-generation:', err);
    res.status(500).json({ message: err.message || 'Auto-generation failed', error: err });
  }
});

// @desc    Apply and Save Auto-Generated Timetable to database
// @route   POST /api/timetables/auto-generate/apply
// @access  Private (Admin)
router.post('/auto-generate/apply', protect, async (req, res) => {
  try {
    const { entries, is_published = true } = req.body;
    if (!entries || entries.length === 0) {
      return res.status(400).json({ message: 'No timetable entries provided to apply.' });
    }

    const publishVal = is_published !== false;
    const formattedEntries = entries.map(e => ({
      class_level: e.class_level,
      section: e.section,
      day_of_week: e.day_of_week,
      period_number: e.period_number,
      subject: e.subject,
      staff_id: e.staff_id || null,
      start_time: e.start_time || null,
      end_time: e.end_time || null,
      is_published: publishVal
    }));

    const classesToUpdate = Array.from(new Set(formattedEntries.map(e => e.class_level)));
    const { data: existingRows } = await supabase.from('class_timetable').select('id, class_level');
    const idsToDelete = (existingRows || [])
      .filter(r => classesToUpdate.some(cls => isMatchingClass(r.class_level, cls)))
      .map(r => r.id);

    if (idsToDelete.length > 0) {
      for (let i = 0; i < idsToDelete.length; i += 500) {
        await supabase.from('class_timetable').delete().in('id', idsToDelete.slice(i, i + 500));
      }
    }

    const chunkSize = 500;
    for (let i = 0; i < formattedEntries.length; i += chunkSize) {
      const chunk = formattedEntries.slice(i, i + chunkSize);
      const { error: insertErr } = await supabase
        .from('class_timetable')
        .insert(chunk);
      if (insertErr) throw insertErr;
    }

    res.json({ 
      message: `Timetable applied and ${publishVal ? 'published' : 'saved as draft'} successfully!`, 
      count: formattedEntries.length,
      is_published: publishVal
    });
  } catch (err) {
    console.error('Error applying auto-generated timetable:', err);
    res.status(500).json({ message: err.message || 'Failed to apply timetable' });
  }
});

module.exports = router;
