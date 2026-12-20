import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { FaCheckCircle, FaHeadset, FaSpinner } from 'react-icons/fa';

const SupportTicketsManager = ({ apiUrl, token }) => {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [statusDrafts, setStatusDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  const headers = { Authorization: `Bearer ${token}` };

  const loadTickets = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${apiUrl}/support-tickets`, {
        params: statusFilter !== 'All' ? { status: statusFilter } : undefined,
        headers,
      });
      const rows = Array.isArray(res.data) ? res.data : [];
      setTickets(rows);
    } catch {
      toast.error('Failed to load support tickets');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleUpdate = async (ticket) => {
    try {
      setSavingId(ticket.id);
      const nextStatus = statusDrafts[ticket.id] || (ticket.status === 'Open' ? 'Resolved' : ticket.status);
      const reply = replyDrafts[ticket.id] ?? ticket.admin_reply ?? '';
      await axios.patch(
        `${apiUrl}/support-tickets/${ticket.id}`,
        { status: nextStatus, admin_reply: reply },
        { headers }
      );
      toast.success(`Ticket ${ticket.ticket_number} updated (${nextStatus})`);
      loadTickets();
    } catch {
      toast.error('Failed to update ticket');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FaHeadset className="text-lg" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">Student Helpdesk &amp; Dispute Tickets</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Resolve UPI UTR disputes, attendance corrections, and student/parent portal queries
            </p>
          </div>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold bg-white"
        >
          <option value="All">All Statuses</option>
          <option value="Open">Open</option>
          <option value="In Review">In Review</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-500">
          <FaSpinner className="animate-spin inline mr-2 text-blue-600" /> Loading tickets...
        </div>
      ) : tickets.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">No support tickets matching your filter.</div>
      ) : (
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                      {t.ticket_number}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-xs font-semibold">
                      {t.category}
                    </span>
                    {t.reference_code && (
                      <span className="font-mono text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        Ref: {t.reference_code}
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-slate-900 mt-1.5 mb-0">{t.subject}</h4>
                  <p className="text-xs text-slate-600 mt-1 mb-0">{t.description}</p>
                </div>

                <div className="text-right text-xs">
                  <div className="font-bold text-slate-800">
                    {t.students?.student_name || 'Student'} ({t.students?.admission_id || '—'})
                  </div>
                  <div className="text-slate-500">Class {t.students?.grade || '—'}</div>
                  <span
                    className={`inline-block mt-1 px-2.5 py-0.5 rounded-full font-semibold ${
                      t.status === 'Resolved' || t.status === 'Closed'
                        ? 'bg-emerald-100 text-emerald-700'
                        : t.status === 'In Review'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-slate-200/70 items-center">
                <input
                  type="text"
                  value={replyDrafts[t.id] ?? t.admin_reply ?? ''}
                  onChange={(e) => setReplyDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                  placeholder="Write official reply to student..."
                  className="md:col-span-7 border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white"
                />
                <select
                  value={statusDrafts[t.id] ?? t.status}
                  onChange={(e) => setStatusDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                  className="md:col-span-3 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white font-semibold"
                >
                  <option value="Open">Open</option>
                  <option value="In Review">In Review</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
                <button
                  type="button"
                  disabled={savingId === t.id}
                  onClick={() => handleUpdate(t)}
                  className="md:col-span-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  {savingId === t.id ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />} Save
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SupportTicketsManager;
