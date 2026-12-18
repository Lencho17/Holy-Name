import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaIdBadge,
  FaDownload,
  FaEye,
  FaSearch,
  FaSpinner,
  FaUsers,
  FaChalkboardTeacher,
  FaCheckSquare,
  FaSquare,
  FaRedo,
} from 'react-icons/fa';
import { sortClasses } from '../utils/classOrder';

const FORMAT_OPTIONS = [
  { id: 'combined-pdf', label: 'Combined PDF (All Selected)' },
  { id: 'zip-pdf', label: 'ZIP (Individual PDFs)' },
  { id: 'zip-png', label: 'ZIP (PNG Images)' },
  { id: 'zip-jpeg', label: 'ZIP (JPEG Images)' },
];

const BulkIDCardGenerator = ({ apiUrl, token, schoolProfile, classes = [], onPreviewStudent }) => {
  const [group, setGroup] = useState('students'); // 'students' | 'staff'
  const [students, setStudents] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const [format, setFormat] = useState('combined-pdf');
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);

  const authHeaders = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const loadDirectory = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const [studentsRes, staffRes] = await Promise.all([
        axios.get(`${apiUrl}/students?limit=all&status=active`, authHeaders).catch(() => ({ data: { data: [] } })),
        axios.get(`${apiUrl}/staff/admin/all-staff`, authHeaders).catch(() => ({ data: [] })),
      ]);
      const rawStudents = studentsRes.data?.data || studentsRes.data || [];
      setStudents(Array.isArray(rawStudents) ? rawStudents : []);
      const rawStaff = staffRes.data?.data || staffRes.data || [];
      setStaffList(Array.isArray(rawStaff) ? rawStaff : []);
    } catch {
      toast.error('Failed to load directory for ID cards');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, authHeaders]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const classOptions = useMemo(() => {
    const names = new Set();
    (classes || []).forEach((c) => {
      const val = typeof c === 'string' ? c : c?.class_level || c?.name;
      if (val) names.add(String(val).trim());
    });
    students.forEach((s) => {
      if (s.grade) names.add(String(s.grade).trim());
    });
    return sortClasses(Array.from(names), (x) => x);
  }, [classes, students]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (group === 'staff') {
      return staffList.filter((st) => {
        if (!q) return true;
        const name = String(st.name || '').toLowerCase();
        const email = String(st.email || '').toLowerCase();
        const role = String(st.job_profile || st.role || '').toLowerCase();
        return name.includes(q) || email.includes(q) || role.includes(q);
      });
    }

    return students.filter((stu) => {
      if (classFilter && String(stu.grade || '').trim() !== classFilter) return false;
      if (sectionFilter && String(stu.section || '').trim().toUpperCase() !== sectionFilter.trim().toUpperCase()) {
        return false;
      }
      if (!q) return true;
      const name = String(stu.student_name || '').toLowerCase();
      const adm = String(stu.admission_id || stu.roll_number || '').toLowerCase();
      const guardian = String(stu.guardian_name || '').toLowerCase();
      return name.includes(q) || adm.includes(q) || guardian.includes(q);
    });
  }, [group, students, staffList, classFilter, sectionFilter, searchQuery]);

  // Clear selection when switching between students & staff
  useEffect(() => {
    setSelectedIds([]);
  }, [group]);

  const allFilteredSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => selectedIds.includes(r.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredRecords.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredRecords.map((r) => r.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkGenerate = async () => {
    const chosenSet = new Set(selectedIds);
    const targets =
      selectedIds.length > 0
        ? filteredRecords.filter((r) => chosenSet.has(r.id))
        : filteredRecords;

    if (targets.length === 0) {
      toast.error('No records available to generate ID cards');
      return;
    }

    try {
      setGenerating(true);
      setProgress(10);

      const {
        generatePDFData,
        generateCombinedIDCardsPDF,
        generateImageCard,
      } = await import('../utils/IDCardGenerator');

      const safeSchoolName = (schoolProfile?.name || schoolProfile?.school_name || 'School')
        .replace(/[^a-z0-9]/gi, '_');

      if (format === 'combined-pdf') {
        setProgress(50);
        const doc = generateCombinedIDCardsPDF(targets, schoolProfile);
        doc.save(`${safeSchoolName}_${group}_ID_Cards.pdf`);
        setProgress(100);
        toast.success(`Downloaded combined PDF with ${targets.length} ID card(s)`);
        return;
      }

      const [{ default: JSZip }, { saveAs }] = await Promise.all([
        import('jszip'),
        import('file-saver'),
      ]);

      const zip = new JSZip();
      for (let i = 0; i < targets.length; i += 1) {
        const person = targets[i];
        const identifier = person.admission_id || person.roll_number || person.employee_id || person.id;
        const name = (person.student_name || person.name || 'Card').replace(/[^a-z0-9]/gi, '_');
        const baseName = `${group === 'students' ? 'Student' : 'Staff'}_${identifier}_${name}`;

        if (format === 'zip-pdf') {
          const pdfBytes = generatePDFData(person, schoolProfile);
          zip.file(`${baseName}.pdf`, pdfBytes);
        } else {
          const ext = format === 'zip-jpeg' ? 'jpeg' : 'png';
          const mime = format === 'zip-jpeg' ? 'image/jpeg' : 'image/png';
          const base64 = await generateImageCard(person, schoolProfile, mime);
          zip.file(`${baseName}.${ext}`, base64, { base64: true });
        }

        setProgress(15 + Math.floor(((i + 1) / targets.length) * 70));
      }

      setProgress(90);
      const blob = await zip.generateAsync({ type: 'blob' });
      saveAs(blob, `${safeSchoolName}_${group}_ID_Cards.zip`);
      setProgress(100);
      toast.success(`Exported ${targets.length} ID card(s) as ZIP`);
    } catch (err) {
      console.error('Bulk ID card generation failed:', err);
      toast.error('Failed to generate ID cards');
    } finally {
      setTimeout(() => {
        setGenerating(false);
        setProgress(0);
      }, 400);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-800 flex items-center gap-2.5">
            <FaIdBadge className="text-blue-600" />
            ID Cards Generator
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Generate print-ready CR80 student and staff ID cards as a combined PDF or ZIP bundle filtered by class and section.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-gray-100 p-1 rounded-xl border border-gray-200">
            <button
              type="button"
              onClick={() => setGroup('students')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                group === 'students' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600'
              }`}
            >
              <FaUsers /> Students ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setGroup('staff')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                group === 'staff' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600'
              }`}
            >
              <FaChalkboardTeacher /> Staff ({staffList.length})
            </button>
          </div>
          <button
            type="button"
            onClick={loadDirectory}
            disabled={loading}
            className="p-2.5 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50"
            title="Refresh directory"
          >
            {loading ? <FaSpinner className="animate-spin" /> : <FaRedo />}
          </button>
        </div>
      </div>

      {/* Filters & Export Bar */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={group === 'students' ? 'Search by student name or admission ID...' : 'Search by staff name, role, or email...'}
              className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {group === 'students' && (
            <>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Classes</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>

              <input
                type="text"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                placeholder="Section (e.g. A)"
                className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase text-gray-500 mr-1">Export Format:</span>
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  format === opt.id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={generating || filteredRecords.length === 0}
            onClick={handleBulkGenerate}
            className="px-5 py-2.5 bg-slate-900 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm shrink-0"
          >
            {generating ? <FaSpinner className="animate-spin" /> : <FaDownload />}
            {generating
              ? `Generating (${progress}%)...`
              : selectedIds.length > 0
                ? `Generate ${selectedIds.length} Selected`
                : `Generate All (${filteredRecords.length})`}
          </button>
        </div>

        {generating && (
          <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      {/* Directory List */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center text-gray-500 gap-2 text-sm">
            <FaSpinner className="animate-spin text-blue-600" /> Loading directory...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-12 text-center text-gray-500 text-sm">
            No {group} match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs font-bold uppercase text-gray-500 border-b border-gray-100">
                <tr>
                  <th className="p-4 w-12">
                    <button
                      type="button"
                      onClick={toggleSelectAllFiltered}
                      className="text-blue-600 hover:text-blue-800"
                      title={allFilteredSelected ? 'Deselect all shown' : 'Select all shown'}
                    >
                      {allFilteredSelected ? <FaCheckSquare /> : <FaSquare className="text-gray-300" />}
                    </button>
                  </th>
                  <th className="p-4">Name</th>
                  <th className="p-4">{group === 'students' ? 'Admission ID' : 'Role / Dept'}</th>
                  <th className="p-4">{group === 'students' ? 'Class & Section' : 'Email'}</th>
                  <th className="p-4">Contact</th>
                  {group === 'students' && onPreviewStudent && <th className="p-4 text-right">Preview</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRecords.slice(0, 200).map((record) => {
                  const isChecked = selectedIds.includes(record.id);
                  return (
                    <tr key={record.id} className={isChecked ? 'bg-blue-50/40' : 'hover:bg-gray-50/70'}>
                      <td className="p-4">
                        <button
                          type="button"
                          onClick={() => toggleOne(record.id)}
                          className="text-blue-600"
                        >
                          {isChecked ? <FaCheckSquare /> : <FaSquare className="text-gray-300" />}
                        </button>
                      </td>
                      <td className="p-4 font-bold text-gray-900">
                        {record.student_name || record.name || 'N/A'}
                      </td>
                      <td className="p-4 text-xs text-gray-600 font-mono">
                        {group === 'students'
                          ? record.admission_id || record.roll_number || 'N/A'
                          : record.job_profile || record.role || 'Staff'}
                      </td>
                      <td className="p-4 text-xs text-gray-600">
                        {group === 'students'
                          ? `${record.grade || '-'}${record.section ? ` (${record.section})` : ''}`
                          : record.email || '-'}
                      </td>
                      <td className="p-4 text-xs text-gray-600">
                        {record.contact_number || record.phone || '-'}
                      </td>
                      {group === 'students' && onPreviewStudent && (
                        <td className="p-4 text-right">
                          <button
                            type="button"
                            onClick={() => onPreviewStudent(record)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold"
                          >
                            <FaEye /> Preview Card
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRecords.length > 200 && (
              <div className="px-4 py-2.5 text-xs text-gray-500 bg-gray-50 border-t border-gray-100">
                Showing first 200 of {filteredRecords.length} matching records in preview table. Filter by class or section for targeted batches; &quot;Generate All&quot; includes all {filteredRecords.length} filtered records.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default BulkIDCardGenerator;
