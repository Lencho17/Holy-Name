import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaArrowDown,
  FaArrowUp,
  FaCheckCircle,
  FaChevronLeft,
  FaExclamationTriangle,
  FaSearch,
  FaSpinner,
  FaSyncAlt,
} from 'react-icons/fa';
import UdiseInactivateForm from './UdiseInactivateForm';
import { formatDateLabel, maskAadhaar } from '../utils/udiseFormatters';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const MATCH_TYPE_PILLS = [
  { key: 'all', label: 'All Duplicates' },
  { key: 'pen', label: 'PEN' },
  { key: 'aadhaar', label: 'AADHAAR' },
  { key: 'identity', label: 'Name / Father / DOB' },
];

const badgeColorForLabel = (label = '') => {
  const low = String(label).toLowerCase();
  if (low.includes('another school')) return 'bg-rose-100 text-rose-800 border-rose-200';
  if (low.includes('pen')) return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (low.includes('aadhaar')) return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-sky-100 text-sky-800 border-sky-200';
};

const statusPillClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return 'bg-[#2E7D32] text-white';
  if (s === 'inactive') return 'bg-rose-700 text-white';
  if (s === 'dropbox') return 'bg-sky-600 text-white';
  return 'bg-amber-600 text-white';
};

const DuplicateStudentsPanel = ({
  apiUrl,
  formatClassDisplay,
  onDuplicateResolved,
  onBack,
}) => {
  const [matchType, setMatchType] = useState('all');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [scanData, setScanData] = useState({
    school: null,
    totalGroups: 0,
    totalDuplicateRecords: 0,
    countsByType: { all: 0, pen: 0, aadhaar: 0, identity: 0 },
    groups: [],
    records: [],
  });

  const [sortField, setSortField] = useState('group');
  const [sortDir, setSortDir] = useState('ascending');
  const [liveStatus, setLiveStatus] = useState('');
  const [selectedResolveStudent, setSelectedResolveStudent] = useState(null);
  const [dialogResetKey, setDialogResetKey] = useState(0);
  const resolveDialogRef = useRef(null);

  const uid = useId();
  const searchInputId = `${uid}-dup-search`;
  const includeInactiveId = `${uid}-dup-include-inactive`;
  const tableCaptionId = `${uid}-dup-table-caption`;
  const resolveDialogTitleId = `${uid}-dup-resolve-title`;

  const renderClassName = useCallback(
    (val) => {
      if (!val) return '—';
      return formatClassDisplay ? formatClassDisplay(val) : val;
    },
    [formatClassDisplay]
  );

  const fetchDuplicates = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setIsLoading(true);
      setLoadError('');
      try {
        const token = localStorage.getItem('adminToken');
        const res = await axios.get(`${apiUrl}/students/duplicates`, {
          params: {
            matchType: 'all',
            includeInactive: includeInactive ? 'true' : 'false',
          },
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = {
          school: res.data?.school || null,
          totalGroups: Number(res.data?.totalGroups || 0),
          totalDuplicateRecords: Number(res.data?.totalDuplicateRecords || 0),
          countsByType: res.data?.countsByType || { all: 0, pen: 0, aadhaar: 0, identity: 0 },
          groups: Array.isArray(res.data?.groups) ? res.data.groups : [],
          records: Array.isArray(res.data?.records) ? res.data.records : [],
        };
        setScanData(payload);
        setLiveStatus(
          payload.totalGroups === 0
            ? 'Scan complete. No duplicate student records found.'
            : `Found ${payload.totalGroups} duplicate groups across ${payload.totalDuplicateRecords} student records.`
        );
      } catch (err) {
        const msg = err.response?.data?.message || 'Failed to scan duplicate student records';
        setLoadError(msg);
        if (!silent) toast.error(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [apiUrl, includeInactive]
  );

  useEffect(() => {
    fetchDuplicates();
  }, [fetchDuplicates]);

  useEffect(() => {
    const el = resolveDialogRef.current;
    if (!el) return;
    if (selectedResolveStudent) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [selectedResolveStudent]);

  const handleSort = (field, label) => {
    const nextDir =
      sortField === field && sortDir === 'ascending' ? 'descending' : 'ascending';
    setSortField(field);
    setSortDir(nextDir);
    setLiveStatus(`Sorted duplicate records by ${label}, ${nextDir}.`);
  };

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (scanData.groups || []).filter((grp) => {
      if (matchType !== 'all') {
        const matchesCat =
          matchType === 'pen'
            ? grp.matchTypes.includes('pen') || grp.matchTypes.includes('cross_school_pen')
            : grp.matchTypes.includes(matchType);
        if (!matchesCat) return false;
      }
      if (!q) return true;
      const hay = [
        grp.groupKey,
        ...grp.matchLabels,
        ...(grp.crossSchoolConflicts || []).flatMap((c) => [c.school_name, c.udise_code, c.pen_number]),
        ...(grp.records || []).flatMap((r) => [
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
      return hay.includes(q);
    });
  }, [scanData.groups, matchType, searchQuery]);

  const sortedRows = useMemo(() => {
    const flat = filteredGroups.flatMap((grp) => grp.records || []);
    const factor = sortDir === 'ascending' ? 1 : -1;
    const valFor = (row) => {
      if (sortField === 'group') return row.group_index || 0;
      if (sortField === 'pen') return String(row.pen_number || '');
      if (sortField === 'name') return String(row.student_name || '');
      if (sortField === 'class') return `${renderClassName(row.grade)} ${row.section || ''}`;
      return String(row.group_index || '');
    };
    return [...flat].sort((a, b) => {
      if (sortField === 'group') {
        const cmp = (valFor(a) - valFor(b)) * factor;
        return cmp !== 0 ? cmp : collator.compare(a.student_name || '', b.student_name || '');
      }
      return collator.compare(valFor(a), valFor(b)) * factor;
    });
  }, [filteredGroups, sortField, sortDir, renderClassName]);

  const resolveSiblingPen = useMemo(() => {
    if (!selectedResolveStudent) return '';
    const grp = (scanData.groups || []).find((g) => g.groupKey === selectedResolveStudent.group_key);
    const ownPen = String(selectedResolveStudent.pen_number || '').trim().toUpperCase();
    const siblingWithOtherPen = (grp?.records || []).find(
      (r) =>
        String(r.id) !== String(selectedResolveStudent.id) &&
        String(r.enrollment_status || '').toLowerCase() !== 'inactive' &&
        String(r.pen_number || '').trim() &&
        !['NA', 'N/A', '-'].includes(String(r.pen_number || '').trim().toUpperCase())
    );
    if (siblingWithOtherPen) return String(siblingWithOtherPen.pen_number).trim();
    const conflictPen = (grp?.crossSchoolConflicts || [])[0]?.pen_number;
    if (conflictPen) return String(conflictPen).trim();
    return ownPen && !['NA', 'N/A', '-'].includes(ownPen) ? ownPen : '';
  }, [selectedResolveStudent, scanData.groups]);

  const renderSortIcon = (field) => {
    if (sortField !== field) return <FaArrowUp aria-hidden="true" className="text-[10px] opacity-30" />;
    return sortDir === 'ascending' ? (
      <FaArrowUp aria-hidden="true" className="text-[10px]" />
    ) : (
      <FaArrowDown aria-hidden="true" className="text-[10px]" />
    );
  };

  return (
    <section className="space-y-3" aria-label="Duplicate Students Records">
      <div className="sr-only" role="status" aria-live="polite">
        {liveStatus}
      </div>

      {/* Outer Module Title matching UDISE+ Duplicate Students Records screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <h3 className="text-base sm:text-lg font-semibold text-slate-900">
          Duplicate Students Records
        </h3>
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

      {/* Main White Bordered Card matching screenshot structure */}
      <div className="bg-white rounded border border-slate-200 shadow-xs overflow-hidden">
        {/* Card Top Strip: Match filter pills (left) & "PEN - Permanent Education Number" (right) */}
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-1.5">
            {MATCH_TYPE_PILLS.map((pill) => {
              const count = scanData.countsByType?.[pill.key] ?? 0;
              const active = matchType === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setMatchType(pill.key)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#1E4E8C] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            <label
              htmlFor={includeInactiveId}
              className="ml-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer select-none"
            >
              <input
                id={includeInactiveId}
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="rounded border-slate-300 text-[#1E4E8C] focus:ring-[#1E4E8C]"
              />
              <span>Include Inactive</span>
            </label>

            <button
              type="button"
              onClick={() => fetchDuplicates()}
              disabled={isLoading}
              aria-label="Rescan student records for duplicates"
              className="ml-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FaSyncAlt aria-hidden="true" className={isLoading ? 'animate-spin text-[10px]' : 'text-[10px]'} />
              <span>Scan</span>
            </button>
          </div>

          <span className="text-xs font-bold text-slate-900 ml-auto">
            PEN - Permanent Education Number
          </span>
        </div>

        {/* Search & Summary Toolbar matching screenshot right-aligned Search box */}
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 font-medium">
            {isLoading ? (
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <FaSpinner aria-hidden="true" className="animate-spin text-[11px]" />
                Scanning centralized student records...
              </span>
            ) : filteredGroups.length === 0 ? (
              <span>0 duplicate groups found</span>
            ) : (
              <span>
                Showing <strong className="text-slate-900">{filteredGroups.length}</strong> duplicate{' '}
                {filteredGroups.length === 1 ? 'group' : 'groups'} (
                <strong className="text-slate-900">{sortedRows.length}</strong> records)
              </span>
            )}
          </div>

          <search className="w-full sm:w-52 ml-auto relative">
            <label htmlFor={searchInputId} className="sr-only">
              Search duplicate student records
            </label>
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="w-full h-8 pl-3 pr-8 rounded-xs border border-slate-300 text-xs text-slate-800 outline-none focus:border-[#1E4E8C]"
            />
            <FaSearch aria-hidden="true" className="absolute right-2.5 top-2.5 text-slate-400 text-xs pointer-events-none" />
          </search>
        </div>

        {/* Results or Clean Empty Area */}
        {loadError ? (
          <div className="mx-4 mb-4 rounded border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <FaExclamationTriangle aria-hidden="true" />
              <span>{loadError}</span>
            </span>
            <button
              type="button"
              onClick={() => fetchDuplicates()}
              className="px-3 py-1 rounded bg-rose-700 text-white text-[11px] font-bold hover:bg-rose-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !isLoading && sortedRows.length === 0 ? (
          <div className="px-4 py-12 text-center border-t border-slate-100">
            <div className="inline-flex flex-col items-center gap-2 text-slate-500">
              <FaCheckCircle aria-hidden="true" className="text-2xl text-emerald-600/80" />
              <p className="text-xs font-semibold text-slate-700">
                No Duplicate Student Records Found
              </p>
              <p className="text-[11px] text-slate-500 max-w-md">
                {searchQuery || matchType !== 'all'
                  ? 'No duplicate records match your current filter or search query.'
                  : 'All scanned students in your school have distinct PEN, AADHAAR, and identity entries.'}
              </p>
              {(searchQuery || matchType !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setMatchType('all');
                  }}
                  className="mt-1 px-3 py-1 rounded border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : null}

        {sortedRows.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="overflow-x-auto max-h-[540px] border-t border-slate-200"
          >
            <table className="w-full min-w-[980px] text-left text-xs border-collapse">
              <caption id={tableCaptionId} className="sr-only">
                Duplicate Students Records detected across PEN, AADHAAR, and Identity
              </caption>
              <thead className="sticky top-0 bg-[#EAEFF5] text-[#1B2559] z-10 border-b border-slate-300">
                <tr className="divide-x divide-slate-200">
                  <th
                    scope="col"
                    aria-sort={sortField === 'group' ? sortDir : undefined}
                    className="p-0 font-bold min-w-[200px]"
                  >
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => handleSort('group', 'Duplicate Group')}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-1.5 font-bold text-[#1B2559] cursor-pointer text-left"
                    >
                      <span>Duplicate Group / Match</span>
                      {renderSortIcon('group')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortField === 'pen' ? sortDir : undefined}
                    className="p-0 font-bold min-w-[125px]"
                  >
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => handleSort('pen', 'PEN')}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-1.5 font-bold text-[#1B2559] cursor-pointer text-left"
                    >
                      <span>PEN</span>
                      {renderSortIcon('pen')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortField === 'name' ? sortDir : undefined}
                    className="p-0 font-bold min-w-[220px]"
                  >
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => handleSort('name', "Student's Name")}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-1.5 font-bold text-[#1B2559] cursor-pointer text-left"
                    >
                      <span>Student&apos;s Name (as Per School record)</span>
                      {renderSortIcon('name')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortField === 'class' ? sortDir : undefined}
                    className="p-0 font-bold min-w-[100px]"
                  >
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => handleSort('class', 'Class / Section')}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-1.5 font-bold text-[#1B2559] cursor-pointer text-left"
                    >
                      <span>Class / Sec</span>
                      {renderSortIcon('class')}
                    </button>
                  </th>
                  <th scope="col" className="px-3.5 py-3 font-bold min-w-[95px]">
                    DOB
                  </th>
                  <th scope="col" className="px-3.5 py-3 font-bold min-w-[165px]">
                    Father&apos;s / Mother&apos;s Name
                  </th>
                  <th scope="col" className="px-3.5 py-3 font-bold min-w-[120px]">
                    AADHAAR No.
                  </th>
                  <th scope="col" className="px-3.5 py-3 font-bold min-w-[90px]">
                    Status
                  </th>
                  <th scope="col" className="px-3.5 py-3 font-bold text-center min-w-[110px]">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedRows.map((row) => {
                  const isInactiveRow = String(row.enrollment_status || '').toLowerCase() === 'inactive';
                  return (
                    <tr
                      key={`${row.group_key}-${row.id}`}
                      className={`divide-x divide-slate-100 hover:bg-blue-50/30 ${
                        row.group_index % 2 === 1 ? 'bg-white' : 'bg-slate-50/50'
                      }`}
                    >
                      <td className="px-3.5 py-2.5 align-top space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-mono font-bold text-[11px] text-[#1B2559] bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {row.group_key}
                          </span>
                          {(row.match_labels || []).map((lbl) => (
                            <span
                              key={lbl}
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeColorForLabel(lbl)}`}
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                        {Array.isArray(row.cross_school_conflicts) && row.cross_school_conflicts.length > 0 && (
                          <div className="text-[10px] text-rose-700 font-medium leading-snug">
                            Also active at:{' '}
                            {row.cross_school_conflicts
                              .map((c) => `${c.school_name}${c.udise_code ? ` (${c.udise_code})` : ''}`)
                              .join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-800 align-top">
                        {row.pen_number || <span className="text-slate-400">Not Assigned</span>}
                      </td>
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="font-bold text-slate-900 uppercase">{row.student_name}</div>
                        {row.admission_id && (
                          <div className="text-[10px] text-slate-500 font-mono">Adm: {row.admission_id}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800 align-top">
                        {renderClassName(row.grade)} / {row.section || 'A'}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 align-top">
                        {formatDateLabel(row.date_of_birth)}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 uppercase align-top space-y-0.5">
                        <div>F: {row.father_name || '—'}</div>
                        <div className="text-[11px] text-slate-500">M: {row.mother_name || '—'}</div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 align-top">
                        {maskAadhaar(row.aadhar_number)}
                      </td>
                      <td className="px-3.5 py-2.5 align-top">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${statusPillClass(
                            row.enrollment_status
                          )}`}
                        >
                          {row.enrollment_status || 'ACTIVE'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-center align-top">
                        {isInactiveRow ? (
                          <span className="text-[11px] text-slate-400 font-medium">Resolved</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setDialogResetKey((k) => k + 1);
                              setSelectedResolveStudent(row);
                            }}
                            className="px-3 py-1 rounded bg-[#B91C2B] hover:bg-[#991B1B] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Inactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Native Confirmation Dialog to Resolve / Inactivate a Duplicate Record */}
      <dialog
        ref={resolveDialogRef}
        aria-labelledby={resolveDialogTitleId}
        onCancel={() => setSelectedResolveStudent(null)}
        className="udise-dialog m-auto w-full max-w-md rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 backdrop:bg-slate-900/50"
      >
        <div className="bg-[#B91C2B] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 id={resolveDialogTitleId} className="text-sm font-bold">
            Resolve Duplicate Student Entry
          </h3>
          <button
            type="button"
            onClick={() => setSelectedResolveStudent(null)}
            aria-label="Close duplicate resolution dialog"
            className="text-white/80 hover:text-white text-sm font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          {selectedResolveStudent && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">
                  {selectedResolveStudent.student_name}
                </span>
                <span className="font-mono text-[11px] text-slate-600">
                  {selectedResolveStudent.group_key}
                </span>
              </div>
              <div className="text-slate-600">
                Class {renderClassName(selectedResolveStudent.grade)} ({selectedResolveStudent.section || 'A'}) | PEN:{' '}
                <span className="font-mono">{selectedResolveStudent.pen_number || 'Not Assigned'}</span>
              </div>
              <div className="text-slate-600">
                Father: {selectedResolveStudent.father_name || '—'} | DOB:{' '}
                {formatDateLabel(selectedResolveStudent.date_of_birth)}
              </div>
            </div>
          )}

          <UdiseInactivateForm
            apiUrl={apiUrl}
            studentId={selectedResolveStudent?.id}
            enabled={Boolean(selectedResolveStudent?.id)}
            initialReason={resolveSiblingPen ? 'Duplicate Entry' : 'Wrong Entry'}
            initialDuplicatePen={resolveSiblingPen}
            initialRemarks={
              selectedResolveStudent?.match_labels?.length
                ? `Resolved from Duplicate Students Records (${selectedResolveStudent.match_labels.join(', ')})`
                : ''
            }
            resetKey={`${selectedResolveStudent?.id || 'none'}-${dialogResetKey}`}
            helperNote={
              resolveSiblingPen
                ? `Verified sibling PEN (${resolveSiblingPen}) pre-filled. Confirm reason and enter the confirmation code to mark this duplicate inactive.`
                : 'No sibling PEN is assigned in this duplicate group yet. Use "Wrong Entry" to remove a duplicate un-assigned entry, or enter the kept student PEN for "Duplicate Entry".'
            }
            onSuccess={() => {
              setSelectedResolveStudent(null);
              fetchDuplicates({ silent: true });
              if (typeof onDuplicateResolved === 'function') onDuplicateResolved();
            }}
            onCancel={() => setSelectedResolveStudent(null)}
          />
        </div>
      </dialog>
    </section>
  );
};

export default DuplicateStudentsPanel;
