import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaCheckCircle,
  FaEnvelope,
  FaExternalLinkAlt,
  FaHistory,
  FaPaperPlane,
  FaSms,
  FaSpinner,
  FaUsers,
  FaWhatsapp,
} from 'react-icons/fa';

const MESSAGE_TEMPLATES = {
  custom: {
    label: 'Custom Circular',
    subject: '',
    body: '',
  },
  fee_due: {
    label: 'Fee Due Reminder',
    subject: 'Reminder: Pending School Fee Dues',
    body:
      'Dear Parent/Guardian,\n\nThis is a gentle reminder regarding pending school fee dues for your ward. Please pay via the UPI QR section in the Student Portal and submit the 12-digit Transaction / UTR ID.\n\nRegards,\nSchool Accounts Office',
  },
  upi_pending: {
    label: '48h UPI Verification Notice',
    subject: 'UPI Payment Received — Under 48h Bank Verification',
    body:
      'Dear Parent/Guardian,\n\nYour submitted UPI Transaction / UTR ID has been recorded and is queued for bank statement reconciliation (within 48 hours). Your receipt will unlock automatically once matched.\n\nRegards,\nAccounts Desk',
  },
  attendance: {
    label: 'Attendance Alert',
    subject: 'Student Attendance Follow-up',
    body:
      'Dear Parent/Guardian,\n\nPlease ensure regular attendance for your ward. Kindly inform the class teacher in advance in case of any planned leave.\n\nRegards,\nAcademic Office',
  },
  ptm: {
    label: 'PTM Invitation',
    subject: 'Parent-Teacher Meeting (PTM) Schedule',
    body:
      'Dear Parent/Guardian,\n\nYou are cordially invited to attend the upcoming Parent-Teacher Meeting (PTM) to review academic progress. Please check the Student Portal Notice Board for your class slot.\n\nRegards,\nPrincipal Office',
  },
};

