import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { FaCalendarAlt, FaSpinner, FaSave, FaPlus, FaClock, FaTrash, FaExclamationTriangle, FaFilePdf, FaUpload, FaBolt, FaCoffee, FaUtensils } from 'react-icons/fa';
import { FiEdit2, FiX } from 'react-icons/fi';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { sortClasses } from '../utils/classOrder';
import AutoTimetableModal from './AutoTimetableModal';

const normalizeClassName = (clsStr) => {
  if (!clsStr) return '';
  let s = String(clsStr).trim().toUpperCase();
  s = s.replace(/^(CLASS|GRADE|STD|STANDARD)\s*[-:]?\s*/i, '').trim();
  const romanMap = {
    'I': '1', 'II': '2', 'III': '3', 'IV': '4', 'V': '5',
    'VI': '6', 'VII': '7', 'VIII': '8', 'IX': '9', 'X': '10',
    'XI': '11', 'XII': '12'
  };
  const hsMatch = s.match(/^(XI|XII|11|12)[\s\-_(]*(SCIENCE|SCI|COMMERCE|COM|ARTS)[\s\-_)]*/i);
  if (hsMatch) {
    const num = romanMap[hsMatch[1]] || hsMatch[1];
    const stream = hsMatch[2].startsWith('SCI') ? 'SCIENCE' : hsMatch[2].startsWith('COM') ? 'COM' : 'ARTS';
    return `${num}-${stream}`;
  }
  if (romanMap[s]) return romanMap[s];
  return s;
};

const parseClassLevel = (clsStr) => {
  if (!clsStr) return 5;
  let s = String(clsStr).trim().toUpperCase();
  if (s.includes('NURSERY') || s.includes('PPE')) return 0;
  if (s.includes('KG-I') || s.includes('LKG')) return 0.3;
  if (s.includes('KG-II') || s.includes('UKG')) return 0.6;
  s = s.replace(/^(CLASS|GRADE|STD|STANDARD)\s*[-:]?\s*/i, '').trim();

  if (s.startsWith('XII') || s.startsWith('12') || s.includes('12-')) return 12;
  if (s.startsWith('XI') || s.startsWith('11') || s.includes('11-')) return 11;
  if (s === 'X' || s.startsWith('X-') || s === '10' || s.startsWith('10-')) return 10;
  if (s === 'IX' || s.startsWith('IX-') || s === '9' || s.startsWith('9-')) return 9;
  if (s === 'VIII' || s.startsWith('VIII-') || s === '8' || s.startsWith('8-')) return 8;
  if (s === 'VII' || s.startsWith('VII-') || s === '7' || s.startsWith('7-')) return 7;
  if (s === 'VI' || s.startsWith('VI-') || s === '6' || s.startsWith('6-')) return 6;
  if (s === 'V' || s.startsWith('V-') || s === '5' || s.startsWith('5-')) return 5;
  if (s === 'IV' || s.startsWith('IV-') || s === '4' || s.startsWith('4-')) return 4;
  if (s === 'III' || s.startsWith('III-') || s === '3' || s.startsWith('3-')) return 3;
  if (s === 'II' || s.startsWith('II-') || s === '2' || s.startsWith('2-')) return 2;
  if (s === 'I' || s.startsWith('I-') || s === '1' || s.startsWith('1-')) return 1;

  const numMatch = s.match(/\b([1-9]|1[0-2])\b/);
  if (numMatch) return parseInt(numMatch[1], 10);
  return 5;
};

const isMatchingClass = (c1, c2) => {
  if (!c1 || !c2) return false;
  if (String(c1).trim().toLowerCase() === String(c2).trim().toLowerCase()) return true;
  const n1 = normalizeClassName(c1);
  const n2 = normalizeClassName(c2);
  if (n1 && n2 && n1 === n2) return true;
  const p1 = parseClassLevel(c1);
  const p2 = parseClassLevel(c2);
  if (p1 > 0 && p1 === p2) {
    if (p1 >= 11) {
      const s1 = String(c1).toUpperCase();
      const s2 = String(c2).toUpperCase();
      const stream1 = s1.includes('SCI') ? 'SCI' : s1.includes('COM') ? 'COM' : s1.includes('ART') ? 'ART' : '';
      const stream2 = s2.includes('SCI') ? 'SCI' : s2.includes('COM') ? 'COM' : s2.includes('ART') ? 'ART' : '';
      if (stream1 && stream2) return stream1 === stream2;
    }
    return true;
  }
  return false;
};

