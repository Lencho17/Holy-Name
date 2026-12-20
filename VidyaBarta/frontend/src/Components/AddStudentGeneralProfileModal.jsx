import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import {
  FaAngleLeft,
  FaCheckCircle,
  FaExclamationCircle,
  FaQuestionCircle,
  FaSave,
  FaSpinner,
} from 'react-icons/fa';

const RULE_GUIDANCE = {
  '4.1.1': 'Enter the student’s full legal name in capital/title letters (First Middle Last Name) exactly as recorded in the School Admission Register.',
  '4.1.3': 'Date of Birth must match the School Admission Register / Birth Certificate (Nep 2020 Age Matrix: 6+ years recommended for Class I as of April 1).',
  '4.1.4': 'Enter Mother’s full name as recorded in the admission register. Required unless Parent Status is Father Only / Orphan.',
  '4.1.5': 'Enter Father’s full name as recorded in the admission register. Required unless Parent Status is Mother Only / Orphan.',
  '4.1.6': 'Enter Legal Guardian’s name if parent details are unavailable or guardian is the primary point of contact.',
  '4.1.7': 'Enter the student’s valid 12-digit UIDAI AADHAAR number (numbers only, no spaces). Use "Check AADHAAR Number Availability" above to prevent duplicates.',
  '4.1.8': 'Enter the exact spelling of the student’s name printed on the AADHAAR card for UIDAI demographic verification.',
  '4.1.9': 'Enter the official Admission Date into the present school in DD/MM/YYYY format.',
  'age-matrix': 'Age Matrix Guideline: Nursery (3+), LKG (4+), UKG (5+), Class I (6+), advancing by 1 year per subsequent class.',
};

const PARENT_STATUS_OPTIONS = [
  'Both Parents Alive',
  'Single Parent - Mother',
  'Single Parent - Father',
  'Orphan / Guardian Only',
  'Parents Separated / Divorced',
];

const GENDER_OPTIONS = ['Male', 'Female', 'Transgender'];

const calculateAgeFromDob = (dobStr) => {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  const mDiff = now.getMonth() - dob.getMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < dob.getDate())) {
    years -= 1;
  }
  return years >= 0 ? years : null;
};

