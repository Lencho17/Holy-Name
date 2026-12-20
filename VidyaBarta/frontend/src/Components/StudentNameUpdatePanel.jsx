import React, { useId, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { FaExclamationTriangle, FaSave, FaSearch, FaSpinner } from 'react-icons/fa';

const formatShortAcademicYear = (session) => {
  const str = String(session || '2026-2027').trim();
  const match = str.match(/^(\d{4})-(\d{4})$/);
  if (match) return `${match[1]}-${match[2].slice(-2)}`;
  return str;
};

const maskDob = (dobStr) => {
  if (!dobStr) return '—';
  const str = String(dobStr).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `**/**/${isoMatch[1]}`;
  const dmyMatch = str.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmyMatch) return `**/**/${dmyMatch[3]}`;
  return str;
};

const maskAadhaar = (raw) => {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return 'Not Provided';
  if (digits.length >= 4) return `********${digits.slice(-4)}`;
  return digits;
};

const StudentNameUpdatePanel = ({
  apiUrl,
  fallbackSchoolName = '',
  adminRole = 'admin',
  formatClassDisplay,
  onStudentUpdated,
}) => {
  const baseId = useId();
  const [penQuery, setPenQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [record, setRecord] = useState(null); // { student, school, isActive }
  const [newName, setNewName] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateFeedback, setUpdateFeedback] = useState('');

  const fieldId = (suffix) => `${baseId}-${suffix}`;

  const handleLookupByPen = async (e) => {
    e.preventDefault();
    const cleanPen = penQuery.trim();
    if (!cleanPen) {
      setLookupError('Please enter a Student PEN before searching.');
      return;
    }

    setIsSearching(true);
    setLookupError('');
    setUpdateFeedback('');
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.get(`${apiUrl}/students/lookup-by-pen?pen=${encodeURIComponent(cleanPen)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.found && res.data.student) {
        setRecord({
          student: res.data.student,
          school: res.data.school || {},
          isActive: res.data.isActive !== false,
        });
        setNewName('');
      } else {
        setRecord(null);
        setLookupError('No active student record matched that PEN.');
      }
    } catch (err) {
      setRecord(null);
      setLookupError(err.response?.data?.message || 'Student PEN lookup failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleUpdateName = async (e) => {
    e.preventDefault();
    if (!record?.student?.id) return;

    const cleanName = newName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      setUpdateFeedback("Please enter the student's updated full name.");
      return;
    }

    setIsUpdating(true);
    setUpdateFeedback('');
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.put(
        `${apiUrl}/students/${record.student.id}/update-name`,
        { student_name: cleanName },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (res.data?.student) {
        setRecord((prev) => ({
          ...(prev || {}),
          student: res.data.student,
        }));
        setNewName('');
        const okMsg = res.data.message || "Student's name updated successfully.";
        setUpdateFeedback(okMsg);
        toast.success(okMsg);
        if (onStudentUpdated) onStudentUpdated(res.data.student);
      }
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Failed to update student name.';
      setUpdateFeedback(errMsg);
      toast.error(errMsg);
    } finally {
      setIsUpdating(false);
    }
  };

  const student = record?.student || null;
  const school = record?.school || {};
  const isPlatformAdmin = ['superadmin', 'developer'].includes(String(adminRole || '').toLowerCase());
  const schoolChanges = Number(student?.name_change_count_school || 0);
  const adminChanges = Number(student?.name_change_count_admin || 0);
  const isSchoolLocked = Boolean(student && !isPlatformAdmin && schoolChanges >= 1);
  const isInactiveStudent = Boolean(record && !record.isActive);

  const aadhaarStatusText =
    student?.aadhaar_status ||
    (student?.aadhar_number ? 'Verified From UIDAI against Name, Gender & DOB' : 'Pending');
  const apaarStatusText = student?.apaar_status || (student?.pen_number ? 'Generated' : 'Pending');
  const isAadhaarVerified = aadhaarStatusText.toLowerCase().includes('verified');
  const isApaarGenerated = apaarStatusText.toLowerCase().includes('generated');

  return (
    <div className="bg-white border border-slate-300 rounded-md shadow-2xs overflow-hidden animate-fadeIn">
      {/* Top Bar: Student PEN Search (Left) + Single Name Change Notice (Right) */}
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white">
        <search>
          <form onSubmit={handleLookupByPen} className="flex flex-wrap items-center gap-2.5">
            <label htmlFor={fieldId('pen')} className="text-xs sm:text-sm font-bold text-[#1E3A5F]">
              Student PEN
            </label>
            <input
              id={fieldId('pen')}
              name="pen"
              type="text"
              inputMode="numeric"
              autoCorrect="off"
              spellCheck={false}
              value={penQuery}
              onChange={(e) => setPenQuery(e.target.value)}
              placeholder="e.g. 23343046652"
              className="h-9 w-52 sm:w-60 px-3 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="h-9 px-4 bg-[#1E4F8F] hover:bg-[#173D70] text-white text-xs sm:text-sm font-semibold rounded shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {isSearching ? <FaSpinner className="animate-spin" size={12} /> : <FaSearch size={11} />}
              <span>Go</span>
            </button>
          </form>
        </search>

        <div className="bg-[#FFF9E6] border border-[#F3DF9B] rounded px-3.5 py-2 text-xs text-slate-800">
          Students who are studying in this Current Academic Year can be updated,{' '}
          <span className="text-red-600 font-semibold">The student&apos;s name can be changed only once</span>
        </div>
      </div>

      {/* Lookup Feedback */}
      {lookupError && (
        <div role="status" className="m-4 px-3.5 py-2.5 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700 flex items-center gap-2">
          <FaExclamationTriangle size={12} />
          <span>{lookupError}</span>
        </div>
      )}

      {/* Center Read-Only Student Information Table */}
      {student ? (
        <div className="p-4 space-y-4">
          {isInactiveStudent && (
            <div className="px-3.5 py-2.5 rounded border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900">
              Note: This student is currently marked as &quot;{student.enrollment_status}&quot;. Only active students in the current academic year can be updated.
            </div>
          )}

          <div className="overflow-x-auto border border-slate-300 rounded-xs">
            <table className="w-full border-collapse text-xs text-left">
              <tbody className="divide-y divide-slate-200">
                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="w-[24%] bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    UDISE Code
                  </th>
                  <td className="w-[26%] px-3 py-2.5 text-slate-800 font-medium">
                    {school.udise_code || 'Not Configured'}
                  </td>
                  <th scope="row" className="w-[24%] bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Academic Year
                  </th>
                  <td className="w-[26%] px-3 py-2.5 text-slate-800 font-medium">
                    {formatShortAcademicYear(student.academic_session || '2026-2027')}
                  </td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    School Name
                  </th>
                  <td colSpan={3} className="px-3 py-2.5 text-slate-900 font-medium uppercase">
                    {school.name || fallbackSchoolName || '—'}
                  </td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Student&apos;s Name (as Per School record/School Admission Register)
                  </th>
                  <td className="px-3 py-2.5 text-slate-900 font-semibold uppercase">
                    {student.student_name || '—'}
                  </td>
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Class
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 font-medium">
                    {formatClassDisplay ? formatClassDisplay(student.grade || '—') : (student.grade || '—')}
                    {student.section ? ` (${student.section})` : ''}
                  </td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Gender (as Per School record/School Admission Register)
                  </th>
                  <td className="px-3 py-2.5 text-slate-800">{student.gender || '—'}</td>
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Date of Birth (as Per School record/School Admission Register) (DD/MM/YYYY)
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 font-mono">{maskDob(student.date_of_birth)}</td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Mother&apos;s Name
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 uppercase">{student.mother_name || '—'}</td>
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Father&apos;s Name
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 uppercase">{student.father_name || '—'}</td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    AADHAAR Number of Student
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 font-mono">{maskAadhaar(student.aadhar_number)}</td>
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    Name of Student as per/in AADHAAR Card
                  </th>
                  <td className="px-3 py-2.5 text-slate-800 uppercase">
                    {student.aadhaar_name || student.student_name || '—'}
                  </td>
                </tr>

                <tr className="divide-x divide-slate-200">
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    AADHAAR Status
                  </th>
                  <td className={`px-3 py-2.5 font-medium ${isAadhaarVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {aadhaarStatusText}
                  </td>
                  <th scope="row" className="bg-slate-50/70 px-3 py-2.5 font-bold text-[#1E3A5F]">
                    APAAR Status
                  </th>
                  <td className={`px-3 py-2.5 font-medium ${isApaarGenerated ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {apaarStatusText}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Bottom Section: Counters & Update Student Name Form */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="text-xs font-bold text-[#1E3A5F] flex flex-wrap items-center gap-2">
              <span>
                Student Name Changed By School:{' '}
                <span className="text-red-600">{schoolChanges}</span>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Student Name Changed By Admin:{' '}
                <span className="text-red-600">{adminChanges}</span>
              </span>
            </div>

            <form onSubmit={handleUpdateName} className="space-y-1.5">
              <label htmlFor={fieldId('new-name')} className="block text-xs font-bold text-[#1E3A5F]">
                Student&apos;s Name (as Per School record/School Admission Register)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id={fieldId('new-name')}
                  name="student_name"
                  type="text"
                  required
                  disabled={isSchoolLocked || isInactiveStudent || isUpdating}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="FIRST MIDDLE LAST NAME"
                  className="h-9 w-64 sm:w-80 px-3 text-xs sm:text-sm border border-slate-300 rounded bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={isSchoolLocked || isInactiveStudent || isUpdating}
                  className="h-9 px-4 bg-[#1E4F8F] hover:bg-[#173D70] text-white text-xs sm:text-sm font-semibold rounded shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isUpdating ? <FaSpinner className="animate-spin" size={12} /> : <FaSave size={12} />}
                  <span>{isUpdating ? 'Updating...' : 'Update Record'}</span>
                </button>
              </div>
              {isSchoolLocked && (
                <p className="text-xs text-red-600 font-medium pt-1">
                  Name change limit reached: School has already updated this student&apos;s name once.
                </p>
              )}
            </form>

            {updateFeedback && (
              <div role="status" aria-live="polite" className="text-xs font-medium text-slate-700">
                {updateFeedback}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-8 text-center text-xs text-slate-500">
          Enter an active student&apos;s <strong>Student PEN</strong> above and click <strong>Go</strong> to inspect their register details and update their official name.
        </div>
      )}
    </div>
  );
};

export default StudentNameUpdatePanel;
