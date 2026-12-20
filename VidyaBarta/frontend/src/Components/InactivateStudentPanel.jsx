import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaArrowDown,
  FaArrowUp,
  FaChevronLeft,
  FaExclamationCircle,
  FaRegFrown,
  FaSearch,
  FaSpinner,
} from 'react-icons/fa';
import UdiseInactivateForm from './UdiseInactivateForm';
import { formatDateLabel, maskAadhaar } from '../utils/udiseFormatters';

const formatDateTimeLabel = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hh = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${dd}/${mm}/${yyyy} ${String(hh).padStart(2, '0')}:${min}:${sec} ${ampm}`;
};

const formatShortSession = (session) => {
  const str = String(session || '2026-2027').trim();
  const match = str.match(/^(\d{4})-(\d{4})$/);
  if (match) return `${match[1]}-${match[2].slice(-2)}`;
  return str;
};

const statusPillClasses = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return 'bg-[#2E7D32] text-white';
  if (s === 'dropbox') return 'bg-sky-600 text-white';
  if (s === 'inactive') return 'bg-rose-700 text-white';
  return 'bg-amber-600 text-white';
};

const InactivateStudentPanel = ({
  apiUrl,
  activeClassList = [],
  resolveSectionsForClass,
  formatClassDisplay,
  schoolName = '',
  onInactivateSuccess,
  onBack,
}) => {
  const defaultClass = activeClassList?.[0]?.name || 'IX';
  const getSections = (grade) => {
    if (typeof resolveSectionsForClass === 'function') {
      const resolved = resolveSectionsForClass(grade);
      if (Array.isArray(resolved) && resolved.length > 0) return resolved;
    }
    return ['A', 'B', 'C'];
  };

  const [inactivateMode, setInactivateMode] = useState('withPen'); // 'withPen' | 'withoutPen'

  // --- With PEN mode state ---
  const [penInput, setPenInput] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupData, setLookupData] = useState(null);

  // --- Without PEN mode state ---
  const [noPenClass, setNoPenClass] = useState(defaultClass);
  const [noPenSection, setNoPenSection] = useState(() => getSections(defaultClass)[0] || 'A');
  const [appliedNoPenFilter, setAppliedNoPenFilter] = useState({
    grade: defaultClass,
    section: getSections(defaultClass)[0] || 'A',
  });
  const [noPenStudents, setNoPenStudents] = useState([]);
  const [noPenSchoolUdise, setNoPenSchoolUdise] = useState('');
  const [isLoadingNoPen, setIsLoadingNoPen] = useState(false);
  const [noPenHasSearched, setNoPenHasSearched] = useState(false);
  const [noPenTableSearch, setNoPenTableSearch] = useState('');
  const [noPenSectionSortAsc, setNoPenSectionSortAsc] = useState(true);
  const [selectedNoPenStudent, setSelectedNoPenStudent] = useState(null);
  const noPenDialogRef = useRef(null);
  const [formResetKey, setFormResetKey] = useState(0);
  const [liveStatus, setLiveStatus] = useState('');

  const uid = useId();
  const penInputId = `${uid}-inactivate-pen`;
  const noPenClassId = `${uid}-no-pen-class`;
  const noPenSectionId = `${uid}-no-pen-sec`;
  const noPenSearchId = `${uid}-no-pen-search`;
  const noPenTableHeadingId = `${uid}-no-pen-heading`;
  const noPenDialogTitleId = `${uid}-no-pen-dialog-title`;

  const renderClassName = (val) => {
    if (!val) return '—';
    return formatClassDisplay ? formatClassDisplay(val) : val;
  };

  useEffect(() => {
    const el = noPenDialogRef.current;
    if (!el) return;
    if (selectedNoPenStudent) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [selectedNoPenStudent]);

  const resetActionForm = () => {
    setFormResetKey((k) => k + 1);
  };

  const loadWithoutPenStudents = async (grade = noPenClass, section = noPenSection) => {
    setIsLoadingNoPen(true);
    setNoPenHasSearched(true);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.get(`${apiUrl}/students/inactivate/without-pen`, {
        params: { grade, section },
        headers: { Authorization: `Bearer ${token}` },
      });
      const rows = Array.isArray(res.data?.students) ? res.data.students : [];
      setNoPenStudents(rows);
      setNoPenSchoolUdise(res.data?.school?.udise_code || '');
      setAppliedNoPenFilter({ grade, section });
      setLiveStatus(`Loaded ${rows.length} students without PEN in Class ${renderClassName(grade)}, Section ${section}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load students without PEN');
    } finally {
      setIsLoadingNoPen(false);
    }
  };

  const switchMode = (nextMode) => {
    setInactivateMode(nextMode);
    resetActionForm();
    setSelectedNoPenStudent(null);
    if (nextMode === 'withoutPen' && !noPenHasSearched) {
      loadWithoutPenStudents(noPenClass, noPenSection);
    }
  };

  const handleLookup = async (e) => {
    e?.preventDefault?.();
    const cleanPen = penInput.trim();
    if (!cleanPen) {
      setLookupError('Please enter a Student PEN.');
      return;
    }

    setIsLookingUp(true);
    setLookupError('');
    setLookupData(null);
    resetActionForm();

    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.get(`${apiUrl}/students/inactivate/lookup-by-pen`, {
        params: { pen: cleanPen },
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.data?.found) {
        setLookupError('No student record found with this PEN.');
        setLiveStatus('No student record found with this PEN.');
        return;
      }
      setLookupData(res.data);
      const stu = res.data.student || {};
      setLiveStatus(
        res.data.canInactivate
          ? `Loaded ${stu.student_name}. Select a reason and enter the confirmation code to mark inactive.`
          : res.data.blockReason || 'Student cannot be marked inactive.'
      );
    } catch (err) {
      setLookupError(err.response?.data?.message || 'Failed to look up student PEN');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleInactivateCompleted = (resData, overrideStudentId = null) => {
    if (overrideStudentId) {
      setSelectedNoPenStudent(null);
      loadWithoutPenStudents(appliedNoPenFilter.grade, appliedNoPenFilter.section);
    } else {
      setLookupData((prev) =>
        prev
          ? {
              ...prev,
              alreadyInactive: true,
              canInactivate: false,
              blockReason: 'This student is already marked as inactive.',
              student: resData?.student || { ...prev.student, enrollment_status: 'inactive' },
            }
          : null
      );
    }
    resetActionForm();
    setLiveStatus('Student marked as inactive.');
    if (typeof onInactivateSuccess === 'function') onInactivateSuccess();
  };

  const stu = lookupData?.student || null;
  const sch = lookupData?.school || null;
  const prevS = lookupData?.previousSchooling || null;

  const noPenQueryLower = noPenTableSearch.trim().toLowerCase();
  const filteredNoPenRows = (noPenQueryLower
    ? noPenStudents.filter((s) =>
        [s.student_name, s.father_name, s.mother_name, s.grade, s.section]
          .some((v) => String(v || '').toLowerCase().includes(noPenQueryLower))
      )
    : [...noPenStudents]
  ).sort((a, b) => {
    const cmp = String(a.section || 'A').localeCompare(String(b.section || 'A'));
    return noPenSectionSortAsc ? cmp : -cmp;
  });

  return (
    <section className="space-y-4" aria-label="Inactivate Student Module">
      <div className="sr-only" aria-live="polite">
        {liveStatus}
      </div>

      {/* Header Bar with With PEN / Without PEN switch matching UDISE+ screenshots */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base sm:text-lg font-bold text-[#1B2559]">
            {inactivateMode === 'withoutPen'
              ? 'Inactivate Student Module ( Without PEN )'
              : 'Inactivate Student Module ( With PEN )'}
          </h3>
          <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => switchMode('withPen')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                inactivateMode === 'withPen' ? 'bg-[#1E4E8C] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              With PEN
            </button>
            <button
              type="button"
              onClick={() => switchMode('withoutPen')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                inactivateMode === 'withoutPen' ? 'bg-[#1E4E8C] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Without PEN
            </button>
          </div>
        </div>
        {typeof onBack === 'function' && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#1B2559] hover:text-[#0D6EFD] tracking-wide cursor-pointer"
          >
            <FaChevronLeft aria-hidden="true" className="text-[10px]" />
            <span>BACK</span>
          </button>
        )}
      </div>

      {/* ==================== WITH PEN MODE ==================== */}
      {inactivateMode === 'withPen' && (
        <>

      {/* PEN Lookup Card */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-3">
        <search>
          <form onSubmit={handleLookup} className="udise-form flex flex-wrap items-center gap-3">
            <label htmlFor={penInputId} className="text-xs font-bold text-slate-800">
              Student PEN
            </label>
            <input
              id={penInputId}
              type="text"
              required
              value={penInput}
              onChange={(e) => setPenInput(e.target.value)}
              placeholder="Enter Student PEN"
              className="w-48 sm:w-56 h-9 px-3 rounded border border-slate-300 text-xs font-mono text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
            />
            <button
              type="submit"
              disabled={isLookingUp}
              className="h-9 px-4 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isLookingUp ? <FaSpinner className="animate-spin text-[11px]" /> : null}
              <span>Go</span>
            </button>
          </form>
        </search>

        {lookupError && (
          <div className="rounded-md bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <FaExclamationCircle className="shrink-0" />
            <span>{lookupError}</span>
          </div>
        )}
      </div>

      {/* 2-Column Workspace Card matching screenshot */}
      {stu && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT PANEL: Student Details Table + Footer Stamp */}
          <div className="xl:col-span-8 bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900">
                Student Details (as Per School record/School Admission Register)
              </span>
              <span className="text-slate-700 font-semibold font-mono">PEN : {stu.pen_number || '—'}</span>
            </div>

            {!lookupData.canInactivate && lookupData.blockReason && (
              <div className="rounded-md bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
                <FaExclamationCircle className="shrink-0 mt-0.5" />
                <span>{lookupData.blockReason}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-200">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200 w-36">
                      Current Status
                    </th>
                    <td colSpan={3} className="px-3 py-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase ${statusPillClasses(
                          stu.enrollment_status
                        )}`}
                      >
                        {stu.enrollment_status || 'ACTIVE'}
                      </span>
                    </td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Student&apos;s Name
                    </th>
                    <td className="px-3 py-2 font-semibold text-slate-900 uppercase border-r border-slate-200">
                      {stu.student_name || '—'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200 w-44">
                      Date of Birth <span className="text-[10px] font-normal">(DD/MM/YYYY)</span>
                    </th>
                    <td className="px-3 py-2 text-slate-800">{formatDateLabel(stu.date_of_birth)}</td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Name as per AADHAAR
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase border-r border-slate-200">
                      {stu.aadhaar_name || '—'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Gender
                    </th>
                    <td className="px-3 py-2 text-slate-800">{stu.gender || '—'}</td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Father&apos;s Name
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase border-r border-slate-200">
                      {stu.father_name || '—'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Current Class/Section
                    </th>
                    <td className="px-3 py-2 text-slate-800">
                      {renderClassName(stu.grade)} / {stu.section || 'A'}
                    </td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Mother&apos;s Name
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase border-r border-slate-200">
                      {stu.mother_name || '—'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Initialised at SDMS
                    </th>
                    <td className="px-3 py-2 text-slate-800">
                      {stu.initialised_sdms_year || formatShortSession(stu.academic_session)}
                    </td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      AADHAAR Number
                    </th>
                    <td className="px-3 py-2 font-mono text-slate-800 border-r border-slate-200">
                      {maskAadhaar(stu.aadhar_number)}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Last Schooling Year
                    </th>
                    <td className="px-3 py-2 text-slate-800">{formatShortSession(stu.academic_session)}</td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      AADHAAR Status
                    </th>
                    <td className="px-3 py-2 font-medium text-emerald-700 border-r border-slate-200">
                      {stu.aadhaar_status || 'Pending'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Student State Code
                    </th>
                    <td className="px-3 py-2 text-slate-800">{stu.state_code || '-'}</td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      APAAR Status
                    </th>
                    <td colSpan={3} className="px-3 py-2 font-medium text-emerald-700">
                      {stu.apaar_status || 'Pending'}
                    </td>
                  </tr>

                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Current Schooling
                    </th>
                    <td colSpan={3} className="px-3 py-2 font-semibold text-slate-900 uppercase">
                      {sch?.name || schoolName || '—'}
                      {sch?.udise_code ? ` ( UDISE Code : ${sch.udise_code} )` : ''}
                    </td>
                  </tr>

                  <tr>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-semibold text-slate-600 border-r border-slate-200">
                      Previous Schooling
                    </th>
                    <td colSpan={3} className="px-3 py-2 font-semibold text-slate-900 uppercase">
                      {prevS?.school_name || sch?.name || '—'}
                      {(prevS?.udise_code || sch?.udise_code)
                        ? ` ( UDISE Code : ${prevS?.udise_code || sch?.udise_code} )`
                        : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="text-[11px] text-slate-600 pt-1">
              Student Details Last Updated By :{' '}
              <span className="font-mono font-semibold text-slate-800">
                {stu.inactive_marked_by || sch?.udise_code || 'School Admin'}
              </span>{' '}
              on {formatDateTimeLabel(stu.updated_at || stu.created_at)}
            </div>
          </div>

          {/* RIGHT PANEL: Inactivate Controls matching screenshot */}
          <div className="xl:col-span-4 bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-3">
            <h4 className="text-xs sm:text-sm font-bold text-[#D93025]">
              Do you want to mark the student as inactive?
            </h4>

            <UdiseInactivateForm
              apiUrl={apiUrl}
              studentId={lookupData?.student?.id}
              enabled={Boolean(lookupData?.canInactivate)}
              resetKey={formResetKey}
              onSuccess={(resData) => handleInactivateCompleted(resData, null)}
            />
          </div>
        </div>
      )}
        </>
      )}

      {/* ==================== WITHOUT PEN MODE ==================== */}
      {inactivateMode === 'withoutPen' && (
        <div className="space-y-4">
          {/* Class & Section Filter Card */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-4">
            <search>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadWithoutPenStudents(noPenClass, noPenSection);
                }}
                className="udise-form flex flex-wrap items-end gap-3"
              >
                <div className="w-36 sm:w-44">
                  <label htmlFor={noPenClassId} className="block text-xs font-bold text-slate-800 mb-1">
                    Class
                  </label>
                  <select
                    id={noPenClassId}
                    value={noPenClass}
                    onChange={(e) => {
                      const nextClass = e.target.value;
                      setNoPenClass(nextClass);
                      setNoPenSection(getSections(nextClass)[0] || 'A');
                    }}
                    className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 outline-none focus:border-[#1E4E8C]"
                  >
                    {activeClassList.map((c) => (
                      <option key={c.name} value={c.name}>
                        {renderClassName(c.name)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-36 sm:w-44">
                  <label htmlFor={noPenSectionId} className="block text-xs font-bold text-slate-800 mb-1">
                    Section
                  </label>
                  <select
                    id={noPenSectionId}
                    value={noPenSection}
                    onChange={(e) => setNoPenSection(e.target.value)}
                    className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 outline-none focus:border-[#1E4E8C]"
                  >
                    {getSections(noPenClass).map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={isLoadingNoPen}
                  className="h-9 px-4 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>Search</span>
                  <FaSearch aria-hidden="true" className="text-[11px]" />
                </button>
              </form>
            </search>
          </div>

          {/* 7-Column Results Card matching UDISE+ Without-PEN Screenshot */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-700 font-medium">
                Class: <strong className="text-slate-900">{renderClassName(appliedNoPenFilter.grade)}</strong>, Section:{' '}
                <strong className="text-slate-900">{appliedNoPenFilter.section}</strong>
              </div>

              <search className="w-full sm:w-52 relative">
                <label htmlFor={noPenSearchId} className="sr-only">
                  Search loaded students without PEN
                </label>
                <input
                  id={noPenSearchId}
                  type="search"
                  value={noPenTableSearch}
                  onChange={(e) => setNoPenTableSearch(e.target.value)}
                  placeholder="Search"
                  className="w-full h-8 pl-3 pr-8 rounded border border-slate-300 text-xs text-slate-800 outline-none focus:border-[#1E4E8C]"
                />
                <FaSearch aria-hidden="true" className="absolute right-2.5 top-2.5 text-slate-400 text-xs pointer-events-none" />
              </search>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div
                tabIndex={0}
                role="region"
                aria-labelledby={noPenTableHeadingId}
                className="overflow-x-auto max-h-[460px]"
              >
                <span id={noPenTableHeadingId} className="sr-only">
                  Students Without PEN List
                </span>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#EAEFF5] text-[#1B2559] z-10 border-b border-slate-300">
                    <tr className="divide-x divide-slate-200">
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[240px]">
                        Student&apos;s Name (as Per School record/School Admission Register)
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[90px]">Class</th>
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[90px]">
                        <button
                          type="button"
                          onClick={() => setNoPenSectionSortAsc((v) => !v)}
                          className="inline-flex items-center gap-1 font-bold text-[#1B2559] cursor-pointer"
                        >
                          <span>Section</span>
                          {noPenSectionSortAsc ? (
                            <FaArrowUp aria-hidden="true" className="text-[10px]" />
                          ) : (
                            <FaArrowDown aria-hidden="true" className="text-[10px]" />
                          )}
                        </button>
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[130px]">UDISE Code</th>
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[170px]">Father&apos;s Name</th>
                      <th scope="col" className="px-3.5 py-3 font-bold min-w-[170px]">Mother&apos;s Name</th>
                      <th scope="col" className="px-3.5 py-3 font-bold text-center min-w-[110px]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {isLoadingNoPen ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                          Loading students without PEN...
                        </td>
                      </tr>
                    ) : filteredNoPenRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-14 text-center">
                          <div className="flex flex-col items-center justify-center gap-2 text-[#168A8C]">
                            <FaRegFrown aria-hidden="true" className="text-4xl opacity-90" />
                            <p className="text-base font-semibold">Sorry, No Record Found</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredNoPenRows.map((row) => (
                        <tr key={row.id} className="divide-x divide-slate-100 hover:bg-blue-50/30">
                          <td className="px-3.5 py-2.5 font-bold text-slate-900 uppercase">{row.student_name}</td>
                          <td className="px-3.5 py-2.5 font-semibold text-slate-800">{renderClassName(row.grade)}</td>
                          <td className="px-3.5 py-2.5 text-slate-700">{row.section || 'A'}</td>
                          <td className="px-3.5 py-2.5 font-mono text-slate-700">{row.udise_code || noPenSchoolUdise || '—'}</td>
                          <td className="px-3.5 py-2.5 text-slate-700 uppercase">{row.father_name || '—'}</td>
                          <td className="px-3.5 py-2.5 text-slate-700 uppercase">{row.mother_name || '—'}</td>
                          <td className="px-3.5 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                resetActionForm();
                                setSelectedNoPenStudent(row);
                              }}
                              className="px-3 py-1 rounded bg-[#B91C2B] hover:bg-[#991B1B] text-white text-[11px] font-bold cursor-pointer"
                            >
                              Inactivate
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Native Confirmation Dialog for Without-PEN Student Inactivation */}
          <dialog
            ref={noPenDialogRef}
            aria-labelledby={noPenDialogTitleId}
            onCancel={() => setSelectedNoPenStudent(null)}
            className="udise-dialog m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
          >
            <div className="bg-[#B91C2B] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 id={noPenDialogTitleId} className="text-sm font-bold">
                Do you want to mark the student as inactive?
              </h3>
              <button
                type="button"
                onClick={() => setSelectedNoPenStudent(null)}
                aria-label="Close inactivate student dialog"
                className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              {selectedNoPenStudent && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <div className="font-bold text-slate-900 uppercase">{selectedNoPenStudent.student_name}</div>
                  <div className="text-slate-600">
                    Class {renderClassName(selectedNoPenStudent.grade)} ({selectedNoPenStudent.section || 'A'}) | Father:{' '}
                    {selectedNoPenStudent.father_name || '—'}
                  </div>
                </div>
              )}

              <UdiseInactivateForm
                apiUrl={apiUrl}
                studentId={selectedNoPenStudent?.id}
                enabled={Boolean(selectedNoPenStudent?.id)}
                resetKey={formResetKey}
                onSuccess={(resData) => handleInactivateCompleted(resData, selectedNoPenStudent?.id)}
                onCancel={() => setSelectedNoPenStudent(null)}
              />
            </div>
          </dialog>
        </div>
      )}
    </section>
  );
};

export default InactivateStudentPanel;