const TimetableManager = ({ apiUrl, token }) => {
  const [classesData, setClassesData] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allTimetables, setAllTimetables] = useState([]);
  const [classAssignments, setClassAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAutoModalOpen, setIsAutoModalOpen] = useState(false);

  // Modal State
  const [editingClass, setEditingClass] = useState(null);
  const [editingSection, setEditingSection] = useState('A');
  const [timetableData, setTimetableData] = useState([]);
  const [periodColumns, setPeriodColumns] = useState([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Recess / Tiffin Breaks Configuration (Supports 0, 1, or 2 breaks; synced via backend)
  const breakSaveTimerRef = useRef(null);
  const [breakConfig, setBreakConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('school_timetable_break_config');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore localStorage parse error
    }
    return {
      count: 1, // 0: No breaks, 1: 1 Break, 2: 2 Breaks
      break1: {
        afterPeriod: 4,
        label: 'Recess / Tiffin Break',
        start: '11:15',
        end: '11:45'
      },
      break2: {
        afterPeriod: 2,
        label: 'Short Break',
        start: '10:15',
        end: '10:30'
      }
    };
  });

  useEffect(() => {
    return () => {
      if (breakSaveTimerRef.current) clearTimeout(breakSaveTimerRef.current);
    };
  }, []);

  const persistBreakConfig = (configToSave) => {
    if (!token) return;
    if (breakSaveTimerRef.current) clearTimeout(breakSaveTimerRef.current);
    breakSaveTimerRef.current = setTimeout(() => {
      axios.put(
        `${apiUrl}/timetables/break-config`,
        { breakConfig: configToSave },
        { headers: { Authorization: `Bearer ${token}` } }
      ).catch((err) => console.error('Failed to sync break config:', err));
    }, 400);
  };

  const updateBreakConfig = (breakKey, field, value) => {
    setBreakConfig(prev => {
      let updated;
      if (breakKey === 'count') {
        updated = { ...prev, count: parseInt(value, 10) };
      } else {
        updated = {
          ...prev,
          [breakKey]: {
            ...prev[breakKey],
            [field]: field === 'afterPeriod' ? parseInt(value, 10) : value
          }
        };
      }
      try {
        localStorage.setItem('school_timetable_break_config', JSON.stringify(updated));
      } catch {
        // ignore localStorage write error
      }
      persistBreakConfig(updated);
      return updated;
    });
  };

  const getActiveBreaks = (maxPeriod) => {
    if (breakConfig.count === 0) return [];
    const list = [];
    if (breakConfig.break1 && breakConfig.break1.afterPeriod < maxPeriod) {
      list.push({ ...breakConfig.break1, id: 'break1', defaultLabel: 'Recess / Tiffin Break' });
    }
    if (breakConfig.count === 2 && breakConfig.break2 && breakConfig.break2.afterPeriod < maxPeriod) {
      list.push({ ...breakConfig.break2, id: 'break2', defaultLabel: 'Short Break' });
    }
    return list.sort((a, b) => a.afterPeriod - b.afterPeriod);
  };

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  useEffect(() => {
    fetchInitialData();
  }, [apiUrl, token]);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      const [classRes, staffRes, timeRes, assignRes, breakRes] = await Promise.all([
        axios.get(`${apiUrl}/subjects/mapping`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${apiUrl}/staff/admin/all-staff`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${apiUrl}/timetables/all`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${apiUrl}/assignments`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => ({ data: [] })),
        axios.get(`${apiUrl}/timetables/break-config`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
      ]);
      
      setClassesData(sortClasses(classRes.data || [], c => c.class_level));
      setTeachers(staffRes.data || []);
      setAllTimetables(timeRes.data || []);
      setClassAssignments(assignRes.data || []);
      if (breakRes?.data?.breakConfig) {
        setBreakConfig(breakRes.data.breakConfig);
        try {
          localStorage.setItem('school_timetable_break_config', JSON.stringify(breakRes.data.breakConfig));
        } catch {
          // ignore localStorage write error
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadTimetableForSection = (cls, targetSection, timetablesList = allTimetables) => {
    let effectiveSection = targetSection;
    if (effectiveSection === 'ALL') {
      const rawSecs = cls.sections ? cls.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'];
      effectiveSection = rawSecs[0] || 'A';
    }

    let entries = (timetablesList || []).filter(t => 
      isMatchingClass(t.class_level, cls.class_level) && 
      String(t.section || '').trim().toUpperCase() === String(effectiveSection).trim().toUpperCase()
    );

    // If no entries for this specific section, try matching any section for this class
    if (entries.length === 0) {
      entries = (timetablesList || []).filter(t => isMatchingClass(t.class_level, cls.class_level));
    }
    
    let maxPeriod = 7;
    const loadedPeriods = new Map();
    
    entries.forEach(e => {
      if (e.period_number > maxPeriod) maxPeriod = e.period_number;
      if (!loadedPeriods.has(e.period_number) && e.start_time) {
         loadedPeriods.set(e.period_number, { 
           start: e.start_time.substring(0,5), 
           end: e.end_time ? e.end_time.substring(0,5) : '' 
         });
      }
    });

    const cols = [];
    for (let i = 1; i <= maxPeriod; i++) {
      cols.push({
        period_number: i,
        start: loadedPeriods.get(i)?.start || '',
        end: loadedPeriods.get(i)?.end || ''
      });
    }
    setPeriodColumns(cols);

    const grid = [];
    days.forEach(day => {
      const row = { day };
      for (let i = 1; i <= maxPeriod; i++) {
        const periodEntries = entries.filter(e => e.day_of_week === day && e.period_number === i);
        if (periodEntries.length > 0) {
          row[`p${i}`] = {
            subject: periodEntries[0].subject || '',
            staff_id: periodEntries[0].staff_id || '',
            secondary_staff_id: (periodEntries[1] && periodEntries[1].staff_id) || ''
          };
        } else {
          row[`p${i}`] = { subject: '', staff_id: '', secondary_staff_id: '' };
        }
      }
      grid.push(row);
    });
    setTimetableData(grid);
  };

  const handleEditClick = (cls) => {
    setEditingClass(cls);
    const sections = cls.sections ? cls.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'];
    const initialSec = sections[0] || 'A';
    setEditingSection(initialSec);
    loadTimetableForSection(cls, initialSec, allTimetables);
  };

  const handleSectionChange = (e) => {
    const val = e.target.value;
    
    // If we were on a specific section, preserve current grid in allTimetables
    let updatedAll = allTimetables;
    if (editingClass && editingSection !== 'ALL') {
      const currentGridEntries = buildEntriesForSave(false, editingSection).map(entry => ({
        ...entry,
        class_level: editingClass.class_level,
        section: editingSection
      }));
      updatedAll = [
        ...allTimetables.filter(t => 
          !(isMatchingClass(t.class_level, editingClass.class_level) && String(t.section || '').trim().toUpperCase() === String(editingSection).trim().toUpperCase())
        ),
        ...currentGridEntries
      ];
      setAllTimetables(updatedAll);
    }

    setEditingSection(val);
    
    const secToLoad = val === 'ALL'
      ? (editingClass?.sections ? editingClass.sections.split(',').map(s => s.trim()).filter(Boolean)[0] || 'A' : 'A')
      : val;
    loadTimetableForSection(editingClass, secToLoad, updatedAll);
  };

  const addColumn = () => {
    const newPeriodNum = periodColumns.length + 1;
    setPeriodColumns([...periodColumns, { period_number: newPeriodNum, start: '', end: '' }]);
    
    const newGrid = timetableData.map(row => ({
      ...row,
      [`p${newPeriodNum}`]: { subject: '', staff_id: '', secondary_staff_id: '' }
    }));
    setTimetableData(newGrid);
  };

  const updateColumnTime = (idx, field, value) => {
    const newCols = [...periodColumns];
    newCols[idx][field] = value;
    setPeriodColumns(newCols);
  };

  const updateCell = (dayIndex, periodNum, field, value) => {
    const newGrid = [...timetableData];
    newGrid[dayIndex][`p${periodNum}`][field] = value;
    setTimetableData(newGrid);
  };

  // Helper to count teacher's classes on a specific day across all other classes and current grid
  const getTeacherDayClassCount = (staffId, day, excludePeriodNum = null) => {
    if (!staffId) return 0;
    const scheduledSlots = new Set();
    const currentSections = editingSection === 'ALL' 
      ? (editingClass?.sections ? editingClass.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'])
      : [editingSection];

    // 1. Count in other classes or other non-editing sections
    allTimetables.forEach(t => {
      if (t.day_of_week === day && t.staff_id === staffId && t.subject && !t.subject.toLowerCase().includes('recess') && !t.subject.toLowerCase().includes('break')) {
        const isCurrentClass = isMatchingClass(t.class_level, editingClass?.class_level) && currentSections.includes(t.section);
        if (!isCurrentClass) {
          scheduledSlots.add(`${t.class_level}_${t.section}_${t.day_of_week}_${t.period_number}`);
        }
      }
    });

    // 2. Count in current editing grid for this day
    const row = timetableData.find(r => r.day === day);
    if (row) {
      periodColumns.forEach(col => {
        if (excludePeriodNum !== null && col.period_number === excludePeriodNum) return;
        const cell = row[`p${col.period_number}`];
        if (cell && (cell.staff_id === staffId || cell.secondary_staff_id === staffId) && cell.subject && !cell.subject.toLowerCase().includes('recess') && !cell.subject.toLowerCase().includes('break')) {
          scheduledSlots.add(`current_${editingClass?.class_level}_${editingSection}_${day}_${col.period_number}`);
        }
      });
    }

    return scheduledSlots.size;
  };

  // Handle subject change with automatic teacher pre-selection from mapped assignments
  const handleSubjectChange = (dayIndex, periodNum, subject) => {
    const newGrid = [...timetableData];
    const currentCell = newGrid[dayIndex][`p${periodNum}`] || { subject: '', staff_id: '', secondary_staff_id: '' };

    if (!subject || subject.toLowerCase().includes('recess') || subject.toLowerCase().includes('break')) {
      newGrid[dayIndex][`p${periodNum}`] = { subject, staff_id: '', secondary_staff_id: '' };
      setTimetableData(newGrid);
      return;
    }

    let teacherToSet = currentCell.staff_id;
    let secondaryTeacherToSet = currentCell.secondary_staff_id;

    // If teacher not manually set yet, check if classAssignments has assigned teachers for this subject
    if (editingClass) {
      const clsName = editingClass.class_level;
      const targetSec = editingSection === 'ALL' ? 'A' : editingSection;
      const assignment = classAssignments.find(a => 
        isMatchingClass(a.class_name, clsName) && 
        (!a.section || a.section.toLowerCase() === targetSec.toLowerCase())
      );

      if (assignment && assignment.subject_teachers) {
        const sLower = subject.toLowerCase().trim();
        const parenMatch = subject.match(/^([^(]+)\s*\(([^)]+)\)$/);
        const dashMatch = subject.match(/^([^-]+)\s*-\s*(.+)$/);
        const parentName = parenMatch ? parenMatch[1].trim().toLowerCase() : (dashMatch ? dashMatch[1].trim().toLowerCase() : null);
        const partName = parenMatch ? parenMatch[2].trim().toLowerCase() : (dashMatch ? dashMatch[2].trim().toLowerCase() : null);

        const matched = assignment.subject_teachers.find(st => {
          if (!st.subject) return false;
          const stSub = st.subject.toLowerCase().trim();
          return stSub === sLower ||
                 (partName && stSub === partName) ||
                 (parentName && stSub === parentName) ||
                 sLower.includes(stSub);
        });
        if (matched) {
          const day = days[dayIndex];
          const allAssigned = Array.isArray(matched.teacher_ids) && matched.teacher_ids.length > 0
            ? matched.teacher_ids.filter(Boolean)
            : [matched.teacher_id, matched.secondary_teacher_id].filter(Boolean);

          if (!teacherToSet && allAssigned.length > 0) {
            const candidate = allAssigned.find(tid => getTeacherDayClassCount(tid, day, periodNum) < 6);
            if (candidate) {
              teacherToSet = candidate;
            }
          }
          if (!secondaryTeacherToSet && allAssigned.length > 1) {
            const secCandidate = allAssigned.find(tid => tid !== teacherToSet && getTeacherDayClassCount(tid, day, periodNum) < 6);
            if (secCandidate) {
              secondaryTeacherToSet = secCandidate;
            }
          }
        }
      }

      // Rule 9: Period 1 is always allotted to the section Class Teacher
      if (periodNum === 1 && !teacherToSet && assignment?.class_teacher_id) {
        const day = days[dayIndex];
        const teacherCount = getTeacherDayClassCount(assignment.class_teacher_id, day, periodNum);
        if (teacherCount < 6) {
          teacherToSet = assignment.class_teacher_id;
        }
      }
    }

    newGrid[dayIndex][`p${periodNum}`] = { 
      ...currentCell, 
      subject, 
      staff_id: teacherToSet || '', 
      secondary_staff_id: secondaryTeacherToSet || '' 
    };
    setTimetableData(newGrid);
  };

  const removeColumn = () => {
    if (periodColumns.length <= 1) return;
    const newCols = [...periodColumns];
    const removedPeriodNum = newCols.pop().period_number;
    setPeriodColumns(newCols);
    
    const newGrid = timetableData.map(row => {
      const newRow = { ...row };
      delete newRow[`p${removedPeriodNum}`];
      return newRow;
    });
    setTimetableData(newGrid);
  };

  const checkClashes = () => {
    const clashes = [];
    const currentSections = editingSection === 'ALL' 
      ? (editingClass.sections ? editingClass.sections.split(',') : ['A'])
      : [editingSection];

    timetableData.forEach(row => {
      periodColumns.forEach(col => {
        const cell = row[`p${col.period_number}`];
        if (!cell) return;

        // Check if both primary and secondary teachers are set to the exact same teacher
        if (cell.staff_id && cell.secondary_staff_id && cell.staff_id === cell.secondary_staff_id) {
          const teacherObj = teachers.find(t => t.id === cell.staff_id);
          clashes.push({
            type: 'duplicate_same_slot',
            day: row.day,
            period: col.period_number,
            staff_id: cell.staff_id,
            message: `Teacher "${teacherObj?.name || 'Staff'}" is selected as both Primary and Co-Teacher in Period ${col.period_number} on ${row.day}.`
          });
        }

        // Check double-booking clashes for both teachers
        const slotTeachers = [];
        if (cell.staff_id) slotTeachers.push({ id: cell.staff_id, role: 'Primary' });
        if (cell.secondary_staff_id && cell.secondary_staff_id !== cell.staff_id) {
          slotTeachers.push({ id: cell.secondary_staff_id, role: 'Co-Teacher' });
        }

        slotTeachers.forEach(({ id: teacherId, role }) => {
          currentSections.forEach(sec => {
            const clash = allTimetables.find(t => 
              t.day_of_week === row.day && 
              t.period_number === col.period_number && 
              t.staff_id === teacherId &&
              !(isMatchingClass(t.class_level, editingClass.class_level) && t.section === sec)
            );
            if (clash && !clashes.find(c => c.staff_id === teacherId && c.period === col.period_number && c.day === row.day)) {
              const teacherObj = teachers.find(t => t.id === teacherId);
              clashes.push({
                type: 'period_clash',
                day: row.day,
                period: col.period_number,
                staff_id: teacherId,
                message: `${role} Teacher "${teacherObj?.name || 'Staff'}" is already scheduled in Class ${clash.class_level} - ${clash.section} at Period ${col.period_number} on ${row.day}.`
              });
            }
          });
        });
      });
    });

    // 2. Check 6-classes-per-day maximum limit per teacher
    const checkedDaysTeachers = new Set();
    days.forEach(day => {
      teachers.forEach(teacher => {
        const pairKey = `${day}_${teacher.id}`;
        if (checkedDaysTeachers.has(pairKey)) return;
        checkedDaysTeachers.add(pairKey);

        const totalOnDay = getTeacherDayClassCount(teacher.id, day);
        if (totalOnDay > 6) {
          clashes.push({
            type: 'daily_limit',
            day,
            staff_id: teacher.id,
            count: totalOnDay,
            message: `Teacher "${teacher.name}" has ${totalOnDay} classes assigned on ${day}. A teacher cannot have more than 6 classes in a single day.`
          });
        }
      });
    });

    return clashes;
  };

  const buildEntriesForSave = (isPublished, targetSection = null) => {
    const effectiveSec = targetSection || editingSection;

    // If saving a specific section that is NOT currently displayed in timetableData,
    // pull its actual entries from allTimetables so sections retain their distinct schedules!
    if (editingClass && targetSection && editingSection !== 'ALL' && targetSection !== editingSection) {
      const sectionEntries = allTimetables.filter(t => 
        isMatchingClass(t.class_level, editingClass.class_level) && 
        String(t.section || '').trim().toUpperCase() === String(targetSection).trim().toUpperCase()
      );
      return sectionEntries.map(e => ({
        section: targetSection,
        day_of_week: e.day_of_week,
        period_number: e.period_number,
        subject: e.subject || null,
        staff_id: e.staff_id || null,
        start_time: e.start_time || null,
        end_time: e.end_time || null,
        is_published: isPublished
      }));
    }

    const entriesToSave = [];
    timetableData.forEach(row => {
      periodColumns.forEach(col => {
        const cell = row[`p${col.period_number}`];
        if (cell && (cell.subject || cell.staff_id || cell.secondary_staff_id)) {
          // Primary teacher entry
          if (cell.staff_id || (!cell.staff_id && !cell.secondary_staff_id)) {
            entriesToSave.push({
              section: effectiveSec,
              day_of_week: row.day,
              period_number: col.period_number,
              subject: cell.subject || null,
              staff_id: cell.staff_id || null,
              start_time: col.start ? `${col.start}:00` : null,
              end_time: col.end ? `${col.end}:00` : null,
              is_published: isPublished
            });
          }

          // Secondary teacher / co-teacher entry (if assigned and different from primary)
          if (cell.secondary_staff_id && cell.secondary_staff_id !== cell.staff_id) {
            entriesToSave.push({
              section: effectiveSec,
              day_of_week: row.day,
              period_number: col.period_number,
              subject: cell.subject || null,
              staff_id: cell.secondary_staff_id,
              start_time: col.start ? `${col.start}:00` : null,
              end_time: col.end ? `${col.end}:00` : null,
              is_published: isPublished
            });
          }
        }
      });
    });
    return entriesToSave;
  };

  const handleSave = async (isPublished) => {
    if (!editingClass) return;
    
    const clashes = checkClashes();
    if (clashes.length > 0) {
      const clashMessages = clashes.slice(0, 4).map(c => `• ${c.message}`).join('\n');
      const moreMsg = clashes.length > 4 ? `\n...and ${clashes.length - 4} more conflict(s).` : '';
      alert(`Cannot save! Schedule conflicts or daily limits detected:\n\n${clashMessages}${moreMsg}\n\nPlease resolve them before saving.`);
      return;
    }

    try {
      setSaving(true);
      
      const sectionsToSave = editingSection === 'ALL' 
        ? (editingClass.sections ? editingClass.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'])
        : [editingSection];

      if (breakSaveTimerRef.current) clearTimeout(breakSaveTimerRef.current);

      const promises = sectionsToSave.map((sec, idx) => {
        const entriesToSave = buildEntriesForSave(isPublished, sec);
        return axios.post(`${apiUrl}/timetables`, {
          class_level: editingClass.class_level,
          section: sec,
          entries: entriesToSave,
          ...(idx === 0 ? { breakConfig } : {})
        }, { headers: { Authorization: `Bearer ${token}` } });
      });

      await Promise.all(promises);
      
      alert(isPublished ? 'Timetable published successfully!' : 'Timetable saved as draft!');
      setEditingClass(null);
      fetchInitialData(); // Refresh allTimetables
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Failed to save timetable');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoFillCurrentClass = async () => {
    if (!editingClass) return;
    const saveDirectly = window.confirm(
      `Auto-fill schedule for Class ${editingClass.class_level} adhering to all 17 rules?\n\n` +
      `• Click OK to generate and save directly to the database.\n` +
      `• Click Cancel to load into the grid for preview first.`
    );

    try {
      setModalLoading(true);
      const res = await axios.post(`${apiUrl}/timetables/auto-generate`, {
        targetClassLevels: [editingClass.class_level],
        weekdayPeriods: 7,
        saturdayPeriods: 5,
        save: saveDirectly,
        is_published: true
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const generated = res.data?.timetables || [];
      if (generated.length > 0) {
        if (saveDirectly) {
          alert(`17-Rule Schedule generated and published directly to the database for Class ${editingClass.class_level} (${generated.length} periods)!`);
          fetchInitialData();
          setEditingClass(null);
          return;
        }

        // Preview mode: Update allTimetables state so switching sections or saving preserves the new data!
        setAllTimetables(prev => {
          const filtered = prev.filter(t => !isMatchingClass(t.class_level, editingClass.class_level));
          return [...filtered, ...generated];
        });

        const targetSec = editingSection === 'ALL' 
          ? (editingClass.sections ? editingClass.sections.split(',')[0].trim() : 'A')
          : editingSection;

        loadTimetableForSection(editingClass, targetSec, generated);
        alert(`17-Rule Schedule generated for Class ${editingClass.class_level} and loaded into the grid! Review and click Save.`);
      } else {
        alert('The schedule generator did not return any periods. Please verify teachers are registered in Staff.');
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Failed to auto-generate schedule for this class');
    } finally {
      setModalLoading(false);
    }
  };

  const generatePDF = (cls) => {
    const sections = cls.sections ? cls.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'];
    // For PDF generation, we generate for the first section if multiple, or prompt the user.
    // For simplicity, generate for sections[0]
    const targetSection = sections[0] || 'A';
    
    const clsTimetable = allTimetables.filter(t => isMatchingClass(t.class_level, cls.class_level) && t.section === targetSection);
    if (clsTimetable.length === 0) return alert(`No timetable data found for Class ${cls.class_level} - ${targetSection} to generate PDF.`);

    const doc = new jsPDF('landscape');
    doc.setFontSize(18);
    doc.text(`Class ${cls.class_level} - ${targetSection} Timetable`, 14, 20);
    
    let maxP = 1;
    clsTimetable.forEach(t => { if(t.period_number > maxP) maxP = t.period_number; });
    
    // Retrieve break configuration
    const activeBreaks = getActiveBreaks(maxP);
    const headRow = ['Day'];
    const breakColIndices = [];
    let currentIdx = 0;

    for (let i = 1; i <= maxP; i++) {
      headRow.push(`Period ${i}`);
      currentIdx++;
      const brk = activeBreaks.find(b => b.afterPeriod === i);
      if (brk) {
        const timeStr = brk.start && brk.end ? `\n(${brk.start} - ${brk.end})` : '';
        headRow.push(`${(brk.label || 'RECESS').toUpperCase()}${timeStr}`);
        currentIdx++;
        breakColIndices.push(currentIdx);
      }
    }

    const head = [headRow];
    const body = days.map(day => {
      const row = [day];
      for (let i = 1; i <= maxP; i++) {
        const periodEntries = clsTimetable.filter(t => t.day_of_week === day && t.period_number === i);
        if (periodEntries.length > 0) {
          const teacherNames = periodEntries
            .map(e => teachers.find(tchr => tchr.id === e.staff_id)?.name)
            .filter(Boolean)
            .join(' & ');
          const time = periodEntries[0].start_time ? `\n(${periodEntries[0].start_time.substring(0,5)} - ${periodEntries[0].end_time?.substring(0,5) || ''})` : '';
          row.push(`${periodEntries[0].subject || '-'}\n${teacherNames}${time}`);
        } else {
          row.push('-');
        }

        const brk = activeBreaks.find(b => b.afterPeriod === i);
        if (brk) {
          const timeStr = brk.start && brk.end ? `\n(${brk.start} - ${brk.end})` : '';
          row.push(`RECESS / BREAK${timeStr}`);
        }
      }
      return row;
    });

    const columnStyles = {};
    breakColIndices.forEach(idx => {
      columnStyles[idx] = { fillColor: [254, 243, 199], textColor: [146, 64, 14], fontStyle: 'bold' };
    });

    autoTable(doc, {
      head,
      body,
      startY: 30,
      styles: { fontSize: 8, halign: 'center', cellPadding: 3 },
      headStyles: { fillColor: [13, 148, 136] },
      columnStyles
    });

    doc.save(`Timetable_Class_${cls.class_level}_${targetSection}.pdf`);
  };

  const getAvailableSubjects = (cls) => {
    if (!cls) return [];
    const subjects = [];
    const normClass = String(cls.class_level || '').toUpperCase();
    const isHS = normClass.includes('XI') || normClass.includes('XII') || normClass.includes('11') || normClass.includes('12');

    const addSub = (s) => {
      const name = s.subjects?.name || s.name || '';
      if (!name) return;
      const isDivided = Boolean(s.is_divided || (s.parts && s.parts.length > 0));
      if (isDivided && s.parts && s.parts.length > 0) {
        s.parts.forEach(p => {
          const pName = (typeof p === 'string' ? p : p.name || '').trim();
          if (pName) {
            const formatted = pName.toUpperCase().includes(name.toUpperCase()) ? pName : `${name} (${pName})`;
            subjects.push(formatted);
          }
        });
      } else if (isHS && name.toUpperCase().includes('BIOL')) {
        subjects.push(`${name} (BOTANY)`);
        subjects.push(`${name} (ZOOLOGY)`);
      }
      subjects.push(name);
    };

    (cls.core_subjects || []).forEach(addSub);
    (cls.elective_groups || []).forEach(g => { (g.subjects || []).forEach(addSub); });

    const baselineSubjects = isHS
      ? ['ENGLISH', 'PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY (BOTANY)', 'BIOLOGY (ZOOLOGY)', 'COMPUTER SCIENCE', 'ACCOUNTANCY', 'BUSINESS STUDIES', 'ECONOMICS', 'POLITICAL SCIENCE', 'HISTORY', 'Games', 'Drill']
      : ['English', 'Mathematics', 'Science', 'EVS', 'Social Studies', 'Social Science', 'Hindi', 'Assamese', 'Computer', 'Art & Craft', 'Drawing & Music', 'Games', 'Drill', 'Moral Science', 'General Knowledge'];

    if (subjects.length === 0) {
      return baselineSubjects;
    }

    const extraActivities = isHS ? ['Games', 'Drill'] : ['Games', 'Drill', 'Moral Science', 'General Knowledge', 'Art & Craft', 'Drawing & Music'];
    extraActivities.forEach(act => {
      if (!subjects.includes(act)) subjects.push(act);
    });

    return [...new Set(subjects.filter(Boolean))];
  };

  const getClassStatus = (cls) => {
    const sections = cls.sections ? cls.sections.split(',').map(s => s.trim()).filter(Boolean) : ['A'];
    const clsTimetables = allTimetables.filter(t => isMatchingClass(t.class_level, cls.class_level) && sections.includes(t.section));
    
    if (clsTimetables.length === 0) return { label: 'Not Created', color: 'bg-gray-100 text-gray-500' };
    const isPublished = clsTimetables.some(t => t.is_published);
    return isPublished ? { label: 'Published', color: 'bg-emerald-100 text-emerald-600' } : { label: 'Draft', color: 'bg-amber-100 text-amber-600' };
  };

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 min-h-screen">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-teal-50 text-teal-600 rounded-xl">
            <FaCalendarAlt className="text-2xl" />
          </div>
          <div>
            <h2 className="text-3xl font-black text-gray-800">Class Timetables</h2>
            <p className="text-gray-500 text-xs mt-0.5">Manage and automatically generate weekly schedules with 17-rule compliance</p>
          </div>
        </div>

        <button 
          onClick={() => setIsAutoModalOpen(true)}
          className="inline-flex items-center gap-2 bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold px-5 py-3 rounded-xl hover:from-teal-700 hover:to-emerald-700 transition shadow-md shadow-teal-500/20 text-sm"
        >
          <FaBolt className="text-amber-300" />
          <span>Auto-Generate Timetable</span>
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center text-teal-600">
          <FaSpinner className="animate-spin text-4xl mx-auto mb-4" />
          <p className="font-medium text-gray-500">Loading configurations...</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200">
          <table className="w-full text-left">
            <thead className="bg-teal-50 text-teal-800 border-b border-gray-200">
              <tr>
                <th className="p-4 font-bold">#</th>
                <th className="p-4 font-bold">Class Level</th>
                <th className="p-4 font-bold">Sections</th>
                <th className="p-4 font-bold">Status</th>
                <th className="p-4 font-bold text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {classesData.length === 0 ? (
                <tr>
                  <td colSpan="5" className="p-8 text-center text-gray-400">No class configurations found. Please setup Class Subjects first.</td>
                </tr>
              ) : (
                classesData.map((cls, idx) => {
                  const status = getClassStatus(cls);
                  return (
                    <tr key={cls.id || idx} className="hover:bg-gray-50 transition-colors">
                      <td className="p-4 text-sm text-gray-600">{idx + 1}</td>
                      <td className="p-4 text-sm text-gray-800 font-bold">Class {cls.class_level}</td>
                      <td className="p-4 text-sm text-gray-600 font-medium">{cls.sections || 'A'}</td>
                      <td className="p-4 text-sm">
                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${status.color}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex justify-center gap-2">
                          <button 
                            onClick={() => handleEditClick(cls)}
                            className="text-teal-600 bg-teal-50 px-3 py-2 rounded-lg hover:bg-teal-100 font-medium text-sm inline-flex items-center gap-2"
                          >
                            <FiEdit2 size={16} /> Edit Timetable
                          </button>
                          {status.label !== 'Not Created' && (
                            <button 
                              onClick={() => generatePDF(cls)}
                              className="text-red-600 bg-red-50 px-3 py-2 rounded-lg hover:bg-red-100 font-medium text-sm inline-flex items-center gap-2"
                              title="Download PDF"
                            >
                              <FaFilePdf size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Editor Modal */}
      {editingClass && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-[95vw] max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-6 border-b border-gray-100 bg-gradient-to-r from-teal-50 to-emerald-50">
              <div className="flex items-center gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-gray-800">
                    Timetable: Class {editingClass.class_level}
                  </h2>
                  <p className="text-sm text-teal-600 mt-1">Configure subjects and teachers for each period.</p>
                </div>
                
                <div className="border-l-2 border-teal-200 pl-4 ml-2">
                  <label className="block text-xs font-bold text-teal-800 uppercase mb-1">Target Section</label>
                  <select 
                    value={editingSection} 
                    onChange={handleSectionChange}
                    className="p-2 border border-teal-200 bg-white rounded-lg text-sm font-bold text-gray-700 outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                  >
                    {editingClass.sections && editingClass.sections.split(',').length > 1 && (
                      <option value="ALL" className="font-bold text-teal-700">Apply to All Sections</option>
                    )}
                    {(editingClass.sections ? editingClass.sections.split(',') : ['A']).map(sec => (
                      <option key={sec} value={sec}>Section {sec}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleAutoFillCurrentClass}
                  disabled={modalLoading || saving}
                  className="bg-amber-50 border border-amber-300 text-amber-900 px-3.5 py-2.5 rounded-xl font-bold flex items-center gap-1.5 hover:bg-amber-100 disabled:opacity-50 transition shadow-xs text-xs"
                  title="Auto-fill this class schedule according to the 17 rules"
                >
                  <FaBolt className="text-amber-500" /> Auto-Fill Class
                </button>
                <button 
                  onClick={() => handleSave(false)}
                  disabled={saving || modalLoading}
                  className="bg-white border-2 border-teal-600 text-teal-700 px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-teal-50 disabled:opacity-50 transition-colors shadow-sm text-xs"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaSave />} Save as Draft
                </button>
                <button 
                  onClick={() => handleSave(true)}
                  disabled={saving || modalLoading}
                  className="bg-teal-600 text-white px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-teal-700 disabled:opacity-50 transition-colors shadow-sm text-xs"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaUpload />} Publish Timetable
                </button>
                <button onClick={() => setEditingClass(null)} className="p-2.5 hover:bg-gray-200 text-gray-500 rounded-xl transition-colors ml-1">
                  <FiX size={22} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-auto bg-gray-50 flex-1">
              {modalLoading ? (
                <div className="p-12 text-center text-teal-600">
                  <FaSpinner className="animate-spin text-4xl mx-auto mb-4" />
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Recess & Tiffin Break Settings Toolbar */}
                  <div className="bg-white rounded-xl border border-amber-200/90 shadow-2xs p-3.5 bg-gradient-to-r from-amber-50/70 via-orange-50/30 to-white">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center text-base shadow-2xs font-bold">
                          <FaUtensils />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-gray-800 text-sm">Recess & Tiffin Breaks Separator</h4>
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                              {breakConfig.count === 0 ? 'No Break' : breakConfig.count === 1 ? '1 Break Active' : '2 Breaks Active'}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Set up 1 or 2 visual tiffin/recess break spaces between teaching periods.
                          </p>
                        </div>
                      </div>

                      {/* Break Count Switcher */}
                      <div className="flex items-center bg-gray-100/90 p-1 rounded-xl border border-gray-200 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => updateBreakConfig('count', null, 0)}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                            breakConfig.count === 0 ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          No Break
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBreakConfig('count', null, 1)}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                            breakConfig.count === 1 ? 'bg-amber-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          <FaUtensils size={10} /> 1 Tiffin Break
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBreakConfig('count', null, 2)}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                            breakConfig.count === 2 ? 'bg-orange-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          <FaCoffee size={11} /> 2 Tiffin Breaks
                        </button>
                      </div>
                    </div>

                    {/* Active Break Controls */}
                    {breakConfig.count > 0 && (
                      <div className="mt-3 pt-3 border-t border-amber-200/60 grid grid-cols-1 md:grid-cols-2 gap-3 animate-fadeIn">
                        {/* Break 1 Configuration */}
                        <div className="bg-white/90 p-3 rounded-xl border border-amber-200 shadow-2xs">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-black text-amber-900 uppercase flex items-center gap-1.5">
                              <FaUtensils className="text-amber-600 text-[11px]" />
                              {breakConfig.count === 2 ? '1st Break (e.g. Short Break / Snack)' : 'Tiffin / Recess Break'}
                            </span>
                            <span className="text-[10px] text-amber-800 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                              After Period {breakConfig.break1.afterPeriod}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Position</label>
                              <select
                                value={breakConfig.break1.afterPeriod}
                                onChange={e => updateBreakConfig('break1', 'afterPeriod', e.target.value)}
                                className="w-full p-1.5 border border-gray-300 rounded-lg text-xs font-bold bg-white text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
                              >
                                {periodColumns.slice(0, -1).map(c => (
                                  <option key={c.period_number} value={c.period_number}>
                                    After Period {c.period_number}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Break Label</label>
                              <input
                                type="text"
                                value={breakConfig.break1.label}
                                onChange={e => updateBreakConfig('break1', 'label', e.target.value)}
                                placeholder="e.g. Recess / Tiffin Break"
                                className="w-full p-1.5 border border-gray-300 rounded-lg text-xs font-semibold bg-white text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Time (Start - End)</label>
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  value={breakConfig.break1.start || ''}
                                  onChange={e => updateBreakConfig('break1', 'start', e.target.value)}
                                  className="w-full p-1 border border-gray-300 rounded text-xs text-center font-mono outline-none"
                                />
                                <span className="text-gray-400 text-xs">-</span>
                                <input
                                  type="time"
                                  value={breakConfig.break1.end || ''}
                                  onChange={e => updateBreakConfig('break1', 'end', e.target.value)}
                                  className="w-full p-1 border border-gray-300 rounded text-xs text-center font-mono outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Break 2 Configuration (only when count === 2) */}
                        {breakConfig.count === 2 && (
                          <div className="bg-white/90 p-3 rounded-xl border border-orange-200 shadow-2xs">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-black text-orange-900 uppercase flex items-center gap-1.5">
                                <FaCoffee className="text-orange-600 text-[11px]" />
                                2nd Break (e.g. Lunch / Tiffin Break)
                              </span>
                              <span className="text-[10px] text-orange-800 font-bold bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">
                                After Period {breakConfig.break2.afterPeriod}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Position</label>
                                <select
                                  value={breakConfig.break2.afterPeriod}
                                  onChange={e => updateBreakConfig('break2', 'afterPeriod', e.target.value)}
                                  className="w-full p-1.5 border border-gray-300 rounded-lg text-xs font-bold bg-white text-gray-800 outline-none focus:ring-1 focus:ring-orange-500"
                                >
                                  {periodColumns.slice(0, -1).map(c => (
                                    <option key={c.period_number} value={c.period_number}>
                                      After Period {c.period_number}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Break Label</label>
                                <input
                                  type="text"
                                  value={breakConfig.break2.label}
                                  onChange={e => updateBreakConfig('break2', 'label', e.target.value)}
                                  placeholder="e.g. Lunch Break"
                                  className="w-full p-1.5 border border-gray-300 rounded-lg text-xs font-semibold bg-white text-gray-800 outline-none focus:ring-1 focus:ring-orange-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-gray-600 uppercase mb-0.5">Time (Start - End)</label>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="time"
                                    value={breakConfig.break2.start || ''}
                                    onChange={e => updateBreakConfig('break2', 'start', e.target.value)}
                                    className="w-full p-1 border border-gray-300 rounded text-xs text-center font-mono outline-none"
                                  />
                                  <span className="text-gray-400 text-xs">-</span>
                                  <input
                                    type="time"
                                    value={breakConfig.break2.end || ''}
                                    onChange={e => updateBreakConfig('break2', 'end', e.target.value)}
                                    className="w-full p-1 border border-gray-300 rounded text-xs text-center font-mono outline-none"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Timetable Table with Break Separators */}
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto pb-4">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="p-4 font-bold text-gray-700 w-24 sticky left-0 bg-gray-50 z-10 border-r border-gray-200">Day</th>
                          {periodColumns.map((col, idx) => {
                            const activeBreaks = getActiveBreaks(periodColumns.length);
                            const brk = activeBreaks.find(b => b.afterPeriod === col.period_number);

                            return (
                              <React.Fragment key={col.period_number}>
                                <th className="p-3 border-r border-gray-200 min-w-[200px] bg-teal-50/30">
                                  <div className="flex flex-col gap-2">
                                    <div className="font-bold text-teal-800 text-center flex justify-between items-center">
                                      <span>Period {col.period_number}</span>
                                      {idx === periodColumns.length - 1 && (
                                        <button onClick={removeColumn} className="text-red-400 hover:text-red-600 p-1 rounded" title="Remove Column">
                                          <FaTrash size={12} />
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 bg-white p-1 rounded border border-gray-200 focus-within:border-teal-400">
                                      <FaClock className="text-gray-400 text-xs ml-1" />
                                      <input 
                                        type="time" 
                                        value={col.start} 
                                        onChange={e => updateColumnTime(idx, 'start', e.target.value)}
                                        className="w-full text-xs outline-none bg-transparent"
                                      />
                                      <span className="text-gray-400">-</span>
                                      <input 
                                        type="time" 
                                        value={col.end} 
                                        onChange={e => updateColumnTime(idx, 'end', e.target.value)}
                                        className="w-full text-xs outline-none bg-transparent"
                                      />
                                    </div>
                                  </div>
                                </th>

                                {/* Break Separator Header */}
                                {brk && (
                                  <th
                                    key={`break-th-${brk.id}-${col.period_number}`}
                                    className={`p-3 border-x-2 min-w-[155px] text-center shadow-2xs ${
                                      brk.id === 'break2'
                                        ? 'border-orange-300 bg-gradient-to-b from-orange-100/90 via-orange-50/80 to-amber-50/70 text-orange-950'
                                        : 'border-amber-300 bg-gradient-to-b from-amber-100/90 via-amber-50/80 to-yellow-50/70 text-amber-950'
                                    }`}
                                  >
                                    <div className="flex flex-col gap-1.5">
                                      <div className="flex items-center justify-center gap-1.5 font-bold text-xs uppercase tracking-wide">
                                        {brk.id === 'break2' ? (
                                          <FaCoffee className="text-orange-600 text-xs flex-shrink-0" />
                                        ) : (
                                          <FaUtensils className="text-amber-600 text-xs flex-shrink-0" />
                                        )}
                                        <span className="truncate max-w-[125px]" title={brk.label}>{brk.label}</span>
                                      </div>
                                      <div className="flex items-center justify-center gap-1 text-[10px] font-semibold opacity-85">
                                        <span className="bg-white/80 px-1.5 py-0.5 rounded font-bold shadow-2xs">Break</span>
                                        <span>After P{brk.afterPeriod}</span>
                                      </div>
                                      <div className="flex items-center gap-1 bg-white px-1.5 py-1 rounded border border-gray-300 focus-within:border-amber-500 shadow-2xs">
                                        <FaClock className="text-gray-400 text-xs flex-shrink-0" />
                                        <input
                                          type="time"
                                          value={brk.start || ''}
                                          onChange={e => updateBreakConfig(brk.id, 'start', e.target.value)}
                                          className="w-full text-xs outline-none bg-transparent font-mono text-center"
                                          title="Break Start Time"
                                        />
                                        <span className="text-gray-400 font-bold">-</span>
                                        <input
                                          type="time"
                                          value={brk.end || ''}
                                          onChange={e => updateBreakConfig(brk.id, 'end', e.target.value)}
                                          className="w-full text-xs outline-none bg-transparent font-mono text-center"
                                          title="Break End Time"
                                        />
                                      </div>
                                    </div>
                                  </th>
                                )}
                              </React.Fragment>
                            );
                          })}
                          <th className="p-3 bg-gray-50 w-16 text-center">
                            <button onClick={addColumn} className="bg-teal-100 text-teal-600 hover:bg-teal-200 p-2 rounded-lg" title="Add Column">
                              <FaPlus />
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {timetableData.map((row, dayIdx) => (
                          <tr key={row.day} className="hover:bg-gray-50/50">
                            <td className="p-4 font-bold text-gray-700 sticky left-0 bg-white border-r border-gray-200 z-10">
                              {row.day}
                            </td>
                            {periodColumns.map((col) => {
                              const activeBreaks = getActiveBreaks(periodColumns.length);
                              const brk = activeBreaks.find(b => b.afterPeriod === col.period_number);
                              const cell = row[`p${col.period_number}`];
                              
                              // Check for clash for Teacher 1 (Primary)
                              let clashWarning1 = null;
                              let teacher1ClassesToday = 0;
                              let isOverDailyLimit1 = false;

                              const currentSections = editingSection === 'ALL' 
                                ? (editingClass.sections ? editingClass.sections.split(',') : ['A'])
                                : [editingSection];

                              if (cell?.staff_id) {
                                teacher1ClassesToday = getTeacherDayClassCount(cell.staff_id, row.day);
                                if (teacher1ClassesToday > 6) {
                                  isOverDailyLimit1 = true;
                                }

                                currentSections.forEach(sec => {
                                  if (!clashWarning1) {
                                    const clash = allTimetables.find(t => 
                                      t.day_of_week === row.day && 
                                      t.period_number === col.period_number && 
                                      t.staff_id === cell.staff_id &&
                                      !(isMatchingClass(t.class_level, editingClass.class_level) && t.section === sec)
                                    );
                                    if (clash) clashWarning1 = clash;
                                  }
                                });
                              }

                              // Check for clash for Teacher 2 (Co-Teacher)
                              let clashWarning2 = null;
                              let teacher2ClassesToday = 0;
                              let isOverDailyLimit2 = false;

                              if (cell?.secondary_staff_id) {
                                teacher2ClassesToday = getTeacherDayClassCount(cell.secondary_staff_id, row.day);
                                if (teacher2ClassesToday > 6) {
                                  isOverDailyLimit2 = true;
                                }

                                currentSections.forEach(sec => {
                                  if (!clashWarning2) {
                                    const clash = allTimetables.find(t => 
                                      t.day_of_week === row.day && 
                                      t.period_number === col.period_number && 
                                      t.staff_id === cell.secondary_staff_id &&
                                      !(isMatchingClass(t.class_level, editingClass.class_level) && t.section === sec)
                                    );
                                    if (clash) clashWarning2 = clash;
                                  }
                                });
                              }

                              const isSameTeacherTwice = cell?.staff_id && cell?.secondary_staff_id && cell.staff_id === cell.secondary_staff_id;
                              const hasConflict = clashWarning1 || clashWarning2 || isOverDailyLimit1 || isOverDailyLimit2 || isSameTeacherTwice;
                              const isDualTeaching = cell?.staff_id && cell?.secondary_staff_id && !isSameTeacherTwice;

                              return (
                                <React.Fragment key={col.period_number}>
                                  <td className={`p-2 border-r border-gray-100 align-top ${hasConflict ? 'bg-red-50/60' : isDualTeaching ? 'bg-indigo-50/20' : ''}`}>
                                    <div className="flex flex-col gap-1.5">
                                      {/* Subject Dropdown */}
                                      <select
                                        value={cell.subject || ''}
                                        onChange={(e) => handleSubjectChange(dayIdx, col.period_number, e.target.value)}
                                        className={`w-full p-1.5 border rounded-lg text-xs outline-none transition-colors ${hasConflict ? 'border-red-200 bg-red-50/50' : 'border-gray-200 bg-gray-50 focus:bg-white focus:border-teal-500'}`}
                                      >
                                        <option value="">-- Select Subject --</option>
                                        <option value="Recess">Recess / Break</option>
                                        {cell.subject && cell.subject !== 'Recess' && !getAvailableSubjects(editingClass).includes(cell.subject) && (
                                          <option value={cell.subject}>{cell.subject}</option>
                                        )}
                                        {getAvailableSubjects(editingClass).map((sub, i) => (
                                          <option key={i} value={sub}>{sub}</option>
                                        ))}
                                      </select>
                                      
                                      {/* Primary Teacher Dropdown */}
                                      <div>
                                        <select
                                          value={cell.staff_id || ''}
                                          onChange={(e) => updateCell(dayIdx, col.period_number, 'staff_id', e.target.value)}
                                          className={`w-full p-1.5 border rounded-lg text-xs outline-none transition-colors ${
                                            clashWarning1 || isOverDailyLimit1 || isSameTeacherTwice
                                              ? 'border-red-400 bg-white text-red-700 font-bold' 
                                              : 'border-gray-200 bg-gray-50 focus:bg-white focus:border-emerald-500'
                                          }`}
                                        >
                                          <option value="">-- Primary Teacher --</option>
                                          {teachers.map(t => {
                                            const count = getTeacherDayClassCount(t.id, row.day, col.period_number);
                                            const reachedMax = count >= 6 && cell.staff_id !== t.id;
                                            const isCoTeacher = t.id === cell.secondary_staff_id;
                                            return (
                                              <option key={t.id} value={t.id} disabled={reachedMax || isCoTeacher}>
                                                {t.name} ({count}/6 today){reachedMax ? ' — MAX 6' : ''}{isCoTeacher ? ' [Selected as Co-Teacher]' : ''}
                                              </option>
                                            );
                                          })}
                                        </select>
                                      </div>

                                      {/* Co-Teacher / 2nd Teacher Dropdown */}
                                      <div>
                                        <select
                                          value={cell.secondary_staff_id || ''}
                                          onChange={(e) => updateCell(dayIdx, col.period_number, 'secondary_staff_id', e.target.value)}
                                          className={`w-full p-1.5 border rounded-lg text-xs outline-none transition-colors ${
                                            clashWarning2 || isOverDailyLimit2 || isSameTeacherTwice
                                              ? 'border-red-400 bg-white text-red-700 font-bold' 
                                              : cell.secondary_staff_id
                                                ? 'border-indigo-300 bg-indigo-50/50 text-indigo-900 font-medium'
                                                : 'border-gray-200 bg-gray-50/80 focus:bg-white focus:border-indigo-500'
                                          }`}
                                        >
                                          <option value="">-- 2nd Teacher (Optional) --</option>
                                          {teachers.map(t => {
                                            const count = getTeacherDayClassCount(t.id, row.day, col.period_number);
                                            const reachedMax = count >= 6 && cell.secondary_staff_id !== t.id;
                                            const isPrimary = t.id === cell.staff_id;
                                            return (
                                              <option key={t.id} value={t.id} disabled={reachedMax || isPrimary}>
                                                {t.name} ({count}/6 today){reachedMax ? ' — MAX 6' : ''}{isPrimary ? ' [Primary Teacher]' : ''}
                                              </option>
                                            );
                                          })}
                                        </select>
                                      </div>

                                      {/* Dual Teaching Badge */}
                                      {isDualTeaching && (
                                        <div className="flex items-center justify-center gap-1 text-[10px] text-indigo-800 font-bold bg-indigo-100 py-0.5 px-1 rounded border border-indigo-200">
                                          <span>👥 2 Teachers (Co-Teaching)</span>
                                        </div>
                                      )}

                                      {/* Warnings */}
                                      {isSameTeacherTwice && (
                                        <div className="flex items-center gap-1 text-[10px] text-red-700 font-bold bg-red-100 p-1 rounded border border-red-300">
                                          <FaExclamationTriangle className="flex-shrink-0" />
                                          <span>Same teacher selected twice</span>
                                        </div>
                                      )}

                                      {clashWarning1 && (
                                        <div className="flex items-center gap-1 text-[10px] text-red-600 font-bold bg-red-100/70 p-1 rounded border border-red-200">
                                          <FaExclamationTriangle className="flex-shrink-0" />
                                          <span>T1 Clashes: Class {clashWarning1.class_level}-{clashWarning1.section}</span>
                                        </div>
                                      )}

                                      {clashWarning2 && (
                                        <div className="flex items-center gap-1 text-[10px] text-red-600 font-bold bg-red-100/70 p-1 rounded border border-red-200">
                                          <FaExclamationTriangle className="flex-shrink-0" />
                                          <span>T2 Clashes: Class {clashWarning2.class_level}-{clashWarning2.section}</span>
                                        </div>
                                      )}

                                      {isOverDailyLimit1 && (
                                        <div className="flex items-center gap-1 text-[10px] text-amber-800 font-bold bg-amber-100/80 p-1 rounded border border-amber-300">
                                          <FaExclamationTriangle className="flex-shrink-0 text-amber-600" />
                                          <span>T1 Limit: {teacher1ClassesToday}/6 classes today</span>
                                        </div>
                                      )}

                                      {isOverDailyLimit2 && (
                                        <div className="flex items-center gap-1 text-[10px] text-amber-800 font-bold bg-amber-100/80 p-1 rounded border border-amber-300">
                                          <FaExclamationTriangle className="flex-shrink-0 text-amber-600" />
                                          <span>T2 Limit: {teacher2ClassesToday}/6 classes today</span>
                                        </div>
                                      )}
                                    </div>
                                  </td>

                                  {/* Recess Break Separator Column Cell */}
                                  {brk && (
                                    <td
                                      key={`break-td-${brk.id}-${col.period_number}`}
                                      className={`p-2 border-x-2 text-center align-middle ${
                                        brk.id === 'break2'
                                          ? 'border-orange-300/90 bg-gradient-to-b from-orange-50/80 via-amber-50/50 to-orange-50/60'
                                          : 'border-amber-300/90 bg-gradient-to-b from-amber-50/80 via-yellow-50/50 to-amber-50/60'
                                      }`}
                                    >
                                      <div className="flex flex-col items-center justify-center py-3.5 px-2 rounded-xl bg-white/85 border border-amber-200/80 shadow-2xs group hover:bg-white transition-all">
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs mb-1.5 shadow-2xs group-hover:scale-110 transition-transform ${
                                          brk.id === 'break2' ? 'bg-orange-100 text-orange-700' : 'bg-amber-100 text-amber-700'
                                        }`}>
                                          {brk.id === 'break2' ? <FaCoffee size={13} /> : <FaUtensils size={13} />}
                                        </div>
                                        <span className="text-[11px] font-black tracking-wider text-amber-950 uppercase text-center leading-tight">
                                          {brk.label || 'RECESS'}
                                        </span>
                                        {brk.start && brk.end ? (
                                          <span className="text-[10px] text-amber-800 font-mono font-bold bg-amber-100/70 px-2 py-0.5 rounded-md mt-1 border border-amber-200 shadow-2xs">
                                            {brk.start} – {brk.end}
                                          </span>
                                        ) : (
                                          <span className="text-[9px] text-amber-600 font-semibold mt-1">
                                            Tiffin Break
                                          </span>
                                        )}
                                        <span className="text-[8px] uppercase tracking-widest text-gray-400 font-bold mt-1">
                                          No Class
                                        </span>
                                      </div>
                                    </td>
                                  )}
                                </React.Fragment>
                              );
                            })}
                            <td className="bg-gray-50"></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auto Timetable Generator Modal */}
      <AutoTimetableModal
        isOpen={isAutoModalOpen}
        onClose={() => setIsAutoModalOpen(false)}
        apiUrl={apiUrl}
        token={token}
        classesData={classesData}
        onSuccess={() => fetchInitialData()}
      />
    </div>
  );
};

export default TimetableManager;