const AddStudentGeneralProfileModal = ({
  isOpen,
  onClose,
  formData,
  setFormData,
  onSubmit,
  isSaving,
  apiUrl,
  activeClassList = [],
  resolveSectionsForClass,
  formatClassDisplay,
}) => {
  const dialogRef = useRef(null);
  const firstInputRef = useRef(null);
  const formRef = useRef(null);
  const baseId = useId();

  const [checkAadhaarEnabled, setCheckAadhaarEnabled] = useState(false);
  const [aadhaarLookupInput, setAadhaarLookupInput] = useState('');
  const [aadhaarLookupLoading, setAadhaarLookupLoading] = useState(false);
  const [aadhaarLookupResult, setAadhaarLookupResult] = useState(null);

  const [activeRuleKey, setActiveRuleKey] = useState(null);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [showRegisterExtras, setShowRegisterExtras] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setTouched({});
      setSubmitAttempted(false);
      setActiveRuleKey(null);
      setAadhaarLookupResult(null);
      setLiveStatus('');
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleClose = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    if (onClose) onClose();
  };

  const updateField = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const markBlurred = (field) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const validateFields = (data) => {
    const errors = {};
    if (!String(data.name || '').trim()) {
      errors.name = 'Error: Enter the student’s full name as per the admission register.';
    }
    if (!String(data.gender || '').trim()) {
      errors.gender = 'Error: Select the student’s gender.';
    }
    if (!String(data.dob || '').trim()) {
      errors.dob = 'Error: Select the student’s date of birth.';
    }
    const cleanAadhaar = String(data.aadharNumber || '').replace(/\s+/g, '').trim();
    if (cleanAadhaar && !/^\d{12}$/.test(cleanAadhaar)) {
      errors.aadharNumber = 'Error: Enter a valid 12-digit numeric AADHAAR number.';
    }
    const cleanPhone = String(data.phone || '').replace(/[^0-9]/g, '').trim();
    if (cleanPhone && cleanPhone.length !== 10) {
      errors.phone = 'Error: Enter a valid 10-digit mobile number.';
    }
    const cleanAltPhone = String(data.alternateMobile || '').replace(/[^0-9]/g, '').trim();
    if (cleanAltPhone && cleanAltPhone.length !== 10) {
      errors.alternateMobile = 'Error: Enter a valid 10-digit alternate mobile number.';
    }
    return errors;
  };

  const fieldErrors = validateFields(formData);

  const shouldShowError = (field) => Boolean((touched[field] || submitAttempted) && fieldErrors[field]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setSubmitAttempted(true);
    const errors = validateFields(formData);
    const firstErrKey = Object.keys(errors)[0];

    if (firstErrKey) {
      setLiveStatus(errors[firstErrKey]);
      const el = formRef.current?.querySelector(`[name="${firstErrKey}"]`);
      if (el && typeof el.focus === 'function') {
        el.focus();
      }
      return;
    }

    setLiveStatus('Saving student profile...');
    onSubmit(e);
  };

  const handleCheckAadhaarAvailability = async () => {
    const clean = aadhaarLookupInput.replace(/[^0-9]/g, '').trim();
    if (!/^\d{12}$/.test(clean)) {
      const msg = 'Enter exactly 12 digits before checking AADHAAR availability.';
      setAadhaarLookupResult({ ok: false, message: msg });
      setLiveStatus(msg);
      return;
    }

    setAadhaarLookupLoading(true);
    setAadhaarLookupResult(null);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.get(`${apiUrl}/students/check-aadhaar?aadhaar=${encodeURIComponent(clean)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.available) {
        const msg = `AADHAAR ${clean} is available and not linked to any existing student.`;
        setAadhaarLookupResult({ ok: true, available: true, cleanAadhaar: clean, message: msg });
        setLiveStatus(msg);
      } else {
        const existing = res.data?.matches?.[0];
        const msg = existing
          ? `Already registered to ${existing.student_name} (${existing.grade || 'Class'} ${existing.section || ''}, ID: ${existing.admission_id || '—'}).`
          : `AADHAAR ${clean} already exists in the student directory.`;
        setAadhaarLookupResult({ ok: true, available: false, cleanAadhaar: clean, message: msg });
        setLiveStatus(msg);
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to verify AADHAAR availability right now.';
      setAadhaarLookupResult({ ok: false, message: msg });
      setLiveStatus(msg);
    } finally {
      setAadhaarLookupLoading(false);
    }
  };

  const sections = resolveSectionsForClass ? resolveSectionsForClass(formData.classLevel) : ['A', 'B', 'C', 'D'];
  const effectiveSection = sections.includes(formData.section) ? formData.section : (sections[0] || 'A');
  const displayClass = formatClassDisplay ? formatClassDisplay(formData.classLevel || 'I') : (formData.classLevel || 'I');
  const calculatedAge = calculateAgeFromDob(formData.dob);

  const renderRuleButton = (ruleKey, label = `[Refer Rule: ${ruleKey}]`) => (
    <button
      type="button"
      onClick={() => setActiveRuleKey((prev) => (prev === ruleKey ? null : ruleKey))}
      className="text-[11px] font-medium text-[#1d63b8] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 rounded px-0.5 cursor-pointer"
    >
      {label}
    </button>
  );

  const fieldId = (name) => `${baseId}-${name}`;

  return (
    <dialog
      ref={dialogRef}
      closedBy="closerequest"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClose={() => {
        if (isOpen && onClose) onClose();
      }}
      aria-labelledby={fieldId('title')}
      className="udise-dialog fixed inset-0 m-auto w-[min(96vw,1180px)] max-h-[94vh] rounded-md border border-slate-300 bg-[#F7F9FC] p-0 shadow-2xl backdrop:bg-slate-900/55 overflow-hidden"
    >
      <div className="flex flex-col max-h-[94vh] bg-[#F7F9FC]">
        {/* Top UDISE Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#EBF3FB] px-4 py-2.5 border-b border-[#CFE0F0] text-xs text-slate-800">
          <div className="flex flex-wrap items-center gap-4">
            <h1 id={fieldId('title')} className="sr-only">
              Add Student to Class - General Profile
            </h1>

            <div className="flex items-center gap-1.5">
              <label htmlFor={fieldId('top-class')} className="font-semibold text-[#1E4F8F] underline">
                Class -
              </label>
              <select
                id={fieldId('top-class')}
                value={formData.classLevel || ''}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  const nextSecs = resolveSectionsForClass ? resolveSectionsForClass(nextClass) : ['A'];
                  setFormData((prev) => ({
                    ...prev,
                    classLevel: nextClass,
                    section: nextSecs[0] || 'A',
                  }));
                }}
                className="bg-transparent font-semibold text-[#1E4F8F] underline border-b border-transparent focus:border-[#1E4F8F] cursor-pointer py-0.5 pr-1"
              >
                {!formData.classLevel && <option value="">Select Class</option>}
                {activeClassList.map((c) => (
                  <option key={c.name} value={c.name}>
                    {formatClassDisplay ? formatClassDisplay(c.name) : c.name}
                  </option>
                ))}
              </select>
              {displayClass && <span className="sr-only">{displayClass}</span>}
            </div>

            <span className="text-slate-300">|</span>

            <div className="flex items-center gap-1.5">
              <label htmlFor={fieldId('top-section')} className="font-semibold text-[#1E4F8F] underline">
                Section -
              </label>
              <select
                id={fieldId('top-section')}
                value={effectiveSection}
                onChange={(e) => updateField('section', e.target.value)}
                className="bg-transparent font-semibold text-[#1E4F8F] underline border-b border-transparent focus:border-[#1E4F8F] cursor-pointer py-0.5 pr-1"
              >
                {sections.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-slate-300">|</span>

            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <label htmlFor={fieldId('academic-session')}>Academic Year :</label>
              <select
                id={fieldId('academic-session')}
                value={formData.academicSession || '2026-2027'}
                onChange={(e) => updateField('academicSession', e.target.value)}
                className="bg-transparent font-bold text-slate-900 cursor-pointer py-0.5"
              >
                <option value="2025-2026">2025-26</option>
                <option value="2026-2027">2026-27</option>
                <option value="2027-2028">2027-28</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1 font-bold text-xs text-[#1E4F8F] hover:text-blue-900 hover:underline px-2 py-1 rounded cursor-pointer"
          >
            <FaAngleLeft size={13} /> BACK
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          ref={formRef}
          noValidate
          onSubmit={handleFormSubmit}
          className="udise-form overflow-y-auto flex-1 p-3 sm:p-4 space-y-3"
        >
          {/* Check AADHAAR Number Availability Card */}
          <div className="bg-white border border-slate-200 rounded px-3.5 py-2.5 flex flex-wrap items-center gap-3 shadow-2xs">
            <label
              htmlFor={fieldId('check-aadhaar-toggle')}
              className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer select-none"
            >
              <input
                id={fieldId('check-aadhaar-toggle')}
                type="checkbox"
                checked={checkAadhaarEnabled}
                aria-controls={fieldId('aadhaar-check-panel')}
                aria-expanded={checkAadhaarEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setCheckAadhaarEnabled(next);
                  setAadhaarLookupResult(null);
                  if (next && !aadhaarLookupInput && formData.aadharNumber) {
                    setAadhaarLookupInput(formData.aadharNumber);
                  }
                }}
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <span>Check AADHAAR Number Availability</span>
            </label>

            <div id={fieldId('aadhaar-check-panel')} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                disabled={!checkAadhaarEnabled}
                value={aadhaarLookupInput}
                onChange={(e) => setAadhaarLookupInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                placeholder="Enter AADHAAR Number"
                aria-label="Enter AADHAAR Number to check availability"
                className={`h-8 w-52 px-2.5 text-xs border rounded transition-colors ${
                  checkAadhaarEnabled
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-[#E9EEF2] border-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              />
              <button
                type="button"
                disabled={!checkAadhaarEnabled || aadhaarLookupLoading}
                onClick={handleCheckAadhaarAvailability}
                className={`h-8 px-3.5 text-xs font-semibold rounded border transition-colors inline-flex items-center gap-1.5 ${
                  checkAadhaarEnabled
                    ? 'bg-[#1d63b8] border-[#1d63b8] text-white hover:bg-[#174f94] cursor-pointer'
                    : 'bg-[#DCE3EA] border-[#CBD5E1] text-slate-500 cursor-not-allowed'
                }`}
              >
                {aadhaarLookupLoading ? <FaSpinner className="animate-spin" size={11} /> : null}
                Go
              </button>

              {aadhaarLookupResult && (
                <div
                  className={`text-xs font-medium px-2.5 py-1 rounded flex items-center gap-2 ${
                    aadhaarLookupResult.available
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  {aadhaarLookupResult.available ? (
                    <>
                      <FaCheckCircle size={12} />
                      <span>{aadhaarLookupResult.message}</span>
                      <button
                        type="button"
                        onClick={() => updateField('aadharNumber', aadhaarLookupResult.cleanAadhaar)}
                        className="underline font-bold text-emerald-800 ml-1 cursor-pointer"
                      >
                        Fill into 4.1.7
                      </button>
                    </>
                  ) : (
                    <>
                      <FaExclamationCircle size={12} />
                      <span>{aadhaarLookupResult.message}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Inline Refer Rule / Age Matrix Help Strip */}
          {activeRuleKey && (
            <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded px-3.5 py-2 text-xs flex items-start justify-between gap-3">
              <div>
                <span className="font-bold uppercase tracking-wide mr-1.5">
                  {activeRuleKey === 'age-matrix' ? 'Age Matrix' : `Rule ${activeRuleKey}`}:
                </span>
                <span>{RULE_GUIDANCE[activeRuleKey]}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveRuleKey(null)}
                className="text-blue-700 font-bold hover:underline flex-shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Main Card: General Profile */}
          <fieldset className="bg-white border border-slate-200 rounded p-3.5 sm:p-4 shadow-2xs">
            <legend className="px-1.5 text-base font-semibold text-slate-800">General Profile</legend>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-1">
              {/* 4.1.1 Student's Name */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 text-[11.5px] leading-snug text-slate-700">
                  <label htmlFor={fieldId('name')} className="font-semibold text-slate-800">
                    4.1.1 Student&apos;s Name <span className="text-red-600" aria-hidden="true">*</span>{' '}
                    <span className="font-normal text-slate-500">
                      (as Per School record/School Admission Register)
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveRuleKey('4.1.1')}
                    aria-label="Info for 4.1.1 Student's Name"
                    className="text-red-700 hover:text-red-800 inline-flex items-center cursor-pointer"
                  >
                    <FaQuestionCircle size={12} />
                  </button>
                  {renderRuleButton('4.1.1')}
                </div>
                <div>
                  <input
                    ref={firstInputRef}
                    autoFocus
                    id={fieldId('name')}
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="FIRST MIDDLE LAST NAME"
                    value={formData.name || ''}
                    onChange={(e) => updateField('name', e.target.value)}
                    onBlur={() => markBlurred('name')}
                    aria-invalid={shouldShowError('name') ? 'true' : 'false'}
                    data-error={fieldId('name-err')}
                    className={`w-full h-9 px-3 text-xs sm:text-sm border rounded ${
                      shouldShowError('name') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                    }`}
                  />
                  {shouldShowError('name') && (
                    <p id={fieldId('name-err')} className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.name}
                    </p>
                  )}
                </div>
              </div>

              {/* 4.1.2 Gender */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <label htmlFor={fieldId('gender')} className="text-[11.5px] leading-snug text-slate-700 font-semibold">
                  4.1.2 Gender <span className="text-red-600" aria-hidden="true">*</span>{' '}
                  <span className="font-normal text-slate-500">
                    (as Per School record/School Admission Register)
                  </span>
                </label>
                <div>
                  <select
                    id={fieldId('gender')}
                    name="gender"
                    required
                    value={formData.gender || ''}
                    onChange={(e) => updateField('gender', e.target.value)}
                    onBlur={() => markBlurred('gender')}
                    aria-invalid={shouldShowError('gender') ? 'true' : 'false'}
                    className={`w-full h-9 px-2.5 text-xs sm:text-sm border rounded bg-white ${
                      shouldShowError('gender') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                    }`}
                  >
                    <option value="">Select</option>
                    {GENDER_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  {shouldShowError('gender') && (
                    <p className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.gender}
                    </p>
                  )}
                </div>
              </div>

              {/* 4.1.3 Date of Birth */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] leading-snug text-slate-700">
                  <label htmlFor={fieldId('dob')} className="font-semibold text-slate-800">
                    4.1.3 Date of Birth <span className="text-red-600" aria-hidden="true">*</span>{' '}
                    <span className="font-normal text-slate-500">
                      (as Per School record/School Admission Register) (DD/MM/YYYY)
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveRuleKey((prev) => (prev === 'age-matrix' ? null : 'age-matrix'))}
                    className="bg-[#6D5BD0] hover:bg-[#5B48C4] text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-xs cursor-pointer"
                  >
                    Age Matrix
                  </button>
                  {renderRuleButton('4.1.3')}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <input
                      id={fieldId('dob')}
                      name="dob"
                      type="date"
                      required
                      value={formData.dob || ''}
                      onChange={(e) => updateField('dob', e.target.value)}
                      onBlur={() => markBlurred('dob')}
                      aria-invalid={shouldShowError('dob') ? 'true' : 'false'}
                      className={`w-full h-9 px-3 text-xs sm:text-sm border rounded ${
                        shouldShowError('dob') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                      }`}
                    />
                    {calculatedAge !== null && (
                      <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-2 py-1 whitespace-nowrap">
                        {calculatedAge} yrs
                      </span>
                    )}
                  </div>
                  {shouldShowError('dob') && (
                    <p className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.dob}
                    </p>
                  )}
                </div>
              </div>

              {/* Student's Parent Status */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <label htmlFor={fieldId('parentStatus')} className="text-[11.5px] font-semibold text-slate-800">
                  Student&apos;s Parent Status
                </label>
                <select
                  id={fieldId('parentStatus')}
                  name="parentStatus"
                  value={formData.parentStatus || ''}
                  onChange={(e) => updateField('parentStatus', e.target.value)}
                  className="w-full h-9 px-2.5 text-xs sm:text-sm border border-slate-300 rounded bg-white"
                >
                  <option value="">Select</option>
                  {PARENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4.1.4 Mother's Name */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('motherName')} className="font-semibold">
                    4.1.4 Mother&apos;s Name
                  </label>
                  {renderRuleButton('4.1.4')}
                </div>
                <input
                  id={fieldId('motherName')}
                  name="motherName"
                  type="text"
                  value={formData.motherName || ''}
                  onChange={(e) => updateField('motherName', e.target.value)}
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                />
              </div>

              {/* 4.1.5 Father's Name */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('fatherName')} className="font-semibold">
                    4.1.5 Father&apos;s Name
                  </label>
                  {renderRuleButton('4.1.5')}
                </div>
                <input
                  id={fieldId('fatherName')}
                  name="fatherName"
                  type="text"
                  value={formData.fatherName || ''}
                  onChange={(e) => updateField('fatherName', e.target.value)}
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                />
              </div>

              {/* Student State Code */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <label htmlFor={fieldId('stateCode')} className="text-[11.5px] font-semibold text-slate-800">
                  Student State Code
                </label>
                <input
                  id={fieldId('stateCode')}
                  name="stateCode"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={formData.stateCode || ''}
                  onChange={(e) => updateField('stateCode', e.target.value)}
                  placeholder="Optional state student ID"
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded bg-[#E4E8EC] focus:bg-white transition-colors"
                />
              </div>

              {/* 4.1.6 Guardian's Name */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('guardianName')} className="font-semibold">
                    4.1.6 Guardian&apos;s Name
                  </label>
                  {renderRuleButton('4.1.6')}
                </div>
                <input
                  id={fieldId('guardianName')}
                  name="guardianName"
                  type="text"
                  value={formData.guardianName || ''}
                  onChange={(e) => updateField('guardianName', e.target.value)}
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                />
              </div>

              {/* 4.1.7 AADHAAR Number of Student */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('aadharNumber')} className="font-semibold">
                    4.1.7 AADHAAR Number of Student
                  </label>
                  {renderRuleButton('4.1.7')}
                </div>
                <div>
                  <input
                    id={fieldId('aadharNumber')}
                    name="aadharNumber"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    pattern="\d{12}"
                    autoCorrect="off"
                    spellCheck={false}
                    value={formData.aadharNumber || ''}
                    onChange={(e) => updateField('aadharNumber', e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                    onBlur={() => markBlurred('aadharNumber')}
                    aria-invalid={shouldShowError('aadharNumber') ? 'true' : 'false'}
                    className={`w-full h-9 px-3 text-xs sm:text-sm font-mono border rounded ${
                      shouldShowError('aadharNumber') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                    }`}
                  />
                  {shouldShowError('aadharNumber') && (
                    <p className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.aadharNumber}
                    </p>
                  )}
                </div>
              </div>

              {/* 4.1.8 Name of Student as per/in AADHAAR Card */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('aadhaarName')} className="font-semibold">
                    4.1.8 Name of Student as per/in AADHAAR Card
                  </label>
                  {renderRuleButton('4.1.8')}
                </div>
                <input
                  id={fieldId('aadhaarName')}
                  name="aadhaarName"
                  type="text"
                  value={formData.aadhaarName || ''}
                  onChange={(e) => updateField('aadhaarName', e.target.value)}
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                />
              </div>

              {/* 4.1.9 Admission Date in Present School */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-800">
                  <label htmlFor={fieldId('admissionDate')} className="font-semibold">
                    4.1.9 Admission Date (DD/ MM/ YYYY) in Present School
                  </label>
                  {renderRuleButton('4.1.9')}
                </div>
                <input
                  id={fieldId('admissionDate')}
                  name="admissionDate"
                  type="date"
                  value={formData.admissionDate || ''}
                  onChange={(e) => updateField('admissionDate', e.target.value)}
                  className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                />
              </div>

              {/* 4.1.10 (a) Mobile Number */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <label htmlFor={fieldId('phone')} className="text-[11.5px] font-semibold text-slate-800">
                  4.1.10 (a) Mobile Number{' '}
                  <span className="font-normal text-slate-500">(of Student/Parent/Guardian)</span>
                </label>
                <div>
                  <input
                    id={fieldId('phone')}
                    name="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    pattern="\d{10}"
                    value={formData.phone || ''}
                    onChange={(e) => updateField('phone', e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                    onBlur={() => markBlurred('phone')}
                    aria-invalid={shouldShowError('phone') ? 'true' : 'false'}
                    className={`w-full h-9 px-3 text-xs sm:text-sm border rounded ${
                      shouldShowError('phone') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                    }`}
                  />
                  {shouldShowError('phone') && (
                    <p className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.phone}
                    </p>
                  )}
                </div>
              </div>

              {/* 4.1.10 (b) Alternate Mobile Number */}
              <div className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <label htmlFor={fieldId('alternateMobile')} className="text-[11.5px] font-semibold text-slate-800">
                  4.1.10 (b) Alternate Mobile Number{' '}
                  <span className="font-normal text-slate-500">(of Student/Parent/Guardian)</span>
                </label>
                <div>
                  <input
                    id={fieldId('alternateMobile')}
                    name="alternateMobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    pattern="\d{10}"
                    value={formData.alternateMobile || ''}
                    onChange={(e) => updateField('alternateMobile', e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                    onBlur={() => markBlurred('alternateMobile')}
                    aria-invalid={shouldShowError('alternateMobile') ? 'true' : 'false'}
                    className={`w-full h-9 px-3 text-xs sm:text-sm border rounded ${
                      shouldShowError('alternateMobile') ? 'border-red-600 bg-red-50/40' : 'border-slate-300'
                    }`}
                  />
                  {shouldShowError('alternateMobile') && (
                    <p className="mt-1 text-[11px] text-red-700 flex items-center gap-1">
                      <FaExclamationCircle size={11} /> {fieldErrors.alternateMobile}
                    </p>
                  )}
                </div>
              </div>

              {/* 4.1.11 Whether CWSN? */}
              <fieldset className="border border-slate-200 rounded p-3 bg-white flex flex-col justify-between gap-2">
                <legend className="text-[11.5px] font-semibold text-slate-800">4.1.11 Whether CWSN?</legend>
                <div className="flex items-center gap-2.5 pt-0.5">
                  <label
                    htmlFor={fieldId('cwsn-yes')}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded border text-xs font-medium cursor-pointer transition-colors ${
                      formData.isCwsn === true
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      id={fieldId('cwsn-yes')}
                      name="isCwsn"
                      type="radio"
                      checked={formData.isCwsn === true}
                      onChange={() => updateField('isCwsn', true)}
                      className="accent-blue-600 cursor-pointer"
                    />
                    <span>Yes</span>
                  </label>
                  <label
                    htmlFor={fieldId('cwsn-no')}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded border text-xs font-medium cursor-pointer transition-colors ${
                      formData.isCwsn === false
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      id={fieldId('cwsn-no')}
                      name="isCwsn"
                      type="radio"
                      checked={formData.isCwsn !== true}
                      onChange={() => updateField('isCwsn', false)}
                      className="accent-blue-600 cursor-pointer"
                    />
                    <span>No</span>
                  </label>
                </div>
              </fieldset>
            </div>
          </fieldset>

          {/* Optional Register & Address Fields Strip (keeps default view faithful to screenshot) */}
          <div className="bg-white border border-slate-200 rounded">
            <button
              type="button"
              aria-expanded={showRegisterExtras}
              aria-controls={fieldId('register-extras')}
              onClick={() => setShowRegisterExtras((prev) => !prev)}
              className="w-full px-4 py-2 text-left text-xs font-semibold text-[#1E4F8F] hover:bg-slate-50 flex items-center justify-between cursor-pointer"
            >
              <span>Additional School Register &amp; Address Details (Admission ID, Roll No, PEN, Email, Address)</span>
              <span className="text-[11px] font-bold">{showRegisterExtras ? 'Hide ▲' : 'Show ▼'}</span>
            </button>

            {showRegisterExtras && (
              <div
                id={fieldId('register-extras')}
                className="p-3.5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              >
                <div>
                  <label htmlFor={fieldId('admissionId')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Admission ID / SRN
                  </label>
                  <input
                    id={fieldId('admissionId')}
                    name="admissionId"
                    type="text"
                    placeholder="Auto-generated if blank"
                    value={formData.admissionId || ''}
                    onChange={(e) => updateField('admissionId', e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label htmlFor={fieldId('rollNumber')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Roll Number
                  </label>
                  <input
                    id={fieldId('rollNumber')}
                    name="rollNumber"
                    type="text"
                    value={formData.rollNumber || ''}
                    onChange={(e) => updateField('rollNumber', e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label htmlFor={fieldId('penNumber')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    PEN Number (UDISE National PEN)
                  </label>
                  <input
                    id={fieldId('penNumber')}
                    name="penNumber"
                    type="text"
                    inputMode="numeric"
                    value={formData.penNumber || ''}
                    onChange={(e) => updateField('penNumber', e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm font-mono border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label htmlFor={fieldId('bloodGroup')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Blood Group
                  </label>
                  <select
                    id={fieldId('bloodGroup')}
                    name="bloodGroup"
                    value={formData.bloodGroup || ''}
                    onChange={(e) => updateField('bloodGroup', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs sm:text-sm border border-slate-300 rounded bg-white"
                  >
                    <option value="">Select</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={fieldId('email')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    id={fieldId('email')}
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={formData.email || ''}
                    onChange={(e) => updateField('email', e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label htmlFor={fieldId('address')} className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Residential Address
                  </label>
                  <input
                    id={fieldId('address')}
                    name="address"
                    type="text"
                    autoComplete="street-address"
                    value={formData.address || ''}
                    onChange={(e) => updateField('address', e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footer Save Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 bg-[#F7F9FC] sticky bottom-0 pb-1">
            <div role="status" aria-live="polite" className="text-xs text-slate-600 min-h-[18px]">
              {liveStatus}
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 bg-[#166534] hover:bg-[#14532d] text-white font-semibold text-xs sm:text-sm px-5 py-2 rounded shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? <FaSpinner className="animate-spin" size={13} /> : <FaSave size={13} />}
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};

export default AddStudentGeneralProfileModal;
