import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaExclamationTriangle,
  FaPlus,
  FaCheck,
  FaBan,
  FaTrash,
  FaSearch,
  FaSpinner,
  FaRedo,
  FaUsers,
  FaUser,
} from 'react-icons/fa';
import { sortClasses } from '../utils/classOrder';

const FINE_CATEGORIES = [
  'Late Fee',
  'Library Fine',
  'Disciplinary Fine',
  'Lab / Property Damage',
  'Other',
];

const STATUS_BADGES = {
  Unpaid: 'bg-rose-50 text-rose-700 border-rose-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Waived: 'bg-amber-50 text-amber-700 border-amber-200',
};

const LateFeesAndFines = ({ apiUrl, token, classes = [] }) => {
  const [fines, setFines] = useState([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    unpaidCount: 0,
    unpaidTotal: 0,
    paidCount: 0,
    collectedTotal: 0,
    waivedCount: 0,
    waivedTotal: 0,
  });
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [targetMode, setTargetMode] = useState('student'); // 'student' | 'class'
  const [studentFilter, setStudentFilter] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [category, setCategory] = useState('Late Fee');
  const [amount, setAmount] = useState('');
  const [quarter, setQuarter] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState('');

  const authHeaders = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const fetchAllData = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const [finesRes, studentsRes] = await Promise.all([
        axios.get(`${apiUrl}/fees/fines`, authHeaders),
        axios.get(`${apiUrl}/students?limit=all&status=active`, authHeaders).catch(() => ({ data: { data: [] } })),
      ]);

      setFines(Array.isArray(finesRes.data?.fines) ? finesRes.data.fines : []);
      if (finesRes.data?.summary) {
        setSummary(finesRes.data.summary);
      }

      const rawStudents = studentsRes.data?.data || studentsRes.data || [];
      setStudents(Array.isArray(rawStudents) ? rawStudents : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load late fees & fines');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, authHeaders]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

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

  const filteredStudentChoices = useMemo(() => {
    const q = studentFilter.trim().toLowerCase();
    if (!q) return students.slice(0, 150);
    return students
      .filter((s) => {
        const name = String(s.student_name || '').toLowerCase();
        const adm = String(s.admission_id || '').toLowerCase();
        const grade = String(s.grade || '').toLowerCase();
        return name.includes(q) || adm.includes(q) || grade.includes(q);
      })
      .slice(0, 150);
  }, [students, studentFilter]);

  const filteredFines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fines.filter((fine) => {
      if (statusFilter !== 'all' && fine.status !== statusFilter) return false;
      if (!q) return true;
      const stuName = String(fine.students?.student_name || '').toLowerCase();
      const admId = String(fine.students?.admission_id || '').toLowerCase();
      const cat = String(fine.category || '').toLowerCase();
      const rsn = String(fine.reason || '').toLowerCase();
      return stuName.includes(q) || admId.includes(q) || cat.includes(q) || rsn.includes(q);
    });
  }, [fines, statusFilter, searchQuery]);

  const handleIssueFine = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const payload = {
      category,
      amount: Number(amount),
      quarter: quarter || null,
      due_date: dueDate || null,
      reason: reason.trim(),
    };

    if (targetMode === 'student') {
      if (!selectedStudentId) {
        toast.error('Please select a student');
        return;
      }
      payload.student_id = selectedStudentId;
    } else {
      if (!selectedClass) {
        toast.error('Please select a target class');
        return;
      }
      payload.class_level = selectedClass;
      if (selectedSection.trim()) {
        payload.section = selectedSection.trim().toUpperCase();
      }
    }

    try {
      setSubmitting(true);
      const res = await axios.post(`${apiUrl}/fees/fines`, payload, authHeaders);
      toast.success(res.data?.message || 'Fine recorded successfully');
      setAmount('');
      setReason('');
      await fetchAllData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to issue fine');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (fine, nextStatus) => {
    try {
      setBusyId(fine.id);
      await axios.patch(
        `${apiUrl}/fees/fines/${fine.id}`,
        { status: nextStatus },
        authHeaders
      );
      toast.success(`Marked as ${nextStatus}`);
      await fetchAllData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update fine status');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (fine) => {
    if (!window.confirm('Delete this fine record permanently?')) return;
    try {
      setBusyId(fine.id);
      await axios.delete(`${apiUrl}/fees/fines/${fine.id}`, authHeaders);
      toast.success('Fine deleted');
      await fetchAllData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete fine');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-800 flex items-center gap-2.5">
            <FaExclamationTriangle className="text-amber-500" />
            Late Fees &amp; Disciplinary Fines
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Issue individual or class-wide late charges, library fines, and damage recoveries. Unpaid fines automatically add to student fee dues.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAllData}
          disabled={loading}
          className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 flex items-center gap-2 self-start"
        >
          {loading ? <FaSpinner className="animate-spin" /> : <FaRedo />}
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-rose-100 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-rose-600">Unpaid Fine Dues</p>
          <p className="text-2xl font-black text-gray-900 mt-1">₹{Number(summary.unpaidTotal || 0).toLocaleString('en-IN')}</p>
          <p className="text-xs text-gray-500 mt-1">{summary.unpaidCount} pending student charge(s)</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Collected Fines</p>
          <p className="text-2xl font-black text-gray-900 mt-1">₹{Number(summary.collectedTotal || 0).toLocaleString('en-IN')}</p>
          <p className="text-xs text-gray-500 mt-1">{summary.paidCount} paid record(s)</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Waived Charges</p>
          <p className="text-2xl font-black text-gray-900 mt-1">₹{Number(summary.waivedTotal || 0).toLocaleString('en-IN')}</p>
          <p className="text-xs text-gray-500 mt-1">{summary.waivedCount} waived record(s)</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Ledger Entries</p>
          <p className="text-2xl font-black text-gray-900 mt-1">{summary.totalCount}</p>
          <p className="text-xs text-gray-500 mt-1">All recorded fines</p>
        </div>
      </div>

      {/* Issue Fine Form */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <FaPlus className="text-blue-600 text-sm" />
            Issue New Fine / Late Charge
          </h3>
          <div className="inline-flex bg-gray-100 p-1 rounded-xl border border-gray-200">
            <button
              type="button"
              onClick={() => setTargetMode('student')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                targetMode === 'student' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600'
              }`}
            >
              <FaUser /> Single Student
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('class')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                targetMode === 'class' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600'
              }`}
            >
              <FaUsers /> Entire Class
            </button>
          </div>
        </div>

        <form onSubmit={handleIssueFine} className="space-y-4">
          {targetMode === 'student' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Filter Student List</label>
                <input
                  type="text"
                  value={studentFilter}
                  onChange={(e) => setStudentFilter(e.target.value)}
                  placeholder="Type name, admission ID, or class..."
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Select Student</label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Choose Student ({filteredStudentChoices.length} shown) --</option>
                  {filteredStudentChoices.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.student_name} ({stu.admission_id || 'No ID'}) — {stu.grade}{stu.section ? `-${stu.section}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Target Class</label>
                <select
                  required
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Choose Class --</option>
                  {classOptions.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Section (Optional)</label>
                <input
                  type="text"
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  placeholder="Leave blank for all sections (e.g. A, B)"
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
              >
                {FINE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Amount (₹)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 150"
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Attach to Fee Quarter</label>
              <select
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Any Active Quarter</option>
                <option value="1">Quarter / Semester 1</option>
                <option value="2">Quarter / Semester 2</option>
                <option value="3">Quarter / Semester 3</option>
                <option value="4">Quarter / Semester 4</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Reason / Description</label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Late fee for Q2 installment / Unreturned library book"
                className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full md:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-xl font-bold text-sm shadow-sm flex items-center justify-center gap-2"
              >
                {submitting ? <FaSpinner className="animate-spin" /> : <FaPlus />}
                {submitting ? 'Issuing...' : 'Issue Fine'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Fines Ledger Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {['all', 'Unpaid', 'Paid', 'Waived'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, ID, or reason..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-12 flex items-center justify-center text-gray-500 gap-2 text-sm">
            <FaSpinner className="animate-spin text-blue-600" /> Loading fines ledger...
          </div>
        ) : filteredFines.length === 0 ? (
          <div className="p-12 text-center text-gray-500 text-sm">
            No fine records match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs font-bold uppercase text-gray-500 border-b border-gray-100">
                <tr>
                  <th className="p-4">Student</th>
                  <th className="p-4">Category &amp; Reason</th>
                  <th className="p-4">Quarter / Due</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredFines.map((fine) => (
                  <tr key={fine.id} className="hover:bg-gray-50/70">
                    <td className="p-4">
                      <div className="font-bold text-gray-900">{fine.students?.student_name || 'Student'}</div>
                      <div className="text-xs text-gray-500">
                        {fine.students?.admission_id || 'No ID'} · {fine.students?.grade || '-'}{fine.students?.section ? ` (${fine.students.section})` : ''}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 mb-1">
                        {fine.category}
                      </span>
                      <div className="text-gray-700 text-xs max-w-xs">{fine.reason}</div>
                      {fine.admin_remarks && (
                        <div className="text-[11px] text-gray-400 mt-0.5">{fine.admin_remarks}</div>
                      )}
                    </td>
                    <td className="p-4 text-xs text-gray-600">
                      <div>{fine.quarter ? `Quarter ${fine.quarter}` : 'Any Quarter'}</div>
                      <div className="text-gray-400">{fine.due_date || '-'}</div>
                    </td>
                    <td className="p-4 font-bold text-gray-900">
                      ₹{Number(fine.amount || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-4">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS_BADGES[fine.status] || STATUS_BADGES.Unpaid}`}>
                        {fine.status}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {fine.status === 'Unpaid' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === fine.id}
                              onClick={() => handleStatusUpdate(fine, 'Paid')}
                              title="Mark Paid"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1"
                            >
                              <FaCheck /> Paid
                            </button>
                            <button
                              type="button"
                              disabled={busyId === fine.id}
                              onClick={() => handleStatusUpdate(fine, 'Waived')}
                              title="Waive Fine"
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-bold flex items-center gap-1"
                            >
                              <FaBan /> Waive
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === fine.id}
                            onClick={() => handleStatusUpdate(fine, 'Unpaid')}
                            title="Reopen as Unpaid"
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold"
                          >
                            Reopen
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === fine.id}
                          onClick={() => handleDelete(fine)}
                          title="Delete Fine"
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                        >
                          <FaTrash />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default LateFeesAndFines;
