import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaArrowLeft,
  FaCalendarAlt,
  FaCheckCircle,
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaClipboardCheck,
  FaExclamationCircle,
  FaFolderOpen,
  FaGlobeAsia,
  FaPhoneAlt,
  FaSearch,
  FaSpinner,
  FaUserPlus,
  FaUsers,
} from 'react-icons/fa';

const INDIAN_STATES_AND_UTS = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const OUTSIDE_STATE_OPTIONS = ['KV/JNV/NAVY', ...INDIAN_STATES_AND_UTS];

const SCOPE_LABELS = {
  within_state: 'Within State',
  outside_state: 'Outside State',
  dropbox_restore: 'Dropbox Restore',
  tentative_admission: 'Tentative List',
};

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

const statusBadgeClasses = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'dropbox') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (s === 'active') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
};

const maskAadhaarShort = (val) => {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  if (!digits) return 'Not Provided';
  return digits.length >= 4 ? `********${digits.slice(-4)}` : digits;
};

const StudentImportModulePanel = ({
  apiUrl,
  activeClassList = [],
  resolveSectionsForClass,
  formatClassDisplay,
  schoolName = '',
  onStudentImported,
  onOpenSendToDropbox,
  initialMode = null,
}) => {
  const [activeCardMode, setActiveCardMode] = useState(initialMode);
  const [liveStatusMsg, setLiveStatusMsg] = useState('');

  // Shared class helper
  const defaultClass = activeClassList?.[0]?.name || 'I';
  const getSections = (grade) => {
    if (typeof resolveSectionsForClass === 'function') {
      const resolved = resolveSectionsForClass(grade);
      if (Array.isArray(resolved) && resolved.length > 0) return resolved;
    }
    return ['A', 'B', 'C'];
  };
  const renderClassName = (val) => {
    if (!val) return '—';
    return formatClassDisplay ? formatClassDisplay(val) : val;
  };

  // --- Card 1: Within-State PEN Search & Import ---
  const [penQuery, setPenQuery] = useState('');
  const [dobQuery, setDobQuery] = useState('');
  const [isSearchingWithin, setIsSearchingWithin] = useState(false);
  const [withinResult, setWithinResult] = useState(null);
  const [withinError, setWithinError] = useState('');
  const [targetPlacement, setTargetPlacement] = useState({
    grade: defaultClass,
    section: getSections(defaultClass)[0] || 'A',
    academicSession: '2026-2027',
    admissionDate: new Date().toISOString().slice(0, 10),
  });
  const [isImportingWithin, setIsImportingWithin] = useState(false);
  const dobPickerRef = useRef(null);

  // Get PEN & DOB Modal + School Contact Details Modal
  const getPenDialogRef = useRef(null);
  const [getPenOpen, setGetPenOpen] = useState(false);
  const [aadhaarLookupForm, setAadhaarLookupForm] = useState({ aadhaar: '', yob: '' });
  const [aadhaarLookupBusy, setAadhaarLookupBusy] = useState(false);
  const [aadhaarLookupResult, setAadhaarLookupResult] = useState(null);
  const [aadhaarLookupErr, setAadhaarLookupErr] = useState('');

  const schoolContactDialogRef = useRef(null);
  const [schoolContactOpen, setSchoolContactOpen] = useState(false);

  // --- Card 1: Import Summary ---
  const [summaryFilter, setSummaryFilter] = useState('all');
  const [summaryData, setSummaryData] = useState({
    totalImported: 0,
    countsByScope: { within_state: 0, outside_state: 0, dropbox_restore: 0, tentative_admission: 0 },
    records: [],
  });
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);

  // --- Card 2: Outside-State Transfer Import ---
  const [outsideStateQuery, setOutsideStateQuery] = useState('');
  const [outsidePenQuery, setOutsidePenQuery] = useState('');
  const [outsideDobQuery, setOutsideDobQuery] = useState('');
  const [isSearchingOutside, setIsSearchingOutside] = useState(false);
  const [outsidePenResult, setOutsidePenResult] = useState(null);
  const [outsidePenError, setOutsidePenError] = useState('');
  const [isImportingOutsidePen, setIsImportingOutsidePen] = useState(false);
  const [showOutsideManualForm, setShowOutsideManualForm] = useState(false);
  const [isSubmittingOutside, setIsSubmittingOutside] = useState(false);
  const outsideDobPickerRef = useRef(null);
  const [contactSchoolInfo, setContactSchoolInfo] = useState(null);
  const [outsideForm, setOutsideForm] = useState({
    previous_state: '',
    previous_school_name: '',
    previous_udise_code: '',
    pen_number: '',
    student_name: '',
    grade: defaultClass,
    section: getSections(defaultClass)[0] || 'A',
    gender: 'Male',
    date_of_birth: '',
    father_name: '',
    mother_name: '',
    contact_number: '',
    aadhar_number: '',
    admission_date: new Date().toISOString().slice(0, 10),
    academic_session: '2026-2027',
    remarks: '',
  });

  // --- Card 3: Dropbox Student List - School ---
  const [dropboxScope, setDropboxScope] = useState('school'); // 'school' | 'global' | 'udise' | 'cascade'
  const [dropboxSchools, setDropboxSchools] = useState([]);
  const [dropboxUdiseInput, setDropboxUdiseInput] = useState('');
  const [dropboxFilterState, setDropboxFilterState] = useState('');
  const [dropboxFilterDistrict, setDropboxFilterDistrict] = useState('');
  const [dropboxFilterBlock, setDropboxFilterBlock] = useState('');
  const [dropboxSelectedSchoolId, setDropboxSelectedSchoolId] = useState('');
  const [dropboxTableSearch, setDropboxTableSearch] = useState('');
  const [dropboxPage, setDropboxPage] = useState(1);
  const [dropboxPageSize, setDropboxPageSize] = useState(10);
  const [dropboxStudents, setDropboxStudents] = useState([]);
  const [isLoadingDropbox, setIsLoadingDropbox] = useState(false);

  // --- Card 4: Tentative Admission List ---
  const [tentativeSearch, setTentativeSearch] = useState('');
  const [tentativeGrade, setTentativeGrade] = useState('');
  const [tentativeList, setTentativeList] = useState([]);
  const [isLoadingTentative, setIsLoadingTentative] = useState(false);
  const [admitCredentialsBanner, setAdmitCredentialsBanner] = useState(null);

  // --- Shared Native Dialog for Confirming Restore/Import/Tentative Admission ---
  const actionDialogRef = useRef(null);
  const [dialogState, setDialogState] = useState({
    open: false,
    kind: '', // 'restoreDropbox' | 'admitTentative'
    item: null,
    grade: defaultClass,
    section: getSections(defaultClass)[0] || 'A',
    academicSession: '2026-2027',
    admissionDate: new Date().toISOString().slice(0, 10),
    penNumber: '',
    submitting: false,
  });

  // Unique IDs
  const uid = useId();
  const withinPenId = `${uid}-within-pen`;
  const withinDobId = `${uid}-within-dob`;
  const outsideStateId = `${uid}-outside-state`;
  const outsidePenId = `${uid}-outside-pen`;
  const outsideDobId = `${uid}-outside-dob`;
  const dropboxUdiseId = `${uid}-dropbox-udise`;
  const dropboxStateId = `${uid}-dropbox-state`;
  const dropboxDistrictId = `${uid}-dropbox-district`;
  const dropboxBlockId = `${uid}-dropbox-block`;
  const dropboxSchoolSelectId = `${uid}-dropbox-school`;
  const dropboxSearchId = `${uid}-dropbox-search`;
  const tentativeSearchId = `${uid}-tentative-search`;
  const summaryHeadingId = `${uid}-summary-heading`;
  const dropboxHeadingId = `${uid}-dropbox-heading`;
  const tentativeHeadingId = `${uid}-tentative-heading`;
  const dialogTitleId = `${uid}-action-dialog-title`;
  const getPenTitleId = `${uid}-get-pen-title`;
  const schoolContactTitleId = `${uid}-school-contact-title`;

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('adminToken')}`,
  });

  useEffect(() => {
    const dialogEl = actionDialogRef.current;
    if (!dialogEl) return;
    if (dialogState.open) {
      if (!dialogEl.open) dialogEl.showModal();
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  }, [dialogState.open]);

  useEffect(() => {
    const el = getPenDialogRef.current;
    if (!el) return;
    if (getPenOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [getPenOpen]);

  useEffect(() => {
    const el = schoolContactDialogRef.current;
    if (!el) return;
    if (schoolContactOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [schoolContactOpen]);

  useEffect(() => {
    if (initialMode) {
      setActiveCardMode(initialMode);
    }
  }, [initialMode]);

  const loadImportSummary = async (scope = summaryFilter) => {
    setIsLoadingSummary(true);
    try {
      const res = await axios.get(`${apiUrl}/students/import/summary`, {
        params: { scope },
        headers: authHeaders(),
      });
      setSummaryData(res.data || { totalImported: 0, countsByScope: {}, records: [] });
      setLiveStatusMsg(`Loaded ${res.data?.records?.length || 0} imported student records.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load import summary');
    } finally {
      setIsLoadingSummary(false);
    }
  };

  const loadDropboxSchools = async () => {
    try {
      const res = await axios.get(`${apiUrl}/students/dropbox-schools`, {
        headers: authHeaders(),
      });
      setDropboxSchools(Array.isArray(res.data?.schools) ? res.data.schools : []);
    } catch {
      // ignore optional school list load error
    }
  };

  const loadDropboxList = async (opts = {}) => {
    setIsLoadingDropbox(true);
    try {
      const nextScope = opts.scope ?? dropboxScope;
      const params = { scope: nextScope };
      if (opts.udiseCode) params.udise_code = opts.udiseCode;
      if (opts.sourceSchoolId) params.source_school_id = opts.sourceSchoolId;
      const res = await axios.get(`${apiUrl}/students/dropbox-list`, {
        params,
        headers: authHeaders(),
      });
      const rows = Array.isArray(res.data?.students) ? res.data.students : [];
      setDropboxStudents(rows);
      setDropboxPage(1);
      setLiveStatusMsg(`Found ${rows.length} dropbox student records.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load dropbox student list');
    } finally {
      setIsLoadingDropbox(false);
    }
  };

  const handleDropboxUdiseSearch = (e) => {
    e.preventDefault();
    const code = dropboxUdiseInput.trim();
    if (!code) {
      toast.error('Please enter a School UDISE Code to search.');
      return;
    }
    setDropboxScope('udise');
    loadDropboxList({ scope: 'global', udiseCode: code });
  };

  const handleDropboxCascadeSearch = (e) => {
    e.preventDefault();
    if (!dropboxSelectedSchoolId) {
      toast.error('Please select State, District, Block, and School.');
      return;
    }
    setDropboxScope('cascade');
    loadDropboxList({ scope: 'global', sourceSchoolId: dropboxSelectedSchoolId });
  };

  const loadTentativeList = async (opts = {}) => {
    setIsLoadingTentative(true);
    try {
      const res = await axios.get(`${apiUrl}/students/tentative-list`, {
        params: {
          search: opts.search ?? tentativeSearch,
          grade: opts.grade ?? tentativeGrade,
        },
        headers: authHeaders(),
      });
      const rows = Array.isArray(res.data?.candidates) ? res.data.candidates : [];
      setTentativeList(rows);
      setLiveStatusMsg(`Found ${rows.length} tentative admission candidates.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load tentative admission list');
    } finally {
      setIsLoadingTentative(false);
    }
  };

  const activateCard = (mode) => {
    setActiveCardMode(mode);
    setAdmitCredentialsBanner(null);
    if (mode === 'summary') loadImportSummary(summaryFilter);
    if (mode === 'dropbox') {
      loadDropboxSchools();
      loadDropboxList({ scope: 'school' });
    }
    if (mode === 'tentative') loadTentativeList();
  };

  // Within-state PEN lookup handler
  const handleWithinStateSearch = async (e) => {
    e.preventDefault();
    const cleanPen = penQuery.trim();
    if (!cleanPen) {
      setWithinError('Please enter a Student PEN.');
      return;
    }
    setIsSearchingWithin(true);
    setWithinError('');
    setWithinResult(null);
    try {
      const normalizedDob = dmyOrIsoToIso(dobQuery) || dobQuery.trim() || undefined;
      const res = await axios.get(`${apiUrl}/students/import/search`, {
        params: { pen: cleanPen, dob: normalizedDob, mode: 'within_state' },
        headers: authHeaders(),
      });
      if (!res.data?.found) {
        setWithinError('No student record found for this PEN in the centralized directory.');
        setLiveStatusMsg('No student record found for this PEN.');
        return;
      }
      setWithinResult(res.data);
      const stuGrade = res.data.student?.grade || defaultClass;
      const secs = getSections(stuGrade);
      setTargetPlacement((prev) => ({
        ...prev,
        grade: stuGrade,
        section: secs[0] || 'A',
      }));
      setLiveStatusMsg(
        res.data.eligible
          ? `Student ${res.data.student?.student_name || cleanPen} is in Dropbox and eligible for import.`
          : res.data.eligibilityMessage || 'Import is not allowed for this student status.'
      );
    } catch (err) {
      setWithinError(err.response?.data?.message || 'Failed to search student PEN');
    } finally {
      setIsSearchingWithin(false);
    }
  };

  const handleGetPenByAadhaar = async (e) => {
    e.preventDefault();
    setAadhaarLookupBusy(true);
    setAadhaarLookupErr('');
    setAadhaarLookupResult(null);
    try {
      const res = await axios.get(`${apiUrl}/students/import/get-pen-by-aadhaar`, {
        params: {
          aadhaar: aadhaarLookupForm.aadhaar,
          yob: aadhaarLookupForm.yob,
        },
        headers: authHeaders(),
      });
      if (!res.data?.found) {
        setAadhaarLookupErr('No matching student found for this AADHAAR & Year of Birth.');
        return;
      }
      setAadhaarLookupResult(res.data.student);
    } catch (err) {
      setAadhaarLookupErr(err.response?.data?.message || 'Lookup failed');
    } finally {
      setAadhaarLookupBusy(false);
    }
  };

  const handleConfirmDropboxTransferImport = async ({ studentId, importScope, placement, sourceSchool, onDone }) => {
    const res = await axios.post(
      `${apiUrl}/students/${studentId}/import`,
      {
        importScope,
        grade: placement.grade,
        section: placement.section,
        academicSession: placement.academicSession || '2026-2027',
        admissionDate: placement.admissionDate || new Date().toISOString().slice(0, 10),
        previousSchoolName: sourceSchool?.name || '',
        previousState: sourceSchool?.state || '',
        previousUdiseCode: sourceSchool?.udise_code || '',
      },
      { headers: authHeaders() }
    );
    toast.success(res.data?.message || 'Student imported into active directory!');
    if (typeof onStudentImported === 'function') onStudentImported();
    if (typeof onDone === 'function') onDone(res.data);
  };

  const handleWithinImportSubmit = async () => {
    if (!withinResult?.student?.id || !withinResult.eligible) return;
    setIsImportingWithin(true);
    try {
      await handleConfirmDropboxTransferImport({
        studentId: withinResult.student.id,
        importScope: 'within_state',
        placement: targetPlacement,
        sourceSchool: withinResult.sourceSchool,
        onDone: () => {
          setWithinResult(null);
          setPenQuery('');
          setDobQuery('');
          setLiveStatusMsg('Student successfully imported into active class.');
        },
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to import student');
    } finally {
      setIsImportingWithin(false);
    }
  };

  const handleOutsidePenSearch = async (e) => {
    e.preventDefault();
    const cleanPen = outsidePenQuery.trim();
    if (!cleanPen) {
      setOutsidePenError('Please enter a Student PEN.');
      return;
    }
    setIsSearchingOutside(true);
    setOutsidePenError('');
    setOutsidePenResult(null);
    setShowOutsideManualForm(false);
    try {
      const normalizedDob = dmyOrIsoToIso(outsideDobQuery) || outsideDobQuery.trim() || undefined;
      const res = await axios.get(`${apiUrl}/students/import/search`, {
        params: {
          pen: cleanPen,
          dob: normalizedDob,
          state: outsideStateQuery || undefined,
          mode: 'outside_state',
        },
        headers: authHeaders(),
      });
      if (!res.data?.found) {
        setOutsidePenError(
          'No student record found in the VidyaBarta centralized database for this PEN. If transferring from an external school outside VidyaBarta, register below.'
        );
        setLiveStatusMsg('No centralized record found for this PEN.');
        return;
      }
      setOutsidePenResult(res.data);
      const stuGrade = res.data.student?.grade || defaultClass;
      setTargetPlacement((prev) => ({
        ...prev,
        grade: stuGrade,
        section: getSections(stuGrade)[0] || 'A',
      }));
      setLiveStatusMsg(
        res.data.eligible
          ? `Student ${res.data.student?.student_name || cleanPen} is in Dropbox and eligible for Outside-State import.`
          : res.data.eligibilityMessage || 'Import is not allowed for this student status.'
      );
    } catch (err) {
      setOutsidePenError(err.response?.data?.message || 'Search failed');
    } finally {
      setIsSearchingOutside(false);
    }
  };

  const handleOutsidePenImportSubmit = async () => {
    if (!outsidePenResult?.student?.id || !outsidePenResult.eligible) return;
    setIsImportingOutsidePen(true);
    try {
      await handleConfirmDropboxTransferImport({
        studentId: outsidePenResult.student.id,
        importScope: 'outside_state',
        placement: targetPlacement,
        sourceSchool: {
          ...(outsidePenResult.sourceSchool || {}),
          state: outsidePenResult.sourceSchool?.state || outsideStateQuery || '',
        },
        onDone: () => {
          setOutsidePenResult(null);
          setOutsidePenQuery('');
          setOutsideDobQuery('');
          setLiveStatusMsg('Outside-state student successfully imported into active class.');
        },
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to import outside-state student');
    } finally {
      setIsImportingOutsidePen(false);
    }
  };

  const handleOutsideManualSubmit = async (e) => {
    e.preventDefault();
    if (!outsideForm.student_name.trim() || !outsideForm.previous_state.trim() || !outsideForm.previous_school_name.trim()) {
      toast.error('Please fill Previous State, Previous School Name, and Student Name.');
      return;
    }
    setIsSubmittingOutside(true);
    try {
      const res = await axios.post(`${apiUrl}/students/import/outside-state`, outsideForm, {
        headers: authHeaders(),
      });
      toast.success(res.data?.message || 'Outside-state student imported!');
      setOutsideForm((prev) => ({
        ...prev,
        previous_school_name: '',
        previous_udise_code: '',
        pen_number: '',
        student_name: '',
        date_of_birth: '',
        father_name: '',
        mother_name: '',
        contact_number: '',
        aadhar_number: '',
        remarks: '',
      }));
      setLiveStatusMsg('Outside-state transfer student added to active directory.');
      if (typeof onStudentImported === 'function') onStudentImported();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Outside-state import failed');
    } finally {
      setIsSubmittingOutside(false);
    }
  };

  const openRestoreDialog = (stu) => {
    const g = stu.eligible_class || stu.grade || defaultClass;
    const secs = getSections(g);
    setDialogState({
      open: true,
      kind: 'restoreDropbox',
      item: stu,
      grade: g,
      section: stu.section && secs.includes(stu.section) ? stu.section : (secs[0] || 'A'),
      academicSession: stu.academic_session || '2026-2027',
      admissionDate: new Date().toISOString().slice(0, 10),
      penNumber: stu.pen_number || '',
      submitting: false,
    });
  };

  const openAdmitTentativeDialog = (adm) => {
    const g = adm.grade_applied || defaultClass;
    const matchedClassObj = activeClassList.find((c) => renderClassName(c.name) === renderClassName(g));
    const finalGrade = matchedClassObj?.name || g;
    const secs = getSections(finalGrade);
    setDialogState({
      open: true,
      kind: 'admitTentative',
      item: adm,
      grade: finalGrade,
      section: secs[0] || 'A',
      academicSession: '2026-2027',
      admissionDate: new Date().toISOString().slice(0, 10),
      penNumber: adm.pen_number || '',
      submitting: false,
    });
  };

  const closeActionDialog = () => {
    setDialogState((prev) => ({ ...prev, open: false, submitting: false }));
  };

  const handleConfirmDialogAction = async (e) => {
    e.preventDefault();
    if (!dialogState.item) return;
    setDialogState((prev) => ({ ...prev, submitting: true }));
    try {
      if (dialogState.kind === 'restoreDropbox') {
        await handleConfirmDropboxTransferImport({
          studentId: dialogState.item.id,
          importScope: dialogState.item.import_scope_hint || (dropboxScope === 'school' ? 'dropbox_restore' : 'within_state'),
          placement: dialogState,
          sourceSchool: {
            name: dialogState.item.school_name || schoolName,
            state: dialogState.item.school_state || '',
            udise_code: dialogState.item.school_udise_code || '',
          },
          onDone: () => {
            closeActionDialog();
            if (dropboxScope === 'udise' && dropboxUdiseInput.trim()) {
              loadDropboxList({ scope: 'global', udiseCode: dropboxUdiseInput.trim() });
            } else if (dropboxScope === 'cascade' && dropboxSelectedSchoolId) {
              loadDropboxList({ scope: 'global', sourceSchoolId: dropboxSelectedSchoolId });
            } else {
              loadDropboxList();
            }
          },
        });
      } else if (dialogState.kind === 'admitTentative') {
        const res = await axios.post(
          `${apiUrl}/students/tentative-list/${dialogState.item.id}/admit`,
          {
            grade: dialogState.grade,
            section: dialogState.section,
            academicSession: dialogState.academicSession,
            admissionDate: dialogState.admissionDate,
            penNumber: dialogState.penNumber,
          },
          { headers: authHeaders() }
        );
        toast.success(res.data?.message || 'Student admitted into active directory!');
        if (res.data?.tempPassword) {
          setAdmitCredentialsBanner({
            studentName: dialogState.item.student_name,
            email: dialogState.item.email || 'No email on application',
            tempPassword: res.data.tempPassword,
            grade: dialogState.grade,
            section: dialogState.section,
          });
        }
        closeActionDialog();
        loadTentativeList();
        if (typeof onStudentImported === 'function') onStudentImported();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Operation failed');
      setDialogState((prev) => ({ ...prev, submitting: false }));
    }
  };

  const cardBaseClasses = (isSelected) =>
    `relative flex flex-col items-center justify-start text-center bg-white rounded-xl border px-5 py-7 transition-all ${
      isSelected
        ? 'border-[#0D6EFD] ring-2 ring-[#0D6EFD]/20 shadow-md'
        : 'border-slate-200/90 shadow-xs hover:shadow-md hover:border-blue-200'
    }`;

  // Shared 2-column UDISE+ Student Verification & Dropbox Eligibility Inspection Card
  const renderTransferInspectionCard = (result, { modeLabel, isImporting, onImportSubmit }) => {
    if (!result?.found || !result.student) return null;
    const stu = result.student;
    const src = result.sourceSchool;
    const prevS = result.previousSchooling;

    return (
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT COLUMN: Student Status + Basic Details + Strict Dropbox Gate */}
          <div className="lg:col-span-7 p-5 lg:border-r lg:border-slate-200 flex flex-col justify-between gap-5">
            <div className="space-y-2.5 text-xs text-slate-800">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-[13px]">Student Status :</span>
                <span className={`px-2 py-0.5 rounded border text-[11px] font-bold uppercase ${statusBadgeClasses(stu.enrollment_status)}`}>
                  {stu.enrollment_status || 'ACTIVE'}
                </span>
              </div>

              <div className="font-bold text-slate-900 text-[13px] pt-0.5">
                Student Basic Details (as Per School record/School Admission Register) :
              </div>

              <div className="leading-relaxed text-slate-700">
                <span>Student Name : </span>
                <strong className="text-slate-900 uppercase">{stu.student_name || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Gender : </span>
                <strong className="text-slate-900">{stu.gender || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Date of Birth (DD/MM/YYYY) : </span>
                <strong className="text-slate-900">{formatDateLabel(stu.date_of_birth)}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Permanent Education Number : </span>
                <strong className="text-slate-900 font-mono">{stu.pen_number || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
              </div>

              <div className="leading-relaxed text-slate-700">
                <span>Student State Code : </span>
                <strong className="text-slate-900">{stu.state_code || 'NA'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Mother&apos;s Name : </span>
                <strong className="text-slate-900 uppercase">{stu.mother_name || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Father&apos;s Name : </span>
                <strong className="text-slate-900 uppercase">{stu.father_name || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>AADHAAR No. : </span>
                <strong className="text-slate-900 font-mono">{maskAadhaarShort(stu.aadhar_number)}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
              </div>

              <div className="leading-relaxed text-slate-700">
                <span>Name as per AADHAAR : </span>
                <strong className="text-slate-900 uppercase">{stu.aadhaar_name || '—'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>AADHAAR Status : </span>
                <strong className="text-emerald-700">{stu.aadhaar_status || 'Pending'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>APAAR Status : </span>
                <strong className="text-emerald-700">{stu.apaar_status || 'Pending'}</strong>
              </div>
            </div>

            {!result.eligible ? (
              <div className="pt-4">
                <p className="text-[#D93025] font-semibold text-sm leading-snug">
                  {result.eligibilityMessage || 'Import is not allowed because the student is currently in Active or Inactive status'}
                </p>
                {!result.isDropbox && (
                  <p className="text-xs text-slate-500 mt-1">
                    A school can import a student only after the previous school places the student into <strong>Dropbox</strong>.
                  </p>
                )}
              </div>
            ) : (
              <div className="bg-emerald-50/70 rounded-lg p-3.5 border border-emerald-200 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <FaCheckCircle />
                  <span>Student is in Dropbox — eligible for {modeLabel} Import</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Import Class</label>
                    <select
                      value={targetPlacement.grade}
                      onChange={(e) => {
                        const g = e.target.value;
                        setTargetPlacement((p) => ({ ...p, grade: g, section: getSections(g)[0] || 'A' }));
                      }}
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {activeClassList.map((c) => (
                        <option key={c.name} value={c.name}>
                          {renderClassName(c.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Section</label>
                    <select
                      value={targetPlacement.section}
                      onChange={(e) => setTargetPlacement((p) => ({ ...p, section: e.target.value }))}
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {getSections(targetPlacement.grade).map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Academic Year</label>
                    <input
                      type="text"
                      value={targetPlacement.academicSession}
                      onChange={(e) => setTargetPlacement((p) => ({ ...p, academicSession: e.target.value }))}
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Admission Date</label>
                    <input
                      type="date"
                      value={targetPlacement.admissionDate}
                      onChange={(e) => setTargetPlacement((p) => ({ ...p, admissionDate: e.target.value }))}
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onImportSubmit}
                    disabled={isImporting}
                    className="h-9 px-3 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {isImporting ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />}
                    <span>Import</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Current Schooling Details + Previous Schooling Details Accordion */}
          <div className="lg:col-span-5 p-5 space-y-3 text-xs text-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-[13px]">Current Schooling Details</span>
                <span className={`px-2 py-0.5 rounded border text-[11px] font-bold uppercase ${statusBadgeClasses(stu.enrollment_status)}`}>
                  {stu.enrollment_status || 'ACTIVE'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setContactSchoolInfo(src || null);
                  setSchoolContactOpen(true);
                }}
                className="px-3 py-1.5 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                School Contact and Location Details
              </button>
            </div>

            <div className="space-y-2 text-slate-700">
              <div className="flex items-center gap-2">
                <span>Class :</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                  {renderClassName(stu.grade)}
                </span>
              </div>
              <div>
                <span>Student Academic Year : </span>
                <strong className="text-slate-900">{formatShortSession(stu.academic_session)}</strong>
              </div>
              <div>
                <span>School Name : </span>
                <strong className="text-slate-900 uppercase">{src?.name || 'Central Directory'}</strong>
              </div>
              <div>
                <span>UDISE Code : </span>
                <strong className="text-slate-900 font-mono">{src?.udise_code || '—'}</strong>
              </div>
              <div>
                <span>School Academic Year : </span>
                <strong className="text-slate-900">{formatShortSession(stu.academic_session)}</strong>
              </div>
              <div>
                <span>State : </span>
                <strong className="text-slate-900 uppercase">{src?.state || 'NA'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>District : </span>
                <strong className="text-slate-900 uppercase">{src?.district || 'NA'}</strong>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Block : </span>
                <strong className="text-slate-900 uppercase">{src?.block || 'NA'}</strong>
              </div>
            </div>

            <details open className="mt-3 rounded border border-blue-200 overflow-hidden group">
              <summary className="list-none bg-[#DCE8F8] hover:bg-[#CFE0F5] px-3.5 py-2 text-xs font-bold text-[#1B2559] flex items-center justify-between cursor-pointer select-none">
                <span>Previous Schooling Details</span>
                <FaChevronDown aria-hidden="true" className="text-[11px] transition-transform group-open:rotate-180" />
              </summary>
              <div className="p-3.5 space-y-2 text-xs text-slate-700 bg-white">
                <div className="flex items-center gap-2">
                  <span>Class :</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                    {renderClassName(prevS?.grade || stu.grade)}
                  </span>
                </div>
                <div>
                  <span>School Name : </span>
                  <strong className="text-slate-900 uppercase">{prevS?.school_name || src?.name || '—'}</strong>
                </div>
                <div>
                  <span>UDISE Code : </span>
                  <strong className="text-slate-900 font-mono">{prevS?.udise_code || src?.udise_code || '—'}</strong>
                </div>
              </div>
            </details>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-6" aria-label="Student Import Module">
      <div className="sr-only" aria-live="polite">
        {liveStatusMsg}
      </div>

      {/* 4-Card UDISE+ Import Module Grid matching reference layout */}
      <div className="rounded-xl bg-[#F2F6FA] border border-[#DDE7F0] p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {/* Card 1: Import — Within State */}
          <article className={cardBaseClasses(activeCardMode === 'withinState' || activeCardMode === 'summary')} aria-labelledby={`${uid}-c1`}>
            <div className="flex flex-col items-center">
              <div className="w-11 h-11 rounded-full bg-[#EAF2FF] text-[#1565D8] flex items-center justify-center mb-3">
                <FaUserPlus aria-hidden="true" className="text-lg" />
              </div>
              <hgroup>
                <h4 id={`${uid}-c1`} className="text-[15px] font-bold text-[#1B2559] leading-snug">
                  Import
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">Within State</p>
              </hgroup>
            </div>
            <footer className="mt-5 flex flex-col items-center gap-2.5 w-full">
              <button
                type="button"
                onClick={() => activateCard('withinState')}
                className="min-w-[84px] min-h-[36px] px-7 py-1.5 rounded-md bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Go
              </button>
              <button
                type="button"
                onClick={() => activateCard('summary')}
                className="min-w-[116px] min-h-[34px] px-5 py-1.5 rounded-md border border-dashed border-[#0D6EFD] text-[#0D6EFD] hover:bg-blue-50/80 text-xs font-semibold transition-colors cursor-pointer"
              >
                View Summary
              </button>
            </footer>
          </article>

          {/* Card 2: Import — Outside State */}
          <article className={cardBaseClasses(activeCardMode === 'outsideState')} aria-labelledby={`${uid}-c2`}>
            <div className="flex flex-col items-center">
              <div className="w-11 h-11 rounded-full bg-[#EAF2FF] text-[#1565D8] flex items-center justify-center mb-3">
                <FaGlobeAsia aria-hidden="true" className="text-lg" />
              </div>
              <hgroup>
                <h4 id={`${uid}-c2`} className="text-[15px] font-bold text-[#1B2559] leading-snug">
                  Import
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">Outside State</p>
              </hgroup>
            </div>
            <footer className="mt-5 flex flex-col items-center justify-start w-full flex-1">
              <button
                type="button"
                onClick={() => activateCard('outsideState')}
                className="min-w-[84px] min-h-[36px] px-7 py-1.5 rounded-md bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Go
              </button>
            </footer>
          </article>

          {/* Card 3: Dropbox — Student List */}
          <article className={cardBaseClasses(activeCardMode === 'dropbox')} aria-labelledby={`${uid}-c3`}>
            <div className="flex flex-col items-center">
              <div className="w-11 h-11 rounded-full bg-[#EAF2FF] text-[#1565D8] flex items-center justify-center mb-3">
                <FaFolderOpen aria-hidden="true" className="text-lg" />
              </div>
              <hgroup>
                <h4 id={`${uid}-c3`} className="text-[15px] font-bold text-[#1B2559] leading-snug">
                  Dropbox
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">Student List</p>
              </hgroup>
            </div>
            <footer className="mt-5 flex flex-col items-center justify-start w-full flex-1">
              <button
                type="button"
                onClick={() => activateCard('dropbox')}
                className="min-w-[84px] min-h-[36px] px-7 py-1.5 rounded-md bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Go
              </button>
            </footer>
          </article>

          {/* Card 4: Tentative List — Students for Admission (New badge) */}
          <article className={cardBaseClasses(activeCardMode === 'tentative')} aria-labelledby={`${uid}-c4`}>
            <span className="absolute -top-2.5 right-3 px-2.5 py-0.5 rounded bg-[#E69300] text-white text-[11px] font-bold tracking-wide shadow-2xs">
              New
            </span>
            <div className="flex flex-col items-center">
              <div className="w-11 h-11 rounded-full bg-[#EAF2FF] text-[#1565D8] flex items-center justify-center mb-3">
                <FaUsers aria-hidden="true" className="text-lg" />
              </div>
              <hgroup>
                <h4 id={`${uid}-c4`} className="text-[15px] font-bold text-[#1B2559] leading-snug">
                  Tentative List
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">Students for Admission</p>
              </hgroup>
            </div>
            <footer className="mt-5 flex flex-col items-center justify-start w-full flex-1">
              <button
                type="button"
                onClick={() => activateCard('tentative')}
                className="min-w-[84px] min-h-[36px] px-7 py-1.5 rounded-md bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Go
              </button>
            </footer>
          </article>
        </div>
      </div>

      {/* Prompt note before selecting a card */}
      {!activeCardMode && (
        <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-4 py-3 text-xs text-rose-800 font-medium">
          Select <strong>Within State</strong>, <strong>Outside State</strong>, <strong>Dropbox Student List</strong>, or{' '}
          <strong>Tentative List</strong> above to import transfer students or admit pending applicants into your active class directory.
        </div>
      )}

      {/* ==================== 1A. IMPORT WITHIN STATE ==================== */}
      {activeCardMode === 'withinState' && (
        <div className="space-y-4 animate-fadeIn">
          {/* UDISE+ Page Sub-Header Bar */}
          <div className="flex items-center justify-between px-1">
            <h4 className="text-base sm:text-lg font-bold text-[#1B2559]">
              Import Student for {formatShortSession(targetPlacement.academicSession)}
            </h4>
            <button
              type="button"
              onClick={() => setActiveCardMode(null)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#1B2559] hover:text-[#0D6EFD] tracking-wide cursor-pointer"
            >
              <FaChevronLeft aria-hidden="true" className="text-[10px]" />
              <span>BACK</span>
            </button>
          </div>

          {/* Search By PEN Card matching reference screenshot */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-slate-900">Search By PEN</span>
                <button
                  type="button"
                  onClick={() => {
                    setAadhaarLookupErr('');
                    setAadhaarLookupResult(null);
                    setGetPenOpen(true);
                  }}
                  className="px-3 py-1 rounded border border-[#3B82F6] text-[#1D4ED8] hover:bg-blue-50 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Get PEN &amp; DOB
                </button>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600">
                If the user can&apos;t find the student details with the AADHAAR number in &apos;Get PEN &amp; DOB&apos;, kindly check the{' '}
                <button
                  type="button"
                  onClick={() => activateCard('dropbox')}
                  className="text-[#0D6EFD] underline hover:text-[#0B5ED7] font-semibold cursor-pointer"
                >
                  Dropbox/Inactive Student List
                </button>{' '}
                for their details.
              </p>
            </div>

            <hr className="border-slate-200 my-4" />

            <search>
              <form onSubmit={handleWithinStateSearch} className="udise-form flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-52">
                  <label htmlFor={withinPenId} className="block text-xs font-semibold text-slate-700 mb-1">
                    Student PEN
                  </label>
                  <input
                    id={withinPenId}
                    type="text"
                    required
                    value={penQuery}
                    onChange={(e) => setPenQuery(e.target.value)}
                    placeholder="Enter Student PEN"
                    className="w-full h-9 px-3 rounded border border-slate-300 text-xs text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                  />
                </div>

                <div className="w-full sm:w-48">
                  <label htmlFor={withinDobId} className="block text-xs font-semibold text-slate-700 mb-1">
                    Date of Birth (DD/MM/YYYY)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id={withinDobId}
                      type="text"
                      value={dobQuery}
                      onChange={(e) => setDobQuery(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      className="w-full h-9 pl-3 pr-9 rounded border border-slate-300 text-xs text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => dobPickerRef.current?.showPicker?.()}
                      aria-label="Open calendar to pick Date of Birth"
                      className="absolute right-2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                    >
                      <FaCalendarAlt aria-hidden="true" className="text-xs" />
                    </button>
                    <input
                      ref={dobPickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={dmyOrIsoToIso(dobQuery)}
                      onChange={(e) => setDobQuery(isoToDmy(e.target.value))}
                      className="sr-only"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSearchingWithin}
                  className="h-9 px-5 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSearchingWithin ? <FaSpinner className="animate-spin text-[11px]" /> : null}
                  <span>Go</span>
                </button>
              </form>
            </search>
          </div>

          {withinError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
              <FaExclamationCircle className="shrink-0" />
              <span>{withinError}</span>
            </div>
          )}

          {/* 2-Column Inspection & Eligibility Gate Card matching UDISE+ reference */}
          {renderTransferInspectionCard(withinResult, {
            modeLabel: 'Within-State',
            isImporting: isImportingWithin,
            onImportSubmit: handleWithinImportSubmit,
          })}
        </div>
      )}

      {/* ==================== 1B. VIEW IMPORT SUMMARY ==================== */}
      {activeCardMode === 'summary' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h4 id={summaryHeadingId} className="text-base font-bold text-slate-900">
                Imported Students Summary
              </h4>
              <p className="text-xs text-slate-500">
                Centralized log of students brought into {schoolName || 'your school'} across Within-State, Outside-State, Dropbox, and Tentative Admission flows.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadImportSummary(summaryFilter)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setActiveCardMode(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <FaArrowLeft aria-hidden="true" /> Close
              </button>
            </div>
          </div>

          {/* Count tiles + Filter chips */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All Imported (${summaryData.totalImported || 0})` },
              { id: 'within_state', label: `Within State (${summaryData.countsByScope?.within_state || 0})` },
              { id: 'outside_state', label: `Outside State (${summaryData.countsByScope?.outside_state || 0})` },
              { id: 'dropbox_restore', label: `Dropbox Restored (${summaryData.countsByScope?.dropbox_restore || 0})` },
              { id: 'tentative_admission', label: `Tentative Admitted (${summaryData.countsByScope?.tentative_admission || 0})` },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  setSummaryFilter(chip.id);
                  loadImportSummary(chip.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  summaryFilter === chip.id
                    ? 'bg-[#0D6EFD] text-white border-[#0D6EFD]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby={summaryHeadingId}
            className="overflow-auto max-h-[420px] rounded-xl border border-slate-200"
          >
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-100 text-slate-700 z-10 border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Student Name</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">PEN</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Class / Sec</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Import Type</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Previous School</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Origin State / UDISE</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Imported On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingSummary ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Loading import summary...
                    </td>
                  </tr>
                ) : (summaryData.records || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No imported student records recorded yet for this filter.
                    </td>
                  </tr>
                ) : (
                  summaryData.records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-blue-50/30">
                      <td className="px-3.5 py-2.5 font-bold text-slate-900">{rec.student_name}</td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">{rec.pen_number || '—'}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800">
                        {renderClassName(rec.grade)} {rec.section ? `(${rec.section})` : ''}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[11px]">
                          {SCOPE_LABELS[rec.import_scope] || rec.import_scope}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">{rec.imported_from_school_name || rec.previous_school || '—'}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {rec.imported_from_state || '—'}
                        {rec.imported_from_udise_code ? ` (${rec.imported_from_udise_code})` : ''}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">{formatDateLabel(rec.imported_at || rec.updated_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== 2. IMPORT OUTSIDE STATE ==================== */}
      {activeCardMode === 'outsideState' && (
        <div className="space-y-4 animate-fadeIn">
          {/* UDISE+ Page Sub-Header Bar with daily operational notice matching reference */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 px-1">
            <h4 className="text-base sm:text-lg font-bold text-[#1B2559]">
              Import Student Outside State for {formatShortSession(targetPlacement.academicSession)}
            </h4>
            <p className="text-xs sm:text-sm font-bold text-[#D93025] md:text-center">
              Note: Out-of-state import activity can be performed daily from 2:00 AM to 10:30 PM only.
            </p>
            <button
              type="button"
              onClick={() => setActiveCardMode(null)}
              className="inline-flex items-center gap-1 self-end md:self-auto text-xs font-bold text-[#1B2559] hover:text-[#0D6EFD] tracking-wide cursor-pointer"
            >
              <FaChevronLeft aria-hidden="true" className="text-[10px]" />
              <span>BACK</span>
            </button>
          </div>

          {/* Search By PEN Card matching UDISE+ Outside State reference */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-slate-900">Search By PEN</span>
                <button
                  type="button"
                  onClick={() => {
                    setAadhaarLookupErr('');
                    setAadhaarLookupResult(null);
                    setGetPenOpen(true);
                  }}
                  className="px-3 py-1 rounded border border-[#3B82F6] text-[#1D4ED8] hover:bg-blue-50 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Get PEN &amp; DOB
                </button>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600">
                If the user can&apos;t find the student details with the AADHAAR number in &apos;Get PEN &amp; DOB&apos;, kindly check the{' '}
                <button
                  type="button"
                  onClick={() => activateCard('dropbox')}
                  className="text-[#0D6EFD] underline hover:text-[#0B5ED7] font-semibold cursor-pointer"
                >
                  Dropbox/Inactive Student List
                </button>{' '}
                for their details.
              </p>
            </div>

            <hr className="border-slate-200 my-4" />

            <search>
              <form onSubmit={handleOutsidePenSearch} className="udise-form flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-52">
                  <label htmlFor={outsideStateId} className="block text-xs font-semibold text-slate-700 mb-1">
                    State
                  </label>
                  <select
                    id={outsideStateId}
                    value={outsideStateQuery}
                    onChange={(e) => setOutsideStateQuery(e.target.value)}
                    className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                  >
                    <option value="">Search/Select State</option>
                    {OUTSIDE_STATE_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-48">
                  <label htmlFor={outsidePenId} className="block text-xs font-semibold text-slate-700 mb-1">
                    Student PEN
                  </label>
                  <input
                    id={outsidePenId}
                    type="text"
                    required
                    value={outsidePenQuery}
                    onChange={(e) => setOutsidePenQuery(e.target.value)}
                    placeholder="Enter Student PEN"
                    className="w-full h-9 px-3 rounded border border-slate-300 text-xs text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                  />
                </div>

                <div className="w-full sm:w-48">
                  <label htmlFor={outsideDobId} className="block text-xs font-semibold text-slate-700 mb-1">
                    Date of Birth (DD/MM/YYYY)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id={outsideDobId}
                      type="text"
                      value={outsideDobQuery}
                      onChange={(e) => setOutsideDobQuery(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      className="w-full h-9 pl-3 pr-9 rounded border border-slate-300 text-xs text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => outsideDobPickerRef.current?.showPicker?.()}
                      aria-label="Open calendar to pick Date of Birth"
                      className="absolute right-2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                    >
                      <FaCalendarAlt aria-hidden="true" className="text-xs" />
                    </button>
                    <input
                      ref={outsideDobPickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={dmyOrIsoToIso(outsideDobQuery)}
                      onChange={(e) => setOutsideDobQuery(isoToDmy(e.target.value))}
                      className="sr-only"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSearchingOutside}
                  className="h-9 px-5 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSearchingOutside ? <FaSpinner className="animate-spin text-[11px]" /> : null}
                  <span>Go</span>
                </button>
              </form>
            </search>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[#D93025]">
                To import student from KV/JNV/NAVY/IAF, please select KV/JNV/NAVY from the STATE drop-down
              </p>
              <button
                type="button"
                onClick={() => {
                  if (outsideStateQuery || outsidePenQuery || outsideDobQuery) {
                    setOutsideForm((p) => ({
                      ...p,
                      previous_state: outsideStateQuery || p.previous_state,
                      pen_number: outsidePenQuery || p.pen_number,
                      date_of_birth: dmyOrIsoToIso(outsideDobQuery) || p.date_of_birth,
                    }));
                  }
                  setShowOutsideManualForm((v) => !v);
                }}
                className="text-[11px] font-semibold text-[#0D6EFD] underline hover:text-[#0B5ED7] cursor-pointer"
              >
                {showOutsideManualForm ? 'Hide External School Transfer Form' : 'External / Board Transfer Entry (Not on Portal)'}
              </button>
            </div>
          </div>

          {outsidePenError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FaExclamationCircle className="shrink-0" />
                <span>{outsidePenError}</span>
              </div>
              {!showOutsideManualForm && (
                <button
                  type="button"
                  onClick={() => {
                    setOutsideForm((p) => ({
                      ...p,
                      previous_state: outsideStateQuery || p.previous_state,
                      pen_number: outsidePenQuery || p.pen_number,
                      date_of_birth: dmyOrIsoToIso(outsideDobQuery) || p.date_of_birth,
                    }));
                    setShowOutsideManualForm(true);
                  }}
                  className="px-3 py-1 rounded bg-[#1E4E8C] text-white text-[11px] font-bold cursor-pointer"
                >
                  Register External Transfer Student
                </button>
              )}
            </div>
          )}

          {renderTransferInspectionCard(outsidePenResult, {
            modeLabel: 'Outside-State',
            isImporting: isImportingOutsidePen,
            onImportSubmit: handleOutsidePenImportSubmit,
          })}

          {showOutsideManualForm && (
            <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-5 space-y-4">
              <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Register Inter-State / External School Transfer</h5>
                  <p className="text-[11px] text-slate-500">
                    For students arriving from outside boards or schools not yet onboarded on VidyaBarta.
                  </p>
                </div>
              </div>
              <form onSubmit={handleOutsideManualSubmit} className="udise-form grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Previous State / Organization <span className="text-red-600">*</span>
                  </label>
                  <select
                    required
                    value={outsideForm.previous_state}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, previous_state: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="">Search/Select State</option>
                    {OUTSIDE_STATE_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Previous School Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={outsideForm.previous_school_name}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, previous_school_name: e.target.value }))}
                    placeholder="Enter previous school name"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Previous School UDISE Code</label>
                  <input
                    type="text"
                    maxLength={11}
                    value={outsideForm.previous_udise_code}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, previous_udise_code: e.target.value.replace(/[^0-9]/g, '') }))}
                    placeholder="11-digit UDISE Code (optional)"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Student&apos;s Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={outsideForm.student_name}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, student_name: e.target.value }))}
                    placeholder="FIRST MIDDLE LAST NAME"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Previous Student PEN</label>
                  <input
                    type="text"
                    value={outsideForm.pen_number}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, pen_number: e.target.value }))}
                    placeholder="Permanent Education Number"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Class <span className="text-red-600">*</span>
                    </label>
                    <select
                      required
                      value={outsideForm.grade}
                      onChange={(e) => {
                        const g = e.target.value;
                        setOutsideForm((p) => ({ ...p, grade: g, section: getSections(g)[0] || 'A' }));
                      }}
                      className="w-full h-10 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {activeClassList.map((c) => (
                        <option key={c.name} value={c.name}>
                          {renderClassName(c.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Section</label>
                    <select
                      value={outsideForm.section}
                      onChange={(e) => setOutsideForm((p) => ({ ...p, section: e.target.value }))}
                      className="w-full h-10 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {getSections(outsideForm.grade).map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                  <select
                    value={outsideForm.gender}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, gender: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={outsideForm.date_of_birth}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, date_of_birth: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Father&apos;s Name</label>
                  <input
                    type="text"
                    value={outsideForm.father_name}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, father_name: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mother&apos;s Name</label>
                  <input
                    type="text"
                    value={outsideForm.mother_name}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, mother_name: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={outsideForm.contact_number}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, contact_number: e.target.value }))}
                    placeholder="10-digit parent/guardian mobile"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">AADHAAR Number</label>
                  <input
                    type="text"
                    maxLength={12}
                    value={outsideForm.aadhar_number}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, aadhar_number: e.target.value.replace(/[^0-9]/g, '') }))}
                    placeholder="12-digit AADHAAR (optional)"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Admission Date</label>
                  <input
                    type="date"
                    value={outsideForm.admission_date}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, admission_date: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Transfer Certificate / Remarks</label>
                  <input
                    type="text"
                    value={outsideForm.remarks}
                    onChange={(e) => setOutsideForm((p) => ({ ...p, remarks: e.target.value }))}
                    placeholder="TC number or board migration details"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={isSubmittingOutside}
                    className="px-6 py-2.5 rounded-lg bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs disabled:opacity-60 cursor-pointer"
                  >
                    {isSubmittingOutside ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />}
                    <span>Import Outside-State Student</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. DROPBOX STUDENT LIST - SCHOOL ==================== */}
      {activeCardMode === 'dropbox' && (() => {
        const isKvSelected = /kv|jnv|navy|iaf/i.test(dropboxFilterState);
        const stateMatchedSchools = dropboxFilterState
          ? dropboxSchools.filter((s) =>
              isKvSelected
                ? /kv|jnv|navy|iaf|kendriya|navodaya|air force/i.test(`${s.name || ''} ${s.state || ''}`)
                : String(s.state || '').trim().toLowerCase() === dropboxFilterState.trim().toLowerCase()
            )
          : dropboxSchools;

        const availableDistricts = Array.from(
          new Set(stateMatchedSchools.map((s) => String(s.district || '').trim()).filter(Boolean))
        ).sort();

        const districtMatchedSchools = dropboxFilterDistrict && dropboxFilterDistrict !== '__ALL__'
          ? stateMatchedSchools.filter((s) => String(s.district || '').trim().toLowerCase() === dropboxFilterDistrict.toLowerCase())
          : stateMatchedSchools;

        const availableBlocks = Array.from(
          new Set(districtMatchedSchools.map((s) => String(s.block || '').trim()).filter(Boolean))
        ).sort();

        const blockMatchedSchools = dropboxFilterBlock && dropboxFilterBlock !== '__ALL__'
          ? districtMatchedSchools.filter((s) => String(s.block || '').trim().toLowerCase() === dropboxFilterBlock.toLowerCase())
          : districtMatchedSchools;

        const availableStates = Array.from(
          new Set(['KV/JNV/NAVY', ...dropboxSchools.map((s) => s.state).filter(Boolean), ...INDIAN_STATES_AND_UTS])
        );

        const qLower = dropboxTableSearch.trim().toLowerCase();
        const filteredRows = qLower
          ? dropboxStudents.filter((s) =>
              [s.pen_number, s.student_name, s.father_name, s.mother_name, s.grade, s.eligible_class, s.school_name]
                .some((v) => String(v || '').toLowerCase().includes(qLower))
            )
          : dropboxStudents;

        const totalRows = filteredRows.length;
        const totalPages = Math.max(1, Math.ceil(totalRows / dropboxPageSize));
        const safePage = Math.min(dropboxPage, totalPages);
        const startIdx = totalRows === 0 ? 0 : (safePage - 1) * dropboxPageSize;
        const pagedRows = filteredRows.slice(startIdx, startIdx + dropboxPageSize);

        return (
          <div className="space-y-4 animate-fadeIn">
            {/* UDISE+ Page Sub-Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h4 id={dropboxHeadingId} className="text-base sm:text-lg font-bold text-[#1B2559]">
                Dropbox Student List - School
              </h4>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setDropboxScope('school');
                    loadDropboxList({ scope: 'school' });
                  }}
                  className={`text-xs font-semibold cursor-pointer ${
                    dropboxScope === 'school' ? 'text-[#0D6EFD] underline' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  My School Dropbox
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDropboxScope('global');
                    loadDropboxList({ scope: 'global' });
                  }}
                  className={`text-xs font-semibold cursor-pointer ${
                    dropboxScope === 'global' ? 'text-[#0D6EFD] underline' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Schools Pool
                </button>
                {typeof onOpenSendToDropbox === 'function' && (
                  <button
                    type="button"
                    onClick={onOpenSendToDropbox}
                    className="px-2.5 py-1 rounded bg-[#104A7A] hover:bg-[#0D3C63] text-white text-xs font-semibold cursor-pointer"
                  >
                    Send to Dropbox
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveCardMode(null)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1B2559] hover:text-[#0D6EFD] tracking-wide cursor-pointer"
                >
                  <FaChevronLeft aria-hidden="true" className="text-[10px]" />
                  <span>BACK</span>
                </button>
              </div>
            </div>

            {/* Dual Search Card: UDISE Code (left) + Cascading State/District/Block/School (right) + 9-Col Table */}
            <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-5 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left: Search with UDISE Code */}
                <form onSubmit={handleDropboxUdiseSearch} className="udise-form lg:col-span-4 lg:border-r lg:border-slate-200 lg:pr-5 space-y-3">
                  <div>
                    <label htmlFor={dropboxUdiseId} className="block text-xs font-bold text-slate-800 mb-1.5">
                      Search with UDISE Code<span className="text-red-600">*</span>
                    </label>
                    <input
                      id={dropboxUdiseId}
                      type="text"
                      maxLength={11}
                      value={dropboxUdiseInput}
                      onChange={(e) => setDropboxUdiseInput(e.target.value.replace(/[^0-9a-zA-Z]/g, ''))}
                      placeholder="Enter 11-digit School UDISE Code"
                      className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono text-slate-900 focus:border-[#1E4E8C] focus:ring-2 focus:ring-blue-500/20 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoadingDropbox}
                    className="h-9 px-5 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    Search
                  </button>
                </form>

                {/* Right: Cascading State / District / Block / School Selector */}
                <div className="lg:col-span-8 space-y-2.5">
                  <form onSubmit={handleDropboxCascadeSearch} className="udise-form grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                      <label htmlFor={dropboxStateId} className="block text-xs font-bold text-slate-800 mb-1">
                        State<span className="text-red-600">*</span>
                      </label>
                      <select
                        id={dropboxStateId}
                        value={dropboxFilterState}
                        onChange={(e) => {
                          setDropboxFilterState(e.target.value);
                          setDropboxFilterDistrict('');
                          setDropboxFilterBlock('');
                          setDropboxSelectedSchoolId('');
                        }}
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                      >
                        <option value="">Search/Select State</option>
                        {availableStates.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label htmlFor={dropboxDistrictId} className="block text-xs font-bold text-slate-800 mb-1">
                        District<span className="text-red-600">*</span>
                      </label>
                      <select
                        id={dropboxDistrictId}
                        value={dropboxFilterDistrict}
                        onChange={(e) => {
                          setDropboxFilterDistrict(e.target.value);
                          setDropboxFilterBlock('');
                          setDropboxSelectedSchoolId('');
                        }}
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                      >
                        <option value="">Search/Select District</option>
                        <option value="__ALL__">All Districts</option>
                        {availableDistricts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={dropboxBlockId} className="block text-xs font-bold text-slate-800 mb-1">
                        Block<span className="text-red-600">*</span>
                      </label>
                      <select
                        id={dropboxBlockId}
                        value={dropboxFilterBlock}
                        onChange={(e) => {
                          setDropboxFilterBlock(e.target.value);
                          setDropboxSelectedSchoolId('');
                        }}
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                      >
                        <option value="">Search/Select Block</option>
                        <option value="__ALL__">All Blocks</option>
                        {availableBlocks.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label htmlFor={dropboxSchoolSelectId} className="block text-xs font-bold text-slate-800 mb-1">
                        School<span className="text-red-600">*</span>
                      </label>
                      <select
                        id={dropboxSchoolSelectId}
                        value={dropboxSelectedSchoolId}
                        onChange={(e) => setDropboxSelectedSchoolId(e.target.value)}
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 outline-none"
                      >
                        <option value="">UDISE Code/School Name</option>
                        {blockMatchedSchools.map((sch) => (
                          <option key={sch.id} value={sch.id}>
                            {sch.udise_code ? `${sch.udise_code} - ` : ''}{sch.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-1">
                      <button
                        type="submit"
                        disabled={!dropboxSelectedSchoolId || isLoadingDropbox}
                        className={`w-full h-9 rounded text-xs font-bold transition-colors ${
                          dropboxSelectedSchoolId
                            ? 'bg-[#1E4E8C] hover:bg-[#163D70] text-white cursor-pointer'
                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        Search
                      </button>
                    </div>
                  </form>

                  <p className="text-[11px] font-medium text-[#D93025]">
                    To search student from KV/JNV/NAVY/IAF, please select KV/JNV/NAVY from the STATE drop-down
                  </p>
                </div>
              </div>

              <hr className="border-slate-200" />

              {/* Right-aligned quick filter input matching screenshot */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  {dropboxScope === 'school'
                    ? 'Showing dropbox students released by your school'
                    : dropboxScope === 'udise'
                      ? `Showing dropbox list for UDISE Code: ${dropboxUdiseInput}`
                      : dropboxScope === 'cascade'
                        ? 'Showing dropbox list for selected school'
                        : 'Showing all available dropbox students'}
                </div>
                <search className="w-full sm:w-56 relative">
                  <label htmlFor={dropboxSearchId} className="sr-only">
                    Search loaded dropbox students
                  </label>
                  <input
                    id={dropboxSearchId}
                    type="search"
                    value={dropboxTableSearch}
                    onChange={(e) => {
                      setDropboxTableSearch(e.target.value);
                      setDropboxPage(1);
                    }}
                    placeholder="Search"
                    className="w-full h-9 pl-3 pr-8 rounded border border-slate-300 text-xs text-slate-800 outline-none focus:border-[#1E4E8C]"
                  />
                  <FaSearch aria-hidden="true" className="absolute right-2.5 top-2.5 text-slate-400 text-xs pointer-events-none" />
                </search>
              </div>

              {/* 9-Column UDISE+ Dropbox Data Table */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby={dropboxHeadingId}
                  className="overflow-x-auto max-h-[460px]"
                >
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#EAEFF5] text-[#1B2559] z-10 border-b border-slate-300">
                      <tr className="divide-x divide-slate-200">
                        <th scope="col" className="px-3 py-3 font-bold min-w-[130px]">Permanent Education Number</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[230px]">
                          Basic Details<br />
                          <span className="font-semibold text-[11px] text-slate-600">(as Per School record/School Admission Register)</span>
                        </th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[100px]">Previous Class</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[120px]">Eligible Class for Admission</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[160px]">AADHAAR Details</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[170px]">Current Dropbox Status</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[90px]">Eligible to Import</th>
                        <th scope="col" className="px-3 py-3 font-bold min-w-[100px]">Academic Year</th>
                        <th scope="col" className="px-3 py-3 font-bold text-center min-w-[95px]">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {isLoadingDropbox ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                            Loading dropbox student list...
                          </td>
                        </tr>
                      ) : pagedRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                            No dropbox student records found. Search by UDISE Code or select State / District / Block / School above.
                          </td>
                        </tr>
                      ) : (
                        pagedRows.map((stu) => (
                          <tr key={stu.id} className="divide-x divide-slate-100 hover:bg-blue-50/30">
                            <td className="px-3 py-2.5 font-mono font-bold text-slate-800">{stu.pen_number || '—'}</td>
                            <td className="px-3 py-2.5 space-y-0.5 text-slate-700">
                              <div className="font-bold text-slate-900 uppercase">{stu.student_name}</div>
                              <div>
                                DOB: {formatDateLabel(stu.date_of_birth)} | {stu.gender || '—'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                F: {stu.father_name || '—'} | M: {stu.mother_name || '—'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-800">{renderClassName(stu.grade)}</td>
                            <td className="px-3 py-2.5">
                              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                                {renderClassName(stu.eligible_class || stu.grade)}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 space-y-0.5 text-slate-700">
                              <div className="font-mono">{maskAadhaarShort(stu.aadhar_number)}</div>
                              <div className="text-[11px] text-slate-500">{stu.aadhaar_status || 'Pending'}</div>
                            </td>
                            <td className="px-3 py-2.5 space-y-0.5">
                              <span className="inline-block px-2 py-0.5 rounded border border-sky-200 bg-sky-50 text-sky-700 text-[10px] font-bold uppercase">
                                DROPBOX
                              </span>
                              <div className="text-[11px] text-slate-600">{stu.dropbox_reason || 'Transferred / Released'}</div>
                              {stu.school_name && <div className="text-[11px] text-slate-500 uppercase">{stu.school_name}</div>}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                {stu.eligible_to_import === false ? 'No' : 'Yes'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-800">{formatShortSession(stu.academic_session)}</td>
                            <td className="px-3 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => openRestoreDialog(stu)}
                                className="px-3 py-1.5 rounded bg-[#1E4E8C] hover:bg-[#163D70] text-white text-[11px] font-bold cursor-pointer"
                              >
                                Import
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer matching screenshot */}
                <div className="bg-white border-t border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-end gap-4 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <span>Items per page:</span>
                    <select
                      value={dropboxPageSize}
                      onChange={(e) => {
                        setDropboxPageSize(Number(e.target.value));
                        setDropboxPage(1);
                      }}
                      className="h-7 px-1.5 rounded border border-slate-300 bg-white text-xs font-semibold"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                  <span className="min-w-[65px] text-right">
                    {totalRows === 0
                      ? '0 of 0'
                      : `${startIdx + 1}-${Math.min(startIdx + dropboxPageSize, totalRows)} of ${totalRows}`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setDropboxPage((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                    >
                      <FaChevronLeft aria-hidden="true" className="text-[11px]" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setDropboxPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Next page"
                      className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                    >
                      <FaChevronRight aria-hidden="true" className="text-[11px]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ==================== 4. TENTATIVE LIST (STUDENTS FOR ADMISSION) ==================== */}
      {activeCardMode === 'tentative' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h4 id={tentativeHeadingId} className="text-base font-bold text-slate-900">
                  Tentative List — Students for Admission
                </h4>
                <span className="px-2 py-0.5 rounded bg-[#E69300] text-white text-[10px] font-bold">New</span>
              </div>
              <p className="text-xs text-slate-500">
                Applicants awaiting final class & section enrollment into your active Centralized Student Database.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveCardMode(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <FaArrowLeft aria-hidden="true" /> Close
            </button>
          </div>

          {admitCredentialsBanner && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm">
                  {admitCredentialsBanner.studentName} enrolled into Class {renderClassName(admitCredentialsBanner.grade)} ({admitCredentialsBanner.section})
                </div>
                <div className="mt-1">
                  Portal Login: <span className="font-mono font-bold">{admitCredentialsBanner.email}</span> | Temporary Password:{' '}
                  <span className="font-mono font-bold">{admitCredentialsBanner.tempPassword}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdmitCredentialsBanner(null)}
                className="px-3 py-1 rounded border border-emerald-300 text-emerald-800 font-bold hover:bg-emerald-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <search>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadTentativeList();
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-6">
                <label htmlFor={tentativeSearchId} className="block text-[11px] font-bold text-slate-600 mb-1">
                  Search Applicant Name / Application Ref / PEN / Mobile
                </label>
                <input
                  id={tentativeSearchId}
                  type="text"
                  value={tentativeSearch}
                  onChange={(e) => setTentativeSearch(e.target.value)}
                  placeholder="Filter tentative applicants..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Class Applied</label>
                <select
                  value={tentativeGrade}
                  onChange={(e) => {
                    const nextG = e.target.value;
                    setTentativeGrade(nextG);
                    loadTentativeList({ grade: nextG });
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  <option value="">All Classes</option>
                  {activeClassList.map((c) => (
                    <option key={c.name} value={c.name}>
                      {renderClassName(c.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full h-9 rounded-lg bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FaSearch /> Find Applicants
                </button>
              </div>
            </form>
          </search>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tentativeHeadingId}
            className="overflow-auto max-h-[420px] rounded-xl border border-slate-200"
          >
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-100 text-slate-700 z-10 border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Ref No</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Applicant Name</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Class Applied</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">DOB / Gender</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Guardian / Mobile</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold">Status</th>
                  <th scope="col" className="px-3.5 py-2.5 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingTentative ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Loading tentative admission list...
                    </td>
                  </tr>
                ) : tentativeList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      All applicants have already been admitted or no pending applications found.
                    </td>
                  </tr>
                ) : (
                  tentativeList.map((adm) => (
                    <tr key={adm.id} className="hover:bg-blue-50/30">
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-700">{adm.reference_number || '—'}</td>
                      <td className="px-3.5 py-2.5 font-bold text-slate-900">
                        <div>{adm.student_name}</div>
                        {adm.previous_school && <div className="text-[11px] font-normal text-slate-500">Prev: {adm.previous_school}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800">{renderClassName(adm.grade_applied)}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {formatDateLabel(adm.date_of_birth)} | {adm.gender || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        <div>{adm.guardian_name || adm.father_name || '—'}</div>
                        <div className="text-[11px] text-slate-500">{adm.contact_number || '—'}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            adm.status === 'accepted'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {adm.status || 'pending'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openAdmitTentativeDialog(adm)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-[11px] font-bold cursor-pointer"
                        >
                          <FaClipboardCheck aria-hidden="true" /> Admit to Class
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== NATIVE MODAL DIALOG (CONFIRM RESTORE / ADMIT) ==================== */}
      <dialog
        ref={actionDialogRef}
        aria-labelledby={dialogTitleId}
        onCancel={closeActionDialog}
        className="udise-dialog m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
      >
        <div className="bg-[#1E5E8A] text-white px-5 py-4 flex items-center justify-between">
          <h3 id={dialogTitleId} className="text-sm font-bold">
            {dialogState.kind === 'admitTentative' ? 'Admit Tentative Student to Class' : 'Restore / Import Student'}
          </h3>
          <button
            type="button"
            onClick={closeActionDialog}
            aria-label="Close dialog"
            className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleConfirmDialogAction} className="p-5 space-y-4">
          {dialogState.item && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="font-bold text-slate-900 text-sm">{dialogState.item.student_name}</div>
              <div className="text-slate-600">
                {dialogState.item.reference_number ? `Ref: ${dialogState.item.reference_number}` : `PEN: ${dialogState.item.pen_number || 'Not Assigned'}`}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Assign Class</label>
              <select
                value={dialogState.grade}
                onChange={(e) => {
                  const g = e.target.value;
                  setDialogState((p) => ({ ...p, grade: g, section: getSections(g)[0] || 'A' }));
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                {activeClassList.map((c) => (
                  <option key={c.name} value={c.name}>
                    {renderClassName(c.name)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Section</label>
              <select
                value={dialogState.section}
                onChange={(e) => setDialogState((p) => ({ ...p, section: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                {getSections(dialogState.grade).map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                value={dialogState.academicSession}
                onChange={(e) => setDialogState((p) => ({ ...p, academicSession: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Admission Date</label>
              <input
                type="date"
                value={dialogState.admissionDate}
                onChange={(e) => setDialogState((p) => ({ ...p, admissionDate: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold"
              />
            </div>
          </div>

          {dialogState.kind === 'admitTentative' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Student PEN (Optional)</label>
              <input
                type="text"
                value={dialogState.penNumber}
                onChange={(e) => setDialogState((p) => ({ ...p, penNumber: e.target.value }))}
                placeholder="Assign or verify PEN"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={closeActionDialog}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={dialogState.submitting}
              className="px-5 py-2 rounded-lg bg-[#0D6EFD] hover:bg-[#0B5ED7] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {dialogState.submitting ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />}
              <span>{dialogState.kind === 'admitTentative' ? 'Confirm Admission' : 'Confirm Import'}</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* ==================== GET PEN & DOB BY AADHAAR DIALOG ==================== */}
      <dialog
        ref={getPenDialogRef}
        aria-labelledby={getPenTitleId}
        onCancel={() => setGetPenOpen(false)}
        className="udise-dialog m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
      >
        <div className="bg-[#1E4E8C] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 id={getPenTitleId} className="text-sm font-bold">Get Student PEN &amp; DOB</h3>
          <button
            type="button"
            onClick={() => setGetPenOpen(false)}
            aria-label="Close Get PEN and DOB modal"
            className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleGetPenByAadhaar} className="udise-form p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                AADHAAR Number <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={12}
                value={aadhaarLookupForm.aadhaar}
                onChange={(e) => setAadhaarLookupForm((p) => ({ ...p, aadhaar: e.target.value.replace(/[^0-9]/g, '') }))}
                placeholder="12-digit AADHAAR"
                className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Year of Birth (YYYY)
              </label>
              <input
                type="text"
                maxLength={4}
                value={aadhaarLookupForm.yob}
                onChange={(e) => setAadhaarLookupForm((p) => ({ ...p, yob: e.target.value.replace(/[^0-9]/g, '') }))}
                placeholder="e.g. 2012"
                className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>

          {aadhaarLookupErr && (
            <div className="rounded bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-semibold">
              {aadhaarLookupErr}
            </div>
          )}

          {aadhaarLookupResult && (
            <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs space-y-1.5">
              <div className="font-bold text-slate-900">{aadhaarLookupResult.student_name}</div>
              <div>
                Student PEN: <strong className="font-mono text-[#1E4E8C]">{aadhaarLookupResult.pen_number || 'Not Assigned'}</strong>
              </div>
              <div>
                Date of Birth: <strong>{isoToDmy(aadhaarLookupResult.date_of_birth) || '—'}</strong> | Status:{' '}
                <strong className="uppercase">{aadhaarLookupResult.enrollment_status}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  const penVal = aadhaarLookupResult.pen_number || '';
                  const dobVal = isoToDmy(aadhaarLookupResult.date_of_birth) || '';
                  if (activeCardMode === 'outsideState') {
                    setOutsidePenQuery(penVal);
                    setOutsideDobQuery(dobVal);
                  } else {
                    setPenQuery(penVal);
                    setDobQuery(dobVal);
                  }
                  setGetPenOpen(false);
                }}
                className="mt-1 px-3 py-1.5 rounded bg-[#0D6EFD] text-white text-[11px] font-bold cursor-pointer"
              >
                Use This PEN &amp; DOB
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setGetPenOpen(false)}
              className="px-4 py-1.5 rounded border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={aadhaarLookupBusy}
              className="px-4 py-1.5 rounded bg-[#1E4E8C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {aadhaarLookupBusy ? <FaSpinner className="animate-spin" /> : <FaSearch />}
              <span>Find PEN</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* ==================== SCHOOL CONTACT & LOCATION DETAILS DIALOG ==================== */}
      <dialog
        ref={schoolContactDialogRef}
        aria-labelledby={schoolContactTitleId}
        onCancel={() => setSchoolContactOpen(false)}
        className="udise-dialog m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
      >
        <div className="bg-[#1E4E8C] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 id={schoolContactTitleId} className="text-sm font-bold flex items-center gap-2">
            <FaPhoneAlt aria-hidden="true" className="text-xs" />
            <span>School Contact and Location Details</span>
          </h3>
          <button
            type="button"
            onClick={() => setSchoolContactOpen(false)}
            aria-label="Close School Contact details"
            className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 text-xs space-y-2.5 text-slate-700">
          <div>
            <span className="font-semibold text-slate-500">School Name: </span>
            <strong className="text-slate-900 uppercase">{contactSchoolInfo?.name || '—'}</strong>
          </div>
          <div>
            <span className="font-semibold text-slate-500">UDISE Code: </span>
            <strong className="font-mono text-slate-900">{contactSchoolInfo?.udise_code || '—'}</strong>
          </div>
          <div>
            <span className="font-semibold text-slate-500">State / District / Block: </span>
            <strong className="text-slate-900 uppercase">
              {contactSchoolInfo?.state || '—'} / {contactSchoolInfo?.district || 'NA'} /{' '}
              {contactSchoolInfo?.block || 'NA'}
            </strong>
          </div>
          <div>
            <span className="font-semibold text-slate-500">Contact Phone: </span>
            <strong className="text-slate-900">{contactSchoolInfo?.phone || 'Not listed'}</strong>
          </div>
          <div>
            <span className="font-semibold text-slate-500">Contact Email: </span>
            <strong className="text-slate-900">{contactSchoolInfo?.email || 'Not listed'}</strong>
          </div>
          <div>
            <span className="font-semibold text-slate-500">Address: </span>
            <strong className="text-slate-900">{contactSchoolInfo?.address || 'Not listed'}</strong>
          </div>
          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => setSchoolContactOpen(false)}
              className="px-4 py-1.5 rounded bg-[#1E4E8C] text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
};

export default StudentImportModulePanel;