const CLASS_OPTIONS = ['Nursery', 'LKG', 'UKG', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const CommunicationHub = ({ apiUrl, token }) => {
  const [audience, setAudience] = useState('All Parents');
  const [classLevel, setClassLevel] = useState('X');
  const [channel, setChannel] = useState('Email');
  const [templateKey, setTemplateKey] = useState('custom');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [alsoSendEmail, setAlsoSendEmail] = useState(false);

  const [sending, setSending] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [recipientPreview, setRecipientPreview] = useState(null);
  const [deliveryResult, setDeliveryResult] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const fetchLogs = async () => {
    try {
      setLogsLoading(true);
      const res = await axios.get(`${apiUrl}/communication`, { headers: authHeaders });
      setLogs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch communication logs:', err);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadPreview = async () => {
      try {
        setPreviewLoading(true);
        const params = { audience };
        if (audience === 'Class Parents') params.classLevel = classLevel;
        const res = await axios.get(`${apiUrl}/communication/recipients`, {
          params,
          headers: authHeaders,
        });
        if (!cancelled) {
          setRecipientPreview(res.data);
        }
      } catch {
        if (!cancelled) setRecipientPreview(null);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };
    loadPreview();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, classLevel]);

  const handleTemplateChange = (key) => {
    setTemplateKey(key);
    const tpl = MESSAGE_TEMPLATES[key];
    if (tpl && key !== 'custom') {
      setSubject(tpl.subject);
      setMessage(tpl.body);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!message.trim()) {
      toast.error('Message cannot be empty');
      return;
    }

    try {
      setSending(true);
      setDeliveryResult(null);
      const res = await axios.post(
        `${apiUrl}/communication`,
        {
          audience,
          classLevel: audience === 'Class Parents' ? classLevel : undefined,
          channel,
          subject: subject.trim() || undefined,
          templateKey,
          message,
          alsoSendEmail: channel !== 'Email' ? alsoSendEmail : false,
        },
        { headers: authHeaders }
      );

      const delivery = res.data?.delivery || null;
      setDeliveryResult(delivery);

      if (channel === 'Email') {
        if (delivery?.deliveredEmails > 0) {
          toast.success(`Delivered ${delivery.deliveredEmails} email(s) to ${audience}.`);
        } else {
          toast('No valid email addresses matched the selected audience.');
        }
      } else if (channel === 'WhatsApp') {
        toast.success(`Prepared ${delivery?.whatsappLinks?.length || 0} WhatsApp dispatch link(s).`);
      } else {
        toast.success(`Broadcast queued for ${delivery?.smsCount || 0} contact number(s).`);
      }

      fetchLogs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send broadcast');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <FaPaperPlane className="text-lg" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">Communication Hub</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Real Email SMTP dispatch and WhatsApp / SMS queues scoped to active school contacts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
            <FaUsers className="text-blue-600" />
            {previewLoading ? (
              <span>Resolving recipients...</span>
            ) : recipientPreview?.summary ? (
              <span>
                {recipientPreview.summary.total} recipients ({recipientPreview.summary.withEmail} emails • {recipientPreview.summary.withPhone} phones)
              </span>
            ) : (
              <span>Audience preview unavailable</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <form onSubmit={handleSend} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Target Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="All Parents">All Active Parents</option>
                    <option value="Class Parents">Specific Class Parents</option>
                    <option value="Fee Defaulters">Fee Defaulters</option>
                    <option value="Pending UPI Verification">Pending UPI Verification</option>
                    <option value="All Teaching Staff">All Teaching Staff</option>
                    <option value="All Non-Teaching Staff">All Non-Teaching Staff</option>
                  </select>
                </div>

                {audience === 'Class Parents' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Class</label>
                    <select
                      value={classLevel}
                      onChange={(e) => setClassLevel(e.target.value)}
                      className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      {CLASS_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>Class {cls}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Message Template</label>
                    <select
                      value={templateKey}
                      onChange={(e) => handleTemplateChange(e.target.value)}
                      className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      {Object.entries(MESSAGE_TEMPLATES).map(([k, tpl]) => (
                        <option key={k} value={k}>{tpl.label}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {audience === 'Class Parents' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Message Template</label>
                  <select
                    value={templateKey}
                    onChange={(e) => handleTemplateChange(e.target.value)}
                    className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {Object.entries(MESSAGE_TEMPLATES).map(([k, tpl]) => (
                      <option key={k} value={k}>{tpl.label}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Dispatch Channel</label>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setChannel('Email')}
                    className={`flex justify-center items-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                      channel === 'Email'
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <FaEnvelope /> Email SMTP
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('WhatsApp')}
                    className={`flex justify-center items-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                      channel === 'WhatsApp'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-2xs'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <FaWhatsapp /> WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('SMS')}
                    className={`flex justify-center items-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                      channel === 'SMS'
                        ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-2xs'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <FaSms /> SMS Queue
                  </button>
                </div>
              </div>

              {(channel === 'Email' || alsoSendEmail) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Email Subject</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={`Official Notice — ${audience}`}
                    className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              )}

              {channel !== 'Email' && (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alsoSendEmail}
                    onChange={(e) => setAlsoSendEmail(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Also dispatch official Email copy via SMTP ({recipientPreview?.summary?.withEmail ?? 0} with email)
                </label>
              )}

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-0">Message Content</label>
                  <span className="text-xs text-slate-400">{message.length} chars</span>
                </div>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  className="w-full border border-slate-200 p-3.5 rounded-xl text-sm resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                  placeholder={'Dear Parents,\n\nThis is to inform you that...'}
                />
              </div>

              <button
                disabled={sending || !message.trim()}
                type="submit"
                className={`w-full py-3 px-4 rounded-xl font-bold text-sm text-white flex justify-center items-center gap-2 transition-all cursor-pointer ${
                  channel === 'WhatsApp'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : channel === 'SMS'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                } disabled:opacity-50`}
              >
                {sending ? <FaSpinner className="animate-spin" /> : <FaPaperPlane />}
                {sending ? 'Dispatching...' : `Send via ${channel}`}
              </button>
            </form>
          </div>

          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 flex flex-col">
            <h3 className="font-bold text-slate-900 text-base mb-3 flex items-center gap-2">
              {channel === 'WhatsApp' ? (
                <FaWhatsapp className="text-emerald-600" />
              ) : channel === 'SMS' ? (
                <FaSms className="text-blue-600" />
              ) : (
                <FaEnvelope className="text-indigo-600" />
              )}
              Live Preview
            </h3>

            <div className="bg-[#E5DDD5] w-full rounded-2xl overflow-hidden shadow-inner border-4 border-slate-800 relative min-h-[300px] flex flex-col">
              <div className="bg-[#075E54] text-white px-3.5 py-2.5 font-bold text-xs flex items-center gap-2 z-10 shadow-xs">
                <div className="w-7 h-7 bg-white rounded-full flex items-center justify-center text-[#075E54] font-black text-xs shrink-0">
                  VB
                </div>
                <div className="min-w-0">
                  <div className="truncate">{audience}{audience === 'Class Parents' ? ` (${classLevel})` : ''}</div>
                  <div className="text-[11px] font-normal text-emerald-100">Official School Broadcast</div>
                </div>
              </div>
              <div className="p-3 flex-1 overflow-y-auto relative z-10 flex flex-col justify-end">
                {message ? (
                  <div className="bg-[#DCF8C6] text-slate-800 p-3 rounded-lg rounded-tr-none text-xs max-w-[90%] self-end shadow-xs whitespace-pre-wrap">
                    {subject && (channel === 'Email' || alsoSendEmail) && (
                      <div className="font-bold text-slate-900 border-b border-emerald-200 pb-1 mb-1.5">
                        {subject}
                      </div>
                    )}
                    {message}
                  </div>
                ) : (
                  <div className="text-center text-xs text-slate-500 bg-white/75 p-2.5 rounded-lg">
                    Type a message or pick a template to preview.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {deliveryResult && (
          <div className="mt-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                <FaCheckCircle className="text-emerald-600" />
                Dispatch Complete — {deliveryResult.status}
              </div>
              <div className="text-xs font-semibold text-emerald-800">
                Matched {deliveryResult.summary?.total ?? 0} • Emails Sent: {deliveryResult.deliveredEmails ?? 0} • Failed: {deliveryResult.failedEmails ?? 0} • Skipped (no email): {deliveryResult.skippedNoEmail ?? 0}
              </div>
            </div>

            {deliveryResult.whatsappLinks?.length > 0 && (
              <div className="mt-3 pt-3 border-t border-emerald-200/80">
                <p className="text-xs font-semibold text-emerald-900 mb-2">
                  One-Click WhatsApp Launch Links ({deliveryResult.whatsappLinks.length}):
                </p>
                <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {deliveryResult.whatsappLinks.map((item) => (
                    <a
                      key={item.id}
                      href={item.waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-white rounded-lg border border-emerald-200 text-xs hover:bg-emerald-100/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">{item.name}</div>
                        <div className="text-slate-500 truncate">{item.subtitle}</div>
                      </div>
                      <FaExternalLinkAlt className="text-emerald-600 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Broadcast History */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
          <FaHistory className="text-slate-500" /> Recent Broadcast History
        </h3>
        {logsLoading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading history...</div>
        ) : logs.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">No broadcasts recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Audience</th>
                  <th className="py-2.5 pr-4">Channel</th>
                  <th className="py-2.5 pr-4">Delivered</th>
                  <th className="py-2.5 pr-4">Message</th>
                  <th className="py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 whitespace-nowrap text-slate-500">
                      {log.created_at ? new Date(log.created_at).toLocaleDateString('en-GB') : '—'}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-800">{log.audience}</td>
                    <td className="py-3 pr-4 font-medium text-slate-600">{log.channel}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {log.recipient_count != null ? `${log.delivered_count ?? 0}/${log.recipient_count}` : '—'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 max-w-md truncate" title={log.message}>
                      {log.subject ? `${log.subject} — ` : ''}{log.message}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                          log.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-700'
                            : log.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {log.status || 'sent'}
                      </span>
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

export default CommunicationHub;
