import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaCalendarAlt,
  FaCloudUploadAlt,
  FaExclamationCircle,
  FaInfoCircle,
  FaSearch,
  FaSpinner,
} from 'react-icons/fa';

const ACADEMIC_YEAR_OPTIONS = ['2026-27', '2025-26', '2024-25', '2023-24'];

const LEAVING_REASONS_WITH_TC = [
  'Transfer / Relocation of Parents',
  'Migrating to Another School',
  'Completed Highest Class in School',
  'Better Academic Opportunity',
  'Health / Personal Reasons',
  'Other Reason',
];

const LEAVING_REASONS_DROPOUT = [
  'Economic / Financial Hardship',
  'Migration with Family',
  'Continuous Absenteeism / Dropped Out',
  'Medical / Health Reasons',
  'Child Engagement / Domestic Support',
  'Other Reason',
];

const formatDateLabel = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s;
};

const formatShortSession = (session) => {
  const str = String(session || '2026-2027').trim();
  const match = str.match(/^(\d{4})-(\d{4})$/);
  if (match) return `${match[1]}-${match[2].slice(-2)}`;
  return str;
};

const isoToDmy = (val) => {
  if (!val) return '';
  const m = String(val).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : val;
};

const dmyOrIsoToIso = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '';
};

const maskAadhaar = (val) => {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  if (!digits) return 'Not Provided';
  return digits.length >= 4 ? `********${digits.slice(-4)}` : digits;
};

const INITIAL_DROPBOX_FORM = {
  leavingType: '',
  academicYearLastStudied: '',
  classLastStudied: '',
  actualLeavingDate: '',
  tcIssueDate: '',
  daysAttended: '',
  reason: '',
};

