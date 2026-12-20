import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaCalendarCheck,
  FaCheckCircle,
  FaClock,
  FaExclamationCircle,
  FaBookOpen,
  FaFileDownload,
  FaCheck,
  FaUndo,
  FaLifeRing,
  FaBus,
  FaBook,
  FaPaperPlane,
  FaSyncAlt,
  FaFilter,
} from 'react-icons/fa';

const ATTENDANCE_BADGE = {
  present: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  absent: 'bg-rose-100 text-rose-800 border-rose-200',
  late: 'bg-amber-100 text-amber-800 border-amber-200',
  'half-day': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  'half day': 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

const TICKET_CATEGORIES = [
  'UPI / Payment Dispute',
  'Attendance Correction',
  'Fee / Receipt Query',
  'Profile / Certificate Request',
  'General Support',
];

const TICKET_STATUS_BADGE = {
  Open: 'bg-amber-100 text-amber-800 border-amber-200',
  'In Review': 'bg-blue-100 text-blue-800 border-blue-200',
  Resolved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function StudentAttendancePanel({ apiUrl, token }) {
  const [month, setMonth] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    overall: { totalDays: 0, present: 0, absent: 0, late: 0, halfDay: 0, percentage: 0 },
    filteredSummary: { totalDays: 0, present: 0, absent: 0, late: 0, halfDay: 0, percentage: 0 },
    records: [],
  });

  const loadAttendance = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const url = `${apiUrl}/student-portal/attendance${month ? `?month=${encodeURIComponent(month)}` : ''}`;
      const res = await axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
      setData({
        overall: res.data?.overall || { totalDays: 0, present: 0, absent: 0, late: 0, halfDay: 0, percentage: 0 },
        filteredSummary: res.data?.filteredSummary || { totalDays: 0, present: 0, absent: 0, late: 0, halfDay: 0, percentage: 0 },
        records: Array.isArray(res.data?.records) ? res.data.records : [],
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load attendance records');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, month]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const summary = month ? data.filteredSummary : data.overall;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FaCalendarCheck className="text-blue-600" />
            Attendance Record
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track daily school attendance, late arrivals, and monthly attendance percentage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Filter attendance by month"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          />
          {month && (
            <button
              type="button"
              onClick={() => setMonth('')}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              All Months
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="col-span-2 lg:col-span-1 bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl p-4 sm:p-5 shadow-sm">
          <p className="text-xs uppercase font-semibold text-blue-100">
            {month ? 'Month Rate' : 'Overall Rate'}
          </p>
          <p className="text-3xl font-extrabold mt-1">{summary.percentage ?? 0}%</p>
          <p className="text-[11px] text-blue-100 mt-1">{summary.totalDays ?? 0} marked day(s)</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between text-emerald-600 text-xs font-semibold">
            <span>Present</span>
            <FaCheckCircle />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2">{summary.present ?? 0}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between text-rose-600 text-xs font-semibold">
            <span>Absent</span>
            <FaExclamationCircle />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2">{summary.absent ?? 0}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-600 text-xs font-semibold">
            <span>Late</span>
            <FaClock />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2">{summary.late ?? 0}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between text-indigo-600 text-xs font-semibold">
            <span>Half Day</span>
            <FaCalendarCheck />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2">{summary.halfDay ?? 0}</p>
        </div>
      </div>

      {/* Log Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Daily Attendance Log ({data.records.length})
          </h3>
          <span className="text-xs text-slate-500">
            Overall cumulative rate: <strong className="text-slate-800">{data.overall.percentage ?? 0}%</strong>
          </span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading attendance log...</div>
        ) : data.records.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No attendance entries found for the selected period.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]" tabIndex={0} role="region" aria-label="Attendance records">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Day</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.records.map((rec) => {
                  const key = String(rec.status || '').toLowerCase();
                  const badge = ATTENDANCE_BADGE[key] || 'bg-slate-100 text-slate-700 border-slate-200';
                  const dt = rec.date ? new Date(`${String(rec.date).slice(0, 10)}T00:00:00`) : null;
                  const dayName = dt && !isNaN(dt.getTime()) ? dt.toLocaleDateString('en-IN', { weekday: 'long' }) : '—';
                  return (
                    <tr key={rec.id || rec.date} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {rec.date ? String(rec.date).slice(0, 10) : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{dayName}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border capitalize ${badge}`}>
                          {rec.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function StudentHomeworkPanel({ apiUrl, token, assignments: initialAssignments = [], onAssignmentsChange }) {
  const [items, setItems] = useState(initialAssignments);
  const [loading, setLoading] = useState(initialAssignments.length === 0);
  const [typeFilter, setTypeFilter] = useState('All');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [noteDrafts, setNoteDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await axios.get(`${apiUrl}/student-portal/assignments?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const list = Array.isArray(res.data) ? res.data : [];
      setItems(list);
      if (onAssignmentsChange) onAssignmentsChange(list);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load homework & materials');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, onAssignmentsChange]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const types = useMemo(() => ['All', ...new Set(items.map((i) => i.material_type || 'Homework'))], [items]);
  const subjects = useMemo(() => ['All', ...new Set(items.map((i) => i.subject).filter(Boolean))], [items]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const mType = item.material_type || 'Homework';
        if (typeFilter !== 'All' && mType !== typeFilter) return false;
        if (subjectFilter !== 'All' && item.subject !== subjectFilter) return false;
        return true;
      }),
    [items, typeFilter, subjectFilter]
  );

  const handleToggleCompletion = async (item) => {
    const nextStatus = item.completion_status === 'completed' ? 'pending' : 'completed';
    setSavingId(item.id);
    try {
      await axios.post(
        `${apiUrl}/student-portal/assignments/${item.id}/complete`,
        {
          status: nextStatus,
          submission_note: noteDrafts[item.id] ?? item.submission_note ?? '',
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const updated = items.map((x) =>
        x.id === item.id
          ? {
              ...x,
              completion_status: nextStatus,
              submission_note: noteDrafts[item.id] ?? x.submission_note,
              completed_at: new Date().toISOString(),
            }
          : x
      );
      setItems(updated);
      if (onAssignmentsChange) onAssignmentsChange(updated);
      toast.success(nextStatus === 'completed' ? 'Marked as completed' : 'Marked as pending');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FaBookOpen className="text-blue-600" />
            Homework, Syllabus & Study Materials
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Download class handouts, track deadlines, and mark your homework completion.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer self-start sm:self-auto"
        >
          <FaSyncAlt /> Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-wrap items-center gap-3">
        <span className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
          <FaFilter /> Filters:
        </span>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {t === 'All' ? 'All Material Types' : t}
            </option>
          ))}
        </select>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
        >
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s === 'All' ? 'All Subjects' : s}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs text-slate-500 font-medium">
          Showing {filtered.length} of {items.length} item(s)
        </span>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Loading class homework & study materials...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          No homework or study materials posted for your class right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const isDone = item.completion_status === 'completed';
            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border p-5 shadow-xs flex flex-col justify-between gap-4 transition-all ${
                  isDone ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200/80'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        {item.material_type || 'Homework'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                        {item.subject}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        isDone
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {isDone ? 'Completed' : 'Pending'}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  {item.description && (
                    <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line">{item.description}</p>
                  )}

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                    {item.teacher_name && <span>By: <strong className="text-slate-700">{item.teacher_name}</strong></span>}
                    {item.deadline && (
                      <span>
                        Due: <strong className="text-slate-700">{String(item.deadline).slice(0, 10)}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <input
                    type="text"
                    data-no-uppercase="true"
                    placeholder="Optional completion note..."
                    value={noteDrafts[item.id] ?? item.submission_note ?? ''}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {item.file_url ? (
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                      >
                        <FaFileDownload /> Attachment
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">No attachment</span>
                    )}

                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() => handleToggleCompletion(item)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        isDone
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {isDone ? (
                        <>
                          <FaUndo /> Mark Pending
                        </>
                      ) : (
                        <>
                          <FaCheck /> Mark Completed
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function StudentHelpdeskPanel({ apiUrl, token }) {
  const [subTab, setSubTab] = useState('tickets');
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [books, setBooks] = useState([]);
  const [transport, setTransport] = useState(null);

  const [form, setForm] = useState({
    category: 'UPI / Payment Dispute',
    subject: '',
    reference_code: '',
    description: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [tRes, bRes, trRes] = await Promise.all([
        axios.get(`${apiUrl}/support-tickets/my`, { headers }).catch(() => ({ data: [] })),
        axios.get(`${apiUrl}/library/my-books`, { headers }).catch(() => ({ data: [] })),
        axios.get(`${apiUrl}/transport/my`, { headers }).catch(() => ({ data: null })),
      ]);
      setTickets(Array.isArray(tRes.data) ? tRes.data : []);
      setBooks(Array.isArray(bRes.data) ? bRes.data : []);
      setTransport(trRes.data || null);
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSubmitTicket = async (e) => {
    e.preventDefault();
    if (!form.subject.trim() || !form.description.trim()) {
      toast.error('Please enter both subject and details');
      return;
    }
    setSubmitting(true);
    try {
      const res = await axios.post(`${apiUrl}/support-tickets`, form, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success(`Ticket ${res.data?.ticket_number || ''} submitted`);
      setForm({
        category: 'UPI / Payment Dispute',
        subject: '',
        reference_code: '',
        description: '',
      });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FaLifeRing className="text-blue-600" />
            Helpdesk, Library & School Bus
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Raise UPI UTR or attendance tickets, check borrowed library books, and view your bus route details.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'tickets' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FaLifeRing /> Helpdesk ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('library')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'library' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FaBook /> Library ({books.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('transport')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'transport' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FaBus /> Transport
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Loading campus services...
        </div>
      ) : subTab === 'tickets' ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Submit New Ticket */}
          <form
            onSubmit={handleSubmitTicket}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4 self-start"
          >
            <h3 className="text-base font-bold text-slate-900">Raise New Support / Dispute Ticket</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Reference Code (UPI UTR / Date / Receipt #)
              </label>
              <input
                type="text"
                data-no-uppercase="true"
                placeholder="Optional e.g. UTR 418923451234"
                value={form.reference_code}
                onChange={(e) => setForm({ ...form, reference_code: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Subject *</label>
              <input
                type="text"
                required
                data-no-uppercase="true"
                placeholder="Brief summary of your issue"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Details *</label>
              <textarea
                rows={4}
                required
                data-no-uppercase="true"
                placeholder="Explain the transaction ID, attendance date, or request..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              <FaPaperPlane /> {submitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </form>

          {/* My Tickets List */}
          <div className="lg:col-span-3 space-y-3">
            {tickets.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No support tickets raised yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {t.ticket_number}
                      </span>
                      <span className="text-xs font-semibold text-blue-700">{t.category}</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        TICKET_STATUS_BADGE[t.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm sm:text-base">{t.subject}</h4>
                  <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line">{t.description}</p>
                  {t.reference_code && (
                    <p className="text-xs text-slate-500">
                      Reference: <strong className="font-mono text-slate-700">{t.reference_code}</strong>
                    </p>
                  )}
                  {t.admin_reply && (
                    <div className="mt-2 p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs text-slate-700">
                      <span className="font-bold text-blue-800 block mb-0.5">School Admin Reply:</span>
                      {t.admin_reply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : subTab === 'library' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {books.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              You have no borrowed or returned library book records.
            </div>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="My library books">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Book</th>
                    <th className="py-3 px-4">Issued</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Returned</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Fine</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {books.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800">{b.book?.title || 'Library Book'}</div>
                        <div className="text-xs text-slate-500">
                          {b.book?.author || '—'} {b.book?.isbn ? `• ISBN: ${b.book.isbn}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">{b.issue_date || '—'}</td>
                      <td className="py-3 px-4 text-xs">{b.due_date || '—'}</td>
                      <td className="py-3 px-4 text-xs">{b.returned_date || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            b.status === 'Returned'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : b.overdueDays > 0
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-blue-100 text-blue-800 border-blue-200'
                          }`}
                        >
                          {b.status === 'Issued' && b.overdueDays > 0 ? `Overdue (${b.overdueDays}d)` : b.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {Number(b.accruedFine || 0) > 0 ? `₹${Number(b.accruedFine).toFixed(2)}` : '₹0.00'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
          {!transport ? (
            <div className="text-center py-8 text-sm text-slate-500">
              No school bus route is currently assigned to your profile.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  Active Bus Pass
                </span>
                <h3 className="text-xl font-extrabold text-slate-900">
                  {transport.route?.route_name || 'Assigned Route'}
                </h3>
                <div className="space-y-1.5 text-sm text-slate-600">
                  <p>Vehicle #: <strong className="text-slate-900">{transport.route?.vehicle_number || '—'}</strong></p>
                  <p>Driver: <strong className="text-slate-900">{transport.route?.driver_name || '—'}</strong></p>
                  {transport.route?.driver_phone && (
                    <p>Driver Contact: <strong className="text-slate-900">{transport.route.driver_phone}</strong></p>
                  )}
                  {transport.route?.conductor_name && (
                    <p>Conductor: <strong className="text-slate-900">{transport.route.conductor_name}</strong></p>
                  )}
                </div>
              </div>

              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 space-y-2.5">
                <p className="text-xs font-bold uppercase text-slate-500">Boarding Stop & Schedule</p>
                <h4 className="text-lg font-bold text-slate-900">{transport.stop?.stop_name || 'Assigned Stop'}</h4>
                <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 block">Pickup Time</span>
                    <strong className="text-sm text-slate-900">{transport.stop?.pickup_time || '—'}</strong>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 block">Drop Time</span>
                    <strong className="text-sm text-slate-900">{transport.stop?.drop_time || '—'}</strong>
                  </div>
                </div>
                <div className="pt-2 flex justify-between items-center text-sm border-t border-slate-200">
                  <span className="text-slate-600">Monthly Transport Fee:</span>
                  <strong className="text-blue-700 font-extrabold">
                    ₹{Number(transport.stop?.monthly_fee || 0).toFixed(2)}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
