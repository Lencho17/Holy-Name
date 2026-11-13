import React, { useState, useEffect, useContext, useMemo } from 'react';
import axios from 'axios';
import { SiteDataContext } from '../context/SiteDataContext';
import { 
  FaMoneyCheckAlt, 
  FaSave, 
  FaSpinner, 
  FaFlask, 
  FaTv, 
  FaIdCard, 
  FaCamera, 
  FaUserPlus, 
  FaRedo, 
  FaBook, 
  FaBookOpen, 
  FaExclamationTriangle, 
  FaReceipt, 
  FaChalkboardTeacher, 
  FaCopy, 
  FaCheck, 
  FaPlus, 
  FaTrash,
  FaLayerGroup,
  FaCalendarAlt,
  FaInfoCircle
} from 'react-icons/fa';
import { sortClasses } from '../utils/classOrder';

const DEFAULT_SEMESTER_CONFIG = () => ({
  tuition_fee: '',
  lab_fees: '',
  fines: '',
  library_fees: '',
  smart_board_fees: '',
  id_card_fees: '',
  photo_fees: '',
  new_admission_fees: '',
  readmission_fees: '',
  books_fees: '',
  other_fees: '',
  other_fees_description: 'Miscellaneous / Activity Fee'
});

const FEE_HEAD_FIELDS = [
  { 
    key: 'tuition_fee', 
    label: 'Tuition Fee', 
    subtitle: 'Standard classroom instruction & teaching fee', 
    icon: FaChalkboardTeacher, 
    color: 'border-blue-200 bg-blue-50/40 text-blue-800' 
  },
  { 
    key: 'lab_fees', 
    label: 'Lab Fees', 
    subtitle: 'Physics, Chemistry, Biology & Computer Labs', 
    icon: FaFlask, 
    color: 'border-emerald-200 bg-emerald-50/40 text-emerald-800' 
  },
  { 
    key: 'fines', 
    label: 'Fines / Late Charges', 
    subtitle: 'Late fee submission or discipline fine default', 
    icon: FaExclamationTriangle, 
    color: 'border-amber-200 bg-amber-50/40 text-amber-800' 
  },
  { 
    key: 'library_fees', 
    label: 'Library Fees', 
    subtitle: 'Library maintenance, digital portal & reading room', 
    icon: FaBook, 
    color: 'border-indigo-200 bg-indigo-50/40 text-indigo-800' 
  },
  { 
    key: 'smart_board_fees', 
    label: 'Smart Board Fees', 
    subtitle: 'Digital smart board & multimedia classroom tech', 
    icon: FaTv, 
    color: 'border-sky-200 bg-sky-50/40 text-sky-800' 
  },
  { 
    key: 'id_card_fees', 
    label: 'ID Card Fees', 
    subtitle: 'Student biometric badge, RFID & lanyard card', 
    icon: FaIdCard, 
    color: 'border-violet-200 bg-violet-50/40 text-violet-800' 
  },
  { 
    key: 'photo_fees', 
    label: 'Photo Fees', 
    subtitle: 'Annual record photo, admit card & student identity photo', 
    icon: FaCamera, 
    color: 'border-pink-200 bg-pink-50/40 text-pink-800' 
  },
  { 
    key: 'new_admission_fees', 
    label: 'New Admission Fees', 
    subtitle: 'One-time registration & prospectus enrolment fee', 
    icon: FaUserPlus, 
    color: 'border-teal-200 bg-teal-50/40 text-teal-800' 
  },
  { 
    key: 'readmission_fees', 
    label: 'Re-Admission Fees', 
    subtitle: 'Annual session continuation & readmission fee', 
    icon: FaRedo, 
    color: 'border-orange-200 bg-orange-50/40 text-orange-800' 
  },
  { 
    key: 'books_fees', 
    label: 'Books Fees', 
    subtitle: 'Curriculum textbooks, notebook bundle & stationary', 
    icon: FaBookOpen, 
    color: 'border-cyan-200 bg-cyan-50/40 text-cyan-800' 
  },
  { 
    key: 'other_fees', 
    label: 'Other Fees', 
    subtitle: 'Custom charges (sports, exam papers, cultural meet)', 
    icon: FaReceipt, 
    color: 'border-slate-200 bg-slate-50/50 text-slate-800',
    hasDescription: true
  }
];