const SendToDropboxPanel = ({
  apiUrl,
  activeClassList = [],
  formatClassDisplay,
  schoolName = '',
  onDropboxSuccess,
  initialPen = '',
}) => {
  const [penInput, setPenInput] = useState(initialPen);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupData, setLookupData] = useState(null);
  const [formState, setFormState] = useState(INITIAL_DROPBOX_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  const leavingDatePickerRef = useRef(null);
  const tcDatePickerRef = useRef(null);
  const infoDialogRef = useRef(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const uid = useId();
  const penInputId = `${uid}-dropbox-pen`;
  const leavingDateId = `${uid}-leaving-date`;
  const tcDateId = `${uid}-tc-date`;
  const infoTitleId = `${uid}-info-title`;

  const renderClassName = (val) => {
    if (!val) return '—';
    return formatClassDisplay ? formatClassDisplay(val) : val;
  };

  useEffect(() => {
    if (initialPen) {
      setPenInput(initialPen);
    }
  }, [initialPen]);

  useEffect(() => {
    const el = infoDialogRef.current;
    if (!el) return;
    if (infoOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [infoOpen]);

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
    setFormState(INITIAL_DROPBOX_FORM);

    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.get(`${apiUrl}/students/dropbox/lookup-by-pen`, {
        params: { pen: cleanPen },
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.data?.found) {
        setLookupError('No student record found with this PEN.');
        setLiveStatus('No student found with this PEN.');
        return;
      }

      setLookupData(res.data);
      const stu = res.data.student || {};
      setLiveStatus(
        res.data.canSendToDropbox
          ? `Loaded ${stu.student_name}. Complete required leaving details to send to Dropbox.`
          : res.data.blockReason || 'Student is not eligible to be sent to Dropbox from this school.'
      );
    } catch (err) {
      setLookupError(err.response?.data?.message || 'Failed to look up student PEN');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleLeavingTypeChange = (nextType) => {
    setFormState((prev) => ({
      ...prev,
      leavingType: nextType,
      tcIssueDate: nextType === 'left_dropout' ? '' : prev.tcIssueDate,
      reason: '',
    }));
  };

  const handleSubmitDropbox = async (e) => {
    e.preventDefault();
    if (!lookupData?.student?.id || !lookupData.canSendToDropbox) return;

    if (!['left_with_tc', 'left_dropout'].includes(formState.leavingType)) {
      toast.error('Please select Left School With TC or Left School (Dropout).');
      return;
    }
    if (!formState.academicYearLastStudied || !formState.classLastStudied || !formState.actualLeavingDate || !formState.reason) {
      toast.error('Please fill all required fields (*) before submitting.');
      return;
    }
    const isoLeavingDate = dmyOrIsoToIso(formState.actualLeavingDate);
    if (!isoLeavingDate) {
      toast.error('Please enter a valid Actual Date of Leaving in DD/MM/YYYY format.');
      return;
    }
    const isoTcDate = dmyOrIsoToIso(formState.tcIssueDate);
    if (formState.leavingType === 'left_with_tc' && !isoTcDate) {
      toast.error('Please enter a valid Date of Issue of Transfer Certificate (TC) in DD/MM/YYYY format.');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.post(
        `${apiUrl}/students/${lookupData.student.id}/dropbox`,
        {
          leavingType: formState.leavingType,
          academicYearLastStudied: formState.academicYearLastStudied,
          classLastStudied: formState.classLastStudied,
          actualLeavingDate: isoLeavingDate,
          tcIssueDate: formState.leavingType === 'left_with_tc' ? isoTcDate : null,
          daysAttended: formState.daysAttended === '' ? null : Number(formState.daysAttended),
          reason: formState.reason,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(res.data?.message || 'Student sent to Dropbox successfully!');
      setLookupData((prev) =>
        prev
          ? {
              ...prev,
              alreadyInDropbox: true,
              canSendToDropbox: false,
              blockReason: 'This student is already in Dropbox.',
              student: res.data?.student || { ...prev.student, enrollment_status: 'dropbox' },
            }
          : null
      );
      setLiveStatus('Student moved to Dropbox.');
      if (typeof onDropboxSuccess === 'function') onDropboxSuccess();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send student to Dropbox');
    } finally {
      setIsSubmitting(false);
    }
  };

  const stu = lookupData?.student || null;
  const sch = lookupData?.school || null;
  const isFormReady =
    Boolean(lookupData?.canSendToDropbox) &&
    Boolean(formState.leavingType) &&
    Boolean(formState.academicYearLastStudied) &&
    Boolean(formState.classLastStudied) &&
    Boolean(dmyOrIsoToIso(formState.actualLeavingDate)) &&
    (formState.leavingType !== 'left_with_tc' || Boolean(dmyOrIsoToIso(formState.tcIssueDate))) &&
    Boolean(formState.reason);

  const reasonOptions =
    formState.leavingType === 'left_dropout' ? LEAVING_REASONS_DROPOUT : LEAVING_REASONS_WITH_TC;

  return (
    <section className="space-y-4" aria-label="Send Student to Dropbox">
      <div className="sr-only" aria-live="polite">
        {liveStatus}
      </div>

      {/* Top Header + Search Bar matching UDISE+ "Send to Dropbox" reference */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <h3 className="text-lg font-bold text-[#1B2559]">Send to Dropbox</h3>
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6EFD] underline hover:text-[#0B5ED7] italic cursor-pointer"
          >
            <FaInfoCircle aria-hidden="true" className="text-[11px]" />
            <span>Know About Functionality</span>
          </button>
        </div>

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
              className="w-56 h-9 px-3 rounded border border-slate-300 text-xs font-mono text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
            />
            <button
              type="submit"
              disabled={isLookingUp}
              className="h-9 px-4 rounded bg-[#104A7A] hover:bg-[#0D3C63] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isLookingUp ? <FaSpinner className="animate-spin" /> : <FaSearch aria-hidden="true" />}
              <span>GO</span>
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

      {/* Two-Column Details & Required Leaving Form matching reference */}
      {stu && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT PANEL: Student Details */}
          <div className="xl:col-span-7 bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#104A7A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#104A7A]" aria-hidden="true" />
                <span>
                  Student Details (as Per School record/School Admission Register) {formatShortSession(stu.academic_session)}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                  lookupData.canSendToDropbox
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {stu.enrollment_status || 'ACTIVE'}
              </span>
            </div>

            {!lookupData.canSendToDropbox && lookupData.blockReason && (
              <div className="rounded-md bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
                <FaExclamationCircle className="shrink-0 mt-0.5" />
                <span>{lookupData.blockReason}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-200">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200 w-36">
                      PEN
                    </th>
                    <td className="px-3 py-2 font-mono text-slate-900 border-r border-slate-200">{stu.pen_number || '—'}</td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200 w-36">
                      Student&apos;s Name
                    </th>
                    <td className="px-3 py-2 font-semibold text-slate-900 uppercase">{stu.student_name || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      DOB <span className="text-[10px] font-normal">(DD/MM/YYYY)</span>
                    </th>
                    <td className="px-3 py-2 text-slate-800 border-r border-slate-200">{formatDateLabel(stu.date_of_birth)}</td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Name as per AADHAAR
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase">{stu.aadhaar_name || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Gender
                    </th>
                    <td className="px-3 py-2 text-slate-800 border-r border-slate-200">{stu.gender || '—'}</td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Father&apos;s Name
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase">{stu.father_name || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Current Class/Section
                    </th>
                    <td className="px-3 py-2 text-slate-800 border-r border-slate-200">
                      {renderClassName(stu.grade)} / {stu.section || 'A'}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Mother&apos;s Name
                    </th>
                    <td className="px-3 py-2 text-slate-900 uppercase">{stu.mother_name || '—'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Initialised at SDMS
                    </th>
                    <td className="px-3 py-2 text-slate-800 border-r border-slate-200">
                      {stu.initialised_sdms_year || formatShortSession(stu.academic_session)}
                    </td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      AADHAAR Number
                    </th>
                    <td className="px-3 py-2 font-mono text-slate-800">{maskAadhaar(stu.aadhar_number)}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Last Schooling Year
                    </th>
                    <td className="px-3 py-2 text-slate-800 border-r border-slate-200">{formatShortSession(stu.academic_session)}</td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      AADHAAR Status
                    </th>
                    <td className="px-3 py-2 font-medium text-emerald-700">{stu.aadhaar_status || 'Pending'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      APAAR Status
                    </th>
                    <td className="px-3 py-2 font-medium text-emerald-700 border-r border-slate-200">{stu.apaar_status || 'Pending'}</td>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Student State Code
                    </th>
                    <td className="px-3 py-2 text-slate-800">{stu.state_code || '-'}</td>
                  </tr>
                  <tr>
                    <th scope="row" className="bg-slate-50 text-left px-3 py-2 font-bold text-slate-800 border-r border-slate-200">
                      Current Schooling
                    </th>
                    <td colSpan={3} className="px-3 py-2 font-semibold text-slate-900 uppercase">
                      {sch?.udise_code ? `${sch.udise_code} - ` : ''}{sch?.name || schoolName || '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT PANEL: Required Dropbox Details Form */}
          <div className="xl:col-span-5 bg-white rounded-lg border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#104A7A]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#104A7A]" aria-hidden="true" />
              <span>Please enter the required details to send the selected student to Dropbox</span>
            </div>

            <form onSubmit={handleSubmitDropbox} className="udise-form space-y-3 text-xs">
              <fieldset disabled={!lookupData.canSendToDropbox} className="space-y-3 disabled:opacity-60">
                <legend className="sr-only">Dropbox Leaving Details</legend>

                {/* Light-blue Radio Group */}
                <div className="bg-[#EEF3FB] border border-[#CADCF4] rounded px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="dropboxLeavingType"
                      value="left_with_tc"
                      checked={formState.leavingType === 'left_with_tc'}
                      onChange={() => handleLeavingTypeChange('left_with_tc')}
                      className="accent-[#104A7A]"
                    />
                    <span>Left School With TC</span>
                  </label>

                  <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="dropboxLeavingType"
                      value="left_dropout"
                      checked={formState.leavingType === 'left_dropout'}
                      onChange={() => handleLeavingTypeChange('left_dropout')}
                      className="accent-[#104A7A]"
                    />
                    <span>Left School (Dropout)</span>
                  </label>
                </div>

                {/* Form Fields matching exact UDISE+ rows */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <label className="sm:col-span-6 text-[11px] font-semibold text-slate-600 uppercase">
                    Academic Year Last Studied<span className="text-red-600">*</span>
                  </label>
                  <div className="sm:col-span-6">
                    <select
                      required
                      value={formState.academicYearLastStudied}
                      onChange={(e) => setFormState((p) => ({ ...p, academicYearLastStudied: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                    >
                      <option value="">Select</option>
                      {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <label className="sm:col-span-6 text-[11px] font-semibold text-slate-600 uppercase">
                    Class Last Studied at the Time of Leaving<span className="text-red-600">*</span>
                  </label>
                  <div className="sm:col-span-6">
                    <select
                      required
                      value={formState.classLastStudied}
                      onChange={(e) => setFormState((p) => ({ ...p, classLastStudied: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                    >
                      <option value="">Select</option>
                      {activeClassList.map((c) => (
                        <option key={c.name} value={c.name}>
                          {renderClassName(c.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <label htmlFor={leavingDateId} className="block text-[11px] font-semibold text-slate-600 uppercase leading-snug">
                      Actual Date of Leaving the School / After Result Declaration<span className="text-red-600">*</span>
                    </label>
                    <span className="block text-[10px] text-slate-400">(DD/MM/YYYY)</span>
                  </div>
                  <div className="sm:col-span-6 relative flex items-center">
                    <input
                      id={leavingDateId}
                      type="text"
                      required
                      value={formState.actualLeavingDate}
                      onChange={(e) => setFormState((p) => ({ ...p, actualLeavingDate: e.target.value }))}
                      placeholder="DD/MM/YYYY"
                      className="w-full h-9 pl-3 pr-8 rounded border border-slate-300 text-xs text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => leavingDatePickerRef.current?.showPicker?.()}
                      aria-label="Pick Actual Date of Leaving"
                      className="absolute right-2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    >
                      <FaCalendarAlt aria-hidden="true" className="text-xs" />
                    </button>
                    <input
                      ref={leavingDatePickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={dmyOrIsoToIso(formState.actualLeavingDate)}
                      onChange={(e) => setFormState((p) => ({ ...p, actualLeavingDate: isoToDmy(e.target.value) }))}
                      className="sr-only"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <label htmlFor={tcDateId} className="block text-[11px] font-semibold text-slate-600 uppercase leading-snug">
                      Date of Issue of Transfer Certificate (TC)
                      {formState.leavingType === 'left_with_tc' && <span className="text-red-600">*</span>}
                    </label>
                    <span className="block text-[10px] text-slate-400">(DD/MM/YYYY)</span>
                  </div>
                  <div className="sm:col-span-6 relative flex items-center">
                    <input
                      id={tcDateId}
                      type="text"
                      required={formState.leavingType === 'left_with_tc'}
                      disabled={formState.leavingType === 'left_dropout'}
                      value={formState.tcIssueDate}
                      onChange={(e) => setFormState((p) => ({ ...p, tcIssueDate: e.target.value }))}
                      placeholder={formState.leavingType === 'left_dropout' ? 'N/A for Dropout' : 'DD/MM/YYYY'}
                      className="w-full h-9 pl-3 pr-8 rounded border border-slate-300 text-xs text-slate-900 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <button
                      type="button"
                      disabled={formState.leavingType === 'left_dropout'}
                      onClick={() => tcDatePickerRef.current?.showPicker?.()}
                      aria-label="Pick TC Issue Date"
                      className="absolute right-2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer disabled:opacity-40"
                    >
                      <FaCalendarAlt aria-hidden="true" className="text-xs" />
                    </button>
                    <input
                      ref={tcDatePickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={dmyOrIsoToIso(formState.tcIssueDate)}
                      onChange={(e) => setFormState((p) => ({ ...p, tcIssueDate: isoToDmy(e.target.value) }))}
                      className="sr-only"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <label className="sm:col-span-6 text-[11px] font-semibold text-slate-600 uppercase leading-snug">
                    Days Attended in the Class at the Time of Leaving
                  </label>
                  <div className="sm:col-span-6">
                    <input
                      type="number"
                      min="0"
                      max="366"
                      value={formState.daysAttended}
                      onChange={(e) => setFormState((p) => ({ ...p, daysAttended: e.target.value }))}
                      placeholder="Days Attended"
                      className="w-full h-9 px-3 rounded border border-slate-300 text-xs text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <label className="sm:col-span-6 text-[11px] font-semibold text-slate-600 uppercase">
                    Reason <span className="text-red-600">*</span>
                  </label>
                  <div className="sm:col-span-6">
                    <select
                      required
                      value={formState.reason}
                      onChange={(e) => setFormState((p) => ({ ...p, reason: e.target.value }))}
                      className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                    >
                      <option value="">Select</option>
                      {reasonOptions.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex justify-center">
                  <button
                    type="submit"
                    disabled={!isFormReady || isSubmitting}
                    className={`h-9 px-5 rounded text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                      isFormReady && !isSubmitting
                        ? 'bg-[#104A7A] hover:bg-[#0D3C63] cursor-pointer shadow-xs'
                        : 'bg-[#7A94B2] cursor-not-allowed'
                    }`}
                  >
                    {isSubmitting ? <FaSpinner className="animate-spin" /> : <FaCloudUploadAlt aria-hidden="true" />}
                    <span>Submit</span>
                  </button>
                </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}

      {/* Know About Functionality Native Dialog */}
      <dialog
        ref={infoDialogRef}
        aria-labelledby={infoTitleId}
        onCancel={() => setInfoOpen(false)}
        className="udise-dialog m-auto w-full max-w-lg rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
      >
        <div className="bg-[#104A7A] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 id={infoTitleId} className="text-sm font-bold">Send to Dropbox — Functionality &amp; Rules</h3>
          <button
            type="button"
            onClick={() => setInfoOpen(false)}
            aria-label="Close functionality guide"
            className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-5 text-xs text-slate-700 space-y-2.5 leading-relaxed">
          <p>
            <strong>1. School Ownership Rule:</strong> A school can send a student to Dropbox only if the student is currently enrolled in that same school. Students studying in another school or already in Dropbox cannot be modified here.
          </p>
          <p>
            <strong>2. Mandatory Leaving Info:</strong> Before placing a student into Dropbox, you must specify whether they Left School With TC or as a Dropout, along with Academic Year Last Studied, Class Last Studied, Actual Date of Leaving, TC Issue Date (when applicable), Days Attended, and Reason.
          </p>
          <p>
            <strong>3. Transfer Unlock:</strong> Once submitted, the student moves immediately into <strong>Dropbox</strong> status so another school can import them via PEN or Dropbox Student List.
          </p>
          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="px-4 py-1.5 rounded bg-[#104A7A] text-white text-xs font-bold cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
};

export default SendToDropboxPanel;