const FeeConfiguration = ({ apiUrl, token }) => {
  const [structures, setStructures] = useState([]);
  const [classesSubjects, setClassesSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  
  // Active selection
  const [selectedClass, setSelectedClass] = useState('I');
  const [activeSemester, setActiveSemester] = useState(1);
  const [semestersCount, setSemestersCount] = useState(2); // 2 (Semester 1 & 2) or 4 (Quarters 1-4)
  
  // Subject dropdown modal/popover
  const [showSubjectDropdown, setShowSubjectDropdown] = useState(false);

  // Copy modal
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [targetCopyClasses, setTargetCopyClasses] = useState([]);
  const [copying, setCopying] = useState(false);

  const { globalClasses } = useContext(SiteDataContext);
  const classes = useMemo(() => {
    const raw = globalClasses?.map(c => c.name) || [
      'NURSERY', 'KG-I', 'KG-II', 
      'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 
      'XI-Science', 'XI-Arts', 'XI-Commerce', 
      'XII-Science', 'XII-Arts', 'XII-Commerce'
    ];
    return sortClasses(raw);
  }, [globalClasses]);

  // Main editable form data: { [semNumber]: { tuition_fee, lab_fees, ... } }
  const [semesterFees, setSemesterFees] = useState({
    1: DEFAULT_SEMESTER_CONFIG(),
    2: DEFAULT_SEMESTER_CONFIG(),
    3: DEFAULT_SEMESTER_CONFIG(),
    4: DEFAULT_SEMESTER_CONFIG()
  });

  // Subject fees: { "Computer Science": 500, ... }
  const [subjectFees, setSubjectFees] = useState({});

  const fetchStructures = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await axios.get(`${apiUrl}/fees/structures`, { headers: { Authorization: `Bearer ${token}` } });
      const fetchedStructures = res.data || [];
      setStructures(fetchedStructures);
      
      try {
        const subRes = await axios.get(`${apiUrl}/subjects/mapping`, { headers: { Authorization: `Bearer ${token}` } });
        setClassesSubjects(subRes.data || []);
      } catch (subErr) {
        console.error("Error fetching class subjects:", subErr);
      }
      
      const initialClass = selectedClass || classes[0] || 'I';
      populateForm(initialClass, fetchedStructures);
    } catch (err) {
      console.error(err);
      setErrorMsg(err.response?.data?.message || 'Failed to load fee structures');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStructures();
  }, [apiUrl, token]);

  const populateForm = (classLvl, strList) => {
    const existing = strList.find(s => s.class_level === classLvl);
    const rawSubFees = existing?.subject_fees || {};
    const savedSemFees = rawSubFees.semester_fees || {};
    const savedCount = rawSubFees.semesters_count || (Object.keys(savedSemFees).length > 2 ? 4 : 2);
    
    const newSemFees = {
      1: DEFAULT_SEMESTER_CONFIG(),
      2: DEFAULT_SEMESTER_CONFIG(),
      3: DEFAULT_SEMESTER_CONFIG(),
      4: DEFAULT_SEMESTER_CONFIG()
    };

    for (let s = 1; s <= 4; s++) {
      const key = String(s);
      if (savedSemFees[key]) {
        newSemFees[s] = {
          tuition_fee: savedSemFees[key].tuition_fee ?? (s === 1 ? (existing?.base_tuition_fee ?? '') : ''),
          lab_fees: savedSemFees[key].lab_fees ?? '',
          fines: savedSemFees[key].fines ?? '',
          library_fees: savedSemFees[key].library_fees ?? '',
          smart_board_fees: savedSemFees[key].smart_board_fees ?? '',
          id_card_fees: savedSemFees[key].id_card_fees ?? '',
          photo_fees: savedSemFees[key].photo_fees ?? '',
          new_admission_fees: savedSemFees[key].new_admission_fees ?? (s === 1 ? (existing?.admission_fee ?? '') : ''),
          readmission_fees: savedSemFees[key].readmission_fees ?? '',
          books_fees: savedSemFees[key].books_fees ?? '',
          other_fees: savedSemFees[key].other_fees ?? '',
          other_fees_description: savedSemFees[key].other_fees_description || 'Miscellaneous / Activity Fee'
        };
      } else {
        newSemFees[s] = {
          ...DEFAULT_SEMESTER_CONFIG(),
          tuition_fee: s === 1 ? (existing?.base_tuition_fee || '') : '',
          new_admission_fees: s === 1 ? (existing?.admission_fee || '') : ''
        };
      }
    }

    // Separate dynamic subject fees
    const subjectsMap = {};
    const subjectSource = rawSubFees.subjects || rawSubFees;
    Object.keys(subjectSource).forEach(k => {
      if (!['semester_fees', 'fee_components', 'semesters_count', 'subjects'].includes(k)) {
        subjectsMap[k] = subjectSource[k];
      }
    });

    setSelectedClass(classLvl);
    setSemestersCount(savedCount);
    setActiveSemester(1);
    setSemesterFees(newSemFees);
    setSubjectFees(subjectsMap);
  };

  const handleClassChange = (e) => {
    const classLvl = e.target.value;
    populateForm(classLvl, structures);
  };

  const handleFeeFieldChange = (sem, key, value) => {
    setSemesterFees(prev => ({
      ...prev,
      [sem]: {
        ...prev[sem],
        [key]: value
      }
    }));
  };

  const handleCopySemester1ToAll = () => {
    const sem1 = semesterFees[1] || DEFAULT_SEMESTER_CONFIG();
    const updated = { ...semesterFees };

    for (let s = 2; s <= semestersCount; s++) {
      updated[s] = {
        ...sem1,
        // Typically one-time fees (new admission, ID card, photo) are paid once in Semester 1
        new_admission_fees: '',
        id_card_fees: '',
        photo_fees: ''
      };
    }
    setSemesterFees(updated);
    setSaveSuccessMsg(`Copied Semester 1 recurring fees (Tuition, Lab, Library, Smart Board, Books) to all ${semestersCount} semesters!`);
    setTimeout(() => setSaveSuccessMsg(''), 4000);
  };

  const availableSubjectsForSelectedClass = () => {
    const cls = classesSubjects.find(c => c.class_level === selectedClass);
    if (!cls) return [];
    
    let subjects = [];
    (cls.core_subjects || []).forEach(s => {
      if (s.subjects?.name) subjects.push(s.subjects.name);
    });
    
    (cls.elective_groups || []).forEach(g => {
      (g.subjects || []).forEach(s => {
        if (s.subjects?.name) subjects.push(s.subjects.name);
      });
    });
    
    return Array.from(new Set(subjects)).filter(s => s && !subjectFees[s]);
  };

  const handleSubjectFeeChange = (subject, value) => {
    setSubjectFees(prev => ({
      ...prev,
      [subject]: value
    }));
  };

  const handleRemoveSubjectFee = (subject) => {
    const copy = { ...subjectFees };
    delete copy[subject];
    setSubjectFees(copy);
  };

  // Semester Total Calculation
  const currentSemesterTotal = useMemo(() => {
    const sem = semesterFees[activeSemester] || {};
    let sum = 0;
    FEE_HEAD_FIELDS.forEach(f => {
      sum += parseFloat(sem[f.key]) || 0;
    });
    return sum;
  }, [semesterFees, activeSemester]);

  // Full Academic Year Total Calculation
  const academicYearTotal = useMemo(() => {
    let yearSum = 0;
    for (let s = 1; s <= semestersCount; s++) {
      const sem = semesterFees[s] || {};
      FEE_HEAD_FIELDS.forEach(f => {
        yearSum += parseFloat(sem[f.key]) || 0;
      });
    }
    // Add subject fees
    Object.keys(subjectFees).forEach(sub => {
      yearSum += parseFloat(subjectFees[sub]) || 0;
    });
    return yearSum;
  }, [semesterFees, semestersCount, subjectFees]);

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setSaveSuccessMsg('');
    setErrorMsg('');

    try {
      // Clean up cleaned semester fees
      const cleanedSemFees = {};
      for (let s = 1; s <= semestersCount; s++) {
        const raw = semesterFees[s] || {};
        cleanedSemFees[s] = {
          tuition_fee: parseFloat(raw.tuition_fee) || 0,
          lab_fees: parseFloat(raw.lab_fees) || 0,
          fines: parseFloat(raw.fines) || 0,
          library_fees: parseFloat(raw.library_fees) || 0,
          smart_board_fees: parseFloat(raw.smart_board_fees) || 0,
          id_card_fees: parseFloat(raw.id_card_fees) || 0,
          photo_fees: parseFloat(raw.photo_fees) || 0,
          new_admission_fees: parseFloat(raw.new_admission_fees) || 0,
          readmission_fees: parseFloat(raw.readmission_fees) || 0,
          books_fees: parseFloat(raw.books_fees) || 0,
          other_fees: parseFloat(raw.other_fees) || 0,
          other_fees_description: raw.other_fees_description || 'Miscellaneous / Activity Fee'
        };
      }

      // Cleaned subject fees
      const cleanedSubjectFees = {};
      Object.keys(subjectFees).forEach(k => {
        if (subjectFees[k]) {
          cleanedSubjectFees[k] = parseFloat(subjectFees[k]);
        }
      });

      const payload = {
        class_level: selectedClass,
        base_tuition_fee: cleanedSemFees[1]?.tuition_fee || 0,
        admission_fee: cleanedSemFees[1]?.new_admission_fees || 0,
        semester_fees: cleanedSemFees,
        semesters_count: semestersCount,
        subject_fees: {
          subjects: cleanedSubjectFees,
          semester_fees: cleanedSemFees,
          semesters_count: semestersCount
        }
      };

      await axios.put(`${apiUrl}/fees/structures/${selectedClass}`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setSaveSuccessMsg(`Fee structure for Class ${selectedClass} saved successfully with ${semestersCount} semesters!`);
      fetchStructures();
    } catch (err) {
      console.error(err);
      setErrorMsg(err.response?.data?.message || 'Failed to save fee structure');
    } finally {
      setSaving(false);
    }
  };

  const handleBatchCopyToClasses = async () => {
    if (!targetCopyClasses || targetCopyClasses.length === 0) {
      return alert('Please select at least one class to copy to');
    }

    setCopying(true);
    try {
      const cleanedSemFees = {};
      for (let s = 1; s <= semestersCount; s++) {
        const raw = semesterFees[s] || {};
        cleanedSemFees[s] = {
          tuition_fee: parseFloat(raw.tuition_fee) || 0,
          lab_fees: parseFloat(raw.lab_fees) || 0,
          fines: parseFloat(raw.fines) || 0,
          library_fees: parseFloat(raw.library_fees) || 0,
          smart_board_fees: parseFloat(raw.smart_board_fees) || 0,
          id_card_fees: parseFloat(raw.id_card_fees) || 0,
          photo_fees: parseFloat(raw.photo_fees) || 0,
          new_admission_fees: parseFloat(raw.new_admission_fees) || 0,
          readmission_fees: parseFloat(raw.readmission_fees) || 0,
          books_fees: parseFloat(raw.books_fees) || 0,
          other_fees: parseFloat(raw.other_fees) || 0,
          other_fees_description: raw.other_fees_description || 'Miscellaneous / Activity Fee'
        };
      }

      const structurePayload = {
        base_tuition_fee: cleanedSemFees[1]?.tuition_fee || 0,
        admission_fee: cleanedSemFees[1]?.new_admission_fees || 0,
        subject_fees: {
          subjects: subjectFees,
          semester_fees: cleanedSemFees,
          semesters_count: semestersCount
        }
      };

      await axios.post(`${apiUrl}/fees/structures/copy`, {
        source_class_level: selectedClass,
        target_class_levels: targetCopyClasses,
        structure: structurePayload
      }, { headers: { Authorization: `Bearer ${token}` } });

      alert(`Fee structure copied successfully to: ${targetCopyClasses.join(', ')}`);
      setShowCopyModal(false);
      setTargetCopyClasses([]);
      fetchStructures();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to copy fee structure');
      console.error(err);
    } finally {
      setCopying(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-gray-500 bg-white rounded-3xl border border-gray-100 shadow-sm">
        <FaSpinner className="animate-spin inline mr-2 text-2xl text-blue-600" />
        <span className="font-bold">Loading comprehensive fee structures...</span>
      </div>
    );
  }

  const activeSemData = semesterFees[activeSemester] || DEFAULT_SEMESTER_CONFIG();

  return (
    <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 mb-8 space-y-8 animate-fadeIn">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-100 pb-6">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-100/70 text-blue-700 rounded-2xl">
            <FaMoneyCheckAlt className="text-2xl" />
          </div>
          <div>
            <h2 className="text-2xl font-black text-gray-800">Class & Semester Fee Configuration</h2>
            <p className="text-xs text-gray-500 font-medium">
              Configure Lab, Library, Smart Board, ID, Photo, Admission, Re-Admission, Books, and Fines per semester for every class.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setTargetCopyClasses(classes.filter(c => c !== selectedClass));
              setShowCopyModal(true);
            }}
            className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition flex items-center gap-1.5"
          >
            <FaCopy size={12} /> Copy to Other Classes
          </button>
          <button 
            type="button" 
            onClick={handleSubmit} 
            disabled={saving} 
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
          >
            {saving ? <FaSpinner className="animate-spin" /> : <FaSave />} Save Class Fees
          </button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl text-xs font-bold animate-fadeIn">
          <FaCheck className="text-emerald-600" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-2xl text-xs font-bold animate-fadeIn">
          <FaExclamationTriangle className="text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Class Selector Bar */}
      <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex-1">
          <label className="block text-xs font-black text-gray-600 uppercase tracking-wider mb-2">
            1. Select Class to Configure
          </label>
          <select 
            value={selectedClass}
            onChange={handleClassChange}
            className="w-full md:w-80 bg-white border border-gray-300 font-bold text-gray-800 p-3 rounded-xl focus:ring-2 focus:ring-blue-500 shadow-2xs outline-none"
          >
            {classes.map(c => {
              const isConfigured = structures.some(s => s.class_level === c);
              return (
                <option key={c} value={c}>
                  Class {c} {isConfigured ? '✓ (Configured)' : '(Not Configured)'}
                </option>
              );
            })}
          </select>
        </div>

        {/* Academic Calendar / Semester Scheme Selector */}
        <div className="flex items-center gap-4 flex-wrap">
          <div>
            <label className="block text-xs font-black text-gray-600 uppercase tracking-wider mb-2">
              Academic Term Division
            </label>
            <div className="inline-flex bg-white p-1 rounded-xl border border-gray-200 shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  setSemestersCount(2);
                  if (activeSemester > 2) setActiveSemester(1);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  semestersCount === 2 
                    ? 'bg-blue-600 text-white shadow-2xs' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                2 Semesters (Half-Yearly & Annual)
              </button>
              <button
                type="button"
                onClick={() => setSemestersCount(4)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  semestersCount === 4 
                    ? 'bg-blue-600 text-white shadow-2xs' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                4 Quarters / Terms
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Semester Navigation Tabs */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {Array.from({ length: semestersCount }, (_, i) => i + 1).map(s => {
              const semSum = FEE_HEAD_FIELDS.reduce((acc, f) => acc + (parseFloat(semesterFees[s]?.[f.key]) || 0), 0);
              const isActive = activeSemester === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setActiveSemester(s)}
                  className={`px-5 py-3 rounded-2xl font-bold text-xs flex items-center gap-2.5 transition border ${
                    isActive 
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-100' 
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <FaCalendarAlt className={isActive ? 'text-white' : 'text-blue-500'} />
                  <span>
                    {semestersCount === 2 
                      ? (s === 1 ? 'Semester 1 (Half Yearly / Term 1)' : 'Semester 2 (Annual / Term 2)') 
                      : `Quarter / Term ${s}`}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${isActive ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    ₹{semSum.toLocaleString('en-IN')}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopySemester1ToAll}
            className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl border border-blue-200 transition flex items-center gap-1.5"
            title="Copies Semester 1 tuition, lab, library, smart board, and books fees to all other semesters"
          >
            <FaCopy size={11} /> Copy Sem 1 to Other Semesters
          </button>
        </div>

        {/* Real-time Semester Subtotal banner */}
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 p-4 rounded-2xl flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2.5 text-xs text-blue-900 font-bold">
            <FaInfoCircle className="text-blue-500 text-sm" />
            <span>
              Configuring fees for <span className="underline font-black">Class {selectedClass}</span> —{' '}
              <span className="text-blue-700">
                {semestersCount === 2 
                  ? (activeSemester === 1 ? 'Semester 1 (Half Yearly)' : 'Semester 2 (Annual)') 
                  : `Quarter ${activeSemester}`}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-gray-500 font-medium mr-1.5">Semester {activeSemester} Subtotal:</span>
              <span className="font-black text-blue-800 text-sm">₹{currentSemesterTotal.toLocaleString('en-IN')}</span>
            </div>
            <div className="h-4 w-px bg-blue-200"></div>
            <div>
              <span className="text-gray-500 font-medium mr-1.5">Full Year Academic Total:</span>
              <span className="font-black text-emerald-700 text-sm">₹{academicYearTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 11 Required Fee Head Cards Grid */}
      <div>
        <h3 className="text-sm font-black text-gray-700 uppercase tracking-wider mb-4 flex items-center gap-2">
          <FaLayerGroup className="text-blue-600" />
          <span>Semester {activeSemester} Fee Breakdown (All Options)</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEE_HEAD_FIELDS.map(f => {
            const IconComponent = f.icon;
            const val = activeSemData[f.key] ?? '';
            return (
              <div 
                key={f.key} 
                className={`p-4 rounded-2xl border transition-all duration-200 hover:shadow-md ${f.color} flex flex-col justify-between`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <div className="p-2 bg-white rounded-xl shadow-2xs">
                        <IconComponent className="text-sm" />
                      </div>
                      <h4 className="font-black text-xs text-gray-900">{f.label}</h4>
                    </div>
                    {parseFloat(val) > 0 && (
                      <span className="text-[10px] font-black bg-white px-2 py-0.5 rounded-full text-blue-700 shadow-2xs">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug mb-3">
                    {f.subtitle}
                  </p>
                </div>

                <div className="space-y-2 mt-auto">
                  {f.hasDescription && (
                    <input 
                      type="text"
                      value={activeSemData.other_fees_description || ''}
                      onChange={e => handleFeeFieldChange(activeSemester, 'other_fees_description', e.target.value)}
                      placeholder="e.g. Sports & Cultural Fee, Exam Fee"
                      className="w-full bg-white border border-gray-200 text-gray-700 px-2.5 py-1.5 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-blue-400 outline-none"
                    />
                  )}

                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs">₹</span>
                    <input 
                      type="number"
                      min="0"
                      step="1"
                      value={val}
                      onChange={e => handleFeeFieldChange(activeSemester, f.key, e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-gray-300 font-bold text-gray-900 pl-7 pr-3 py-2.5 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none shadow-2xs"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Optional Subject Specific Fees Section */}
      <div className="bg-purple-50/50 p-6 rounded-3xl border border-purple-100 space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-3">
          <div>
            <h3 className="font-black text-purple-900 text-sm flex items-center gap-2">
              <FaBook className="text-purple-600" />
              <span>Subject-Specific Optional Fees (Elective / MIL / Selected Subjects)</span>
            </h3>
            <p className="text-xs text-purple-600 font-medium">
              Applied automatically when a student has opted for a specific elective subject (e.g. Computer Science, French, Fine Arts).
            </p>
          </div>

          {showSubjectDropdown ? (
            <div className="flex items-center gap-2">
              <select
                className="text-xs border border-purple-300 rounded-xl px-3 py-2 bg-white text-gray-800 font-bold outline-none focus:ring-2 focus:ring-purple-400"
                onChange={(e) => {
                  if (e.target.value) {
                    handleSubjectFeeChange(e.target.value, '');
                    setShowSubjectDropdown(false);
                  }
                }}
                defaultValue=""
              >
                <option value="" disabled>Select a subject...</option>
                {availableSubjectsForSelectedClass().map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button 
                type="button" 
                onClick={() => setShowSubjectDropdown(false)} 
                className="text-red-500 hover:text-red-700 text-lg leading-none font-bold px-1"
              >
                &times;
              </button>
            </div>
          ) : (
            <button 
              type="button" 
              onClick={() => setShowSubjectDropdown(true)}
              className="text-xs bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-xl font-bold transition flex items-center gap-1.5 shadow-2xs"
            >
              <FaPlus size={10} /> Add Subject Fee
            </button>
          )}
        </div>

        {Object.keys(subjectFees).length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-2">
            {Object.keys(subjectFees).map(sub => (
              <div key={sub} className="bg-white p-3.5 rounded-2xl border border-purple-200 relative group shadow-2xs">
                <div className="flex justify-between items-start mb-2 pr-6">
                  <span className="text-xs font-black text-gray-800 truncate" title={sub}>{sub}</span>
                  <button 
                    type="button" 
                    onClick={() => handleRemoveSubjectFee(sub)}
                    className="absolute top-2.5 right-2.5 text-gray-400 hover:text-red-500 text-sm p-1"
                    title="Remove subject"
                  >
                    <FaTrash size={11} />
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs">₹</span>
                  <input 
                    type="number" 
                    min="0" 
                    value={subjectFees[sub]} 
                    onChange={e => handleSubjectFeeChange(sub, e.target.value)} 
                    className="w-full bg-slate-50 border border-gray-200 pl-6 pr-2 py-1.5 rounded-lg text-xs font-bold text-gray-800 focus:ring-1 focus:ring-purple-400 outline-none" 
                    placeholder="Fee amount" 
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-purple-400 italic py-2">
            No subject-specific fee configured for this class yet. Click "+ Add Subject Fee" to map fees for special labs or electives.
          </p>
        )}
      </div>

      {/* Bottom Save Action Bar */}
      <div className="flex items-center justify-between gap-4 pt-4 border-t border-gray-100 flex-wrap">
        <div className="text-xs text-gray-500 font-medium">
          * Tuition fee, Lab fees, Smart board fees, ID card, Photo, Admission, Re-admission, Books, Fines & Other fees will automatically reflect in student dues and receipts.
        </div>

        <div className="flex items-center gap-3">
          <button 
            type="button" 
            onClick={handleSubmit} 
            disabled={saving} 
            className="px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black text-sm transition flex items-center gap-2 disabled:opacity-50 shadow-md hover:shadow-lg"
          >
            {saving ? <FaSpinner className="animate-spin" /> : <FaSave />} Save All Fees for Class {selectedClass}
          </button>
        </div>
      </div>

      {/* Copy Structure Modal */}
      {showCopyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl border border-gray-100 space-y-6 animate-scaleUp">
            <div>
              <h3 className="text-xl font-black text-gray-800">Copy Fee Structure</h3>
              <p className="text-xs text-gray-500 mt-1">
                Copy the complete semester fee configuration of <span className="font-black text-blue-600">Class {selectedClass}</span> to other classes.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-gray-700">Select Target Classes:</span>
                <div className="space-x-2">
                  <button 
                    type="button"
                    onClick={() => setTargetCopyClasses(classes.filter(c => c !== selectedClass))}
                    className="text-blue-600 font-bold hover:underline"
                  >
                    Select All
                  </button>
                  <button 
                    type="button"
                    onClick={() => setTargetCopyClasses([])}
                    className="text-gray-400 font-bold hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto p-1 border border-gray-100 rounded-2xl">
                {classes.filter(c => c !== selectedClass).map(c => {
                  const isChecked = targetCopyClasses.includes(c);
                  return (
                    <label 
                      key={c} 
                      className={`flex items-center gap-2 p-2 rounded-xl text-xs font-bold cursor-pointer border transition ${
                        isChecked 
                          ? 'bg-blue-50 border-blue-300 text-blue-800' 
                          : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <input 
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setTargetCopyClasses(prev => [...prev, c]);
                          } else {
                            setTargetCopyClasses(prev => prev.filter(x => x !== c));
                          }
                        }}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="truncate">{c}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-bold text-xs hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBatchCopyToClasses}
                disabled={copying || targetCopyClasses.length === 0}
                className="px-6 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
              >
                {copying ? <FaSpinner className="animate-spin" /> : <FaCheck />} Apply to {targetCopyClasses.length} Classes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeeConfiguration;
