import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaFileInvoiceDollar,
  FaDownload,
  FaCheckCircle,
  FaExclamationTriangle,
  FaUsers,
  FaChalkboardTeacher,
  FaPlus,
  FaSyncAlt,
  FaSave,
  FaShieldAlt,
} from 'react-icons/fa';
import { generateSaasInvoicePDF } from '../utils/saasInvoicePdfGenerator';

const formatPercent = (used, max) => {
  if (!max || max <= 0) return 0;
  return Math.min(100, Math.round((Number(used || 0) / Number(max)) * 100));
};

const statusBadgeClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'paid') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (s === 'overdue') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (s === 'cancelled') return 'bg-slate-100 text-slate-600 border-slate-200';
  return 'bg-amber-100 text-amber-800 border-amber-200';
};

export default function SaasBillingManager({ apiUrl, token, isSuperAdmin = false, schools: propSchools = [] }) {
  const [loading, setLoading] = useState(true);
  const [planData, setPlanData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [schools, setSchools] = useState(propSchools);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');

  // SuperAdmin Quota Override Form
  const [quotaForm, setQuotaForm] = useState({
    max_students: '',
    max_staff: '',
    billing_cycle: 'monthly',
    subscription_start: '',
    subscription_end: '',
    trial_ends_at: '',
    gst_number: '',
  });
  const [savingQuota, setSavingQuota] = useState(false);

  // SuperAdmin Invoice Generation Form
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState({
    school_id: '',
    billing_month: new Date().toISOString().slice(0, 7),
    plan_name: '',
    subtotal: '',
    gst_rate: '18',
    due_date: '',
    notes: '',
  });
  const [creatingInvoice, setCreatingInvoice] = useState(false);

  const authHeaders = useCallback(
    () => ({ headers: { Authorization: `Bearer ${token || localStorage.getItem('adminToken')}` } }),
    [token]
  );

  const syncQuotaFormFromSchool = useCallback((sch) => {
    if (!sch) return;
    setQuotaForm({
      max_students: sch.max_students ?? '',
      max_staff: sch.max_staff ?? '',
      billing_cycle: sch.billing_cycle || 'monthly',
      subscription_start: sch.subscription_start ? String(sch.subscription_start).slice(0, 10) : '',
      subscription_end: sch.subscription_end ? String(sch.subscription_end).slice(0, 10) : '',
      trial_ends_at: sch.trial_ends_at ? String(sch.trial_ends_at).slice(0, 10) : '',
      gst_number: sch.gst_number || '',
    });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isSuperAdmin) {
        let schoolList = propSchools;
        if (!schoolList || schoolList.length === 0) {
          const schRes = await axios.get(`${apiUrl}/superadmin/schools`, authHeaders()).catch(() => ({ data: [] }));
          schoolList = Array.isArray(schRes.data) ? schRes.data : [];
          setSchools(schoolList);
        }
        const invUrl = selectedSchoolId
          ? `${apiUrl}/saas-billing/invoices?school_id=${selectedSchoolId}`
          : `${apiUrl}/saas-billing/invoices`;
        const invRes = await axios.get(invUrl, authHeaders());
        setInvoices(Array.isArray(invRes.data) ? invRes.data : []);

        if (selectedSchoolId) {
          const target = schoolList.find((s) => String(s.id) === String(selectedSchoolId));
          syncQuotaFormFromSchool(target);
        }
      } else {
        const res = await axios.get(`${apiUrl}/saas-billing/my-plan`, authHeaders());
        setPlanData(res.data || null);
        setInvoices(Array.isArray(res.data?.invoices) ? res.data.invoices : []);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load SaaS subscription details');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, authHeaders, isSuperAdmin, propSchools, selectedSchoolId, syncQuotaFormFromSchool]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveQuota = async (e) => {
    e.preventDefault();
    if (!selectedSchoolId) {
      toast.error('Select a school first');
      return;
    }
    setSavingQuota(true);
    try {
      const res = await axios.put(
        `${apiUrl}/saas-billing/schools/${selectedSchoolId}/subscription`,
        quotaForm,
        authHeaders()
      );
      toast.success('School quota & subscription window updated');
      const updated = res.data?.school;
      if (updated) {
        setSchools((prev) => prev.map((s) => (String(s.id) === String(updated.id) ? { ...s, ...updated } : s)));
      }
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update quota settings');
    } finally {
      setSavingQuota(false);
    }
  };

  const handleGenerateInvoice = async (e) => {
    e.preventDefault();
    if (!invoiceForm.school_id || !invoiceForm.billing_month || invoiceForm.subtotal === '') {
      toast.error('School, billing month, and subtotal are required');
      return;
    }
    setCreatingInvoice(true);
    try {
      const res = await axios.post(`${apiUrl}/saas-billing/invoices`, invoiceForm, authHeaders());
      toast.success(`Invoice ${res.data?.invoice_number || ''} generated`);
      setShowInvoiceModal(false);
      setInvoiceForm({
        school_id: selectedSchoolId || '',
        billing_month: new Date().toISOString().slice(0, 7),
        plan_name: '',
        subtotal: '',
        gst_rate: '18',
        due_date: '',
        notes: '',
      });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate invoice');
    } finally {
      setCreatingInvoice(false);
    }
  };

  const handleStatusChange = async (invoiceId, nextStatus) => {
    try {
      await axios.patch(`${apiUrl}/saas-billing/invoices/${invoiceId}/status`, { status: nextStatus }, authHeaders());
      toast.success(`Invoice marked as ${nextStatus}`);
      setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? { ...inv, status: nextStatus } : inv)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update invoice status');
    }
  };

  const handleDownloadPdf = (invoice) => {
    try {
      const enriched = {
        ...invoice,
        schools: invoice.schools || planData?.school || {},
      };
      const doc = generateSaasInvoicePDF(enriched);
      doc.save(`${invoice.invoice_number || 'VidyaBarta-Invoice'}.pdf`);
      toast.success('Invoice PDF downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to render invoice PDF');
    }
  };

  const selectedSchoolObj = isSuperAdmin
    ? schools.find((s) => String(s.id) === String(selectedSchoolId))
    : planData?.school;

  const studentUsed = planData?.usage?.students ?? 0;
  const studentMax = planData?.limits?.maxStudents ?? 500;
  const studentPct = formatPercent(studentUsed, studentMax);

  const staffUsed = planData?.usage?.staff ?? 0;
  const staffMax = planData?.limits?.maxStaff ?? 50;
  const staffPct = formatPercent(staffUsed, staffMax);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FaFileInvoiceDollar className="text-blue-600" />
            {isSuperAdmin ? 'SaaS Subscriptions, Quotas & GST Invoicing' : 'Subscription Plan & SaaS GST Invoices'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {isSuperAdmin
              ? 'Manage school seat limits, subscription dates, and generate GST-compliant platform invoices.'
              : 'Monitor active student/staff capacity quotas and download GST tax invoices for your school.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <FaSyncAlt /> Refresh
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                setInvoiceForm((prev) => ({
                  ...prev,
                  school_id: selectedSchoolId || schools[0]?.id || '',
                  plan_name: selectedSchoolObj?.package || '',
                }));
                setShowInvoiceModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <FaPlus /> Generate GST Invoice
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          Loading subscription and billing data...
        </div>
      ) : (
        <>
          {/* School Admin Plan & Quota Overview */}
          {!isSuperAdmin && planData && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Plan Status Card */}
              <div className="bg-gradient-to-br from-slate-900 to-blue-950 text-white rounded-2xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-blue-200">Active SaaS Plan</span>
                    {planData.subscription?.isExpired ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-200 border border-rose-400/40">
                        Expired
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                        Active
                      </span>
                    )}
                  </div>
                  <h3 className="text-2xl font-extrabold mt-2">{planData.planName || 'Standard'}</h3>
                  <p className="text-xs text-blue-200 mt-1 capitalize">
                    Billing Cycle: {planData.subscription?.billingCycle || 'monthly'}
                    {planData.subscription?.gstNumber ? ` • GSTIN: ${planData.subscription.gstNumber}` : ''}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 text-xs space-y-1.5 text-blue-100">
                  <div className="flex justify-between">
                    <span>Renewal / Trial End:</span>
                    <span className="font-semibold text-white">
                      {planData.subscription?.subscriptionEnd
                        ? String(planData.subscription.subscriptionEnd).slice(0, 10)
                        : planData.subscription?.trialEndsAt
                          ? `Trial until ${String(planData.subscription.trialEndsAt).slice(0, 10)}`
                          : 'Unlimited / Standard'}
                    </span>
                  </div>
                  {planData.subscription?.daysRemaining !== null && planData.subscription?.daysRemaining !== undefined && (
                    <div className="flex justify-between">
                      <span>Days Remaining:</span>
                      <span className={`font-bold ${planData.subscription.daysRemaining <= 7 ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {Math.max(0, planData.subscription.daysRemaining)} day(s)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Student Quota */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Student Capacity</p>
                    <p className="text-3xl font-extrabold text-slate-900 mt-2">
                      {studentUsed} <span className="text-base font-semibold text-slate-400">/ {studentMax}</span>
                    </p>
                  </div>
                  <span className="p-3 rounded-xl bg-blue-50 text-blue-600">
                    <FaUsers size={18} />
                  </span>
                </div>
                <div className="mt-5">
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-slate-600">Usage</span>
                    <span className={studentPct >= 90 ? 'text-rose-600' : 'text-blue-700'}>{studentPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        studentPct >= 95 ? 'bg-rose-600' : studentPct >= 80 ? 'bg-amber-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${studentPct}%` }}
                    />
                  </div>
                  {studentPct >= 90 && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-2 flex items-center gap-1">
                      <FaExclamationTriangle /> Approaching enrollment limit. Contact VidyaBarta to upgrade.
                    </p>
                  )}
                </div>
              </div>

              {/* Staff Quota */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Teaching & Staff Seats</p>
                    <p className="text-3xl font-extrabold text-slate-900 mt-2">
                      {staffUsed} <span className="text-base font-semibold text-slate-400">/ {staffMax}</span>
                    </p>
                  </div>
                  <span className="p-3 rounded-xl bg-indigo-50 text-indigo-600">
                    <FaChalkboardTeacher size={18} />
                  </span>
                </div>
                <div className="mt-5">
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-slate-600">Usage</span>
                    <span className={staffPct >= 90 ? 'text-rose-600' : 'text-indigo-700'}>{staffPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        staffPct >= 95 ? 'bg-rose-600' : staffPct >= 80 ? 'bg-amber-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${staffPct}%` }}
                    />
                  </div>
                  {planData.subscription?.isExpired && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-2 flex items-center gap-1">
                      <FaExclamationTriangle /> Plan expired — new student & staff onboarding is paused.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SuperAdmin School Selector & Quota Override Form */}
          {isSuperAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <FaShieldAlt className="text-indigo-600" /> School Quota Override & Cycle Settings
                  </h3>
                  <p className="text-xs text-slate-500">Select a school to customize student/staff caps or filter invoices.</p>
                </div>
                <select
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white font-medium min-w-[240px]"
                >
                  <option value="">All Schools (Platform Invoices)</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.package || 'Standard'})
                    </option>
                  ))}
                </select>
              </div>

              {selectedSchoolId && (
                <form onSubmit={handleSaveQuota} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Max Students</label>
                    <input
                      type="number"
                      min="1"
                      placeholder="Package default"
                      value={quotaForm.max_students}
                      onChange={(e) => setQuotaForm({ ...quotaForm, max_students: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Max Staff</label>
                    <input
                      type="number"
                      min="1"
                      placeholder="Package default"
                      value={quotaForm.max_staff}
                      onChange={(e) => setQuotaForm({ ...quotaForm, max_staff: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Billing Cycle</label>
                    <select
                      value={quotaForm.billing_cycle}
                      onChange={(e) => setQuotaForm({ ...quotaForm, billing_cycle: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="annual">Annual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">School GSTIN</label>
                    <input
                      type="text"
                      placeholder="e.g. 18AABCU9603R1ZM"
                      value={quotaForm.gst_number}
                      onChange={(e) => setQuotaForm({ ...quotaForm, gst_number: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Subscription Start</label>
                    <input
                      type="date"
                      value={quotaForm.subscription_start}
                      onChange={(e) => setQuotaForm({ ...quotaForm, subscription_start: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Subscription End</label>
                    <input
                      type="date"
                      value={quotaForm.subscription_end}
                      onChange={(e) => setQuotaForm({ ...quotaForm, subscription_end: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Trial Ends At</label>
                    <input
                      type="date"
                      value={quotaForm.trial_ends_at}
                      onChange={(e) => setQuotaForm({ ...quotaForm, trial_ends_at: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={savingQuota}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                    >
                      <FaSave /> {savingQuota ? 'Saving...' : 'Save Quota Overrides'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Invoices Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                SaaS Tax Invoices ({invoices.length})
              </h3>
            </div>
            {invoices.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">
                No SaaS invoices generated yet.
              </div>
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="SaaS GST Invoices">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Invoice #</th>
                      {isSuperAdmin && <th className="py-3 px-4">School</th>}
                      <th className="py-3 px-4">Cycle / Plan</th>
                      <th className="py-3 px-4">Subtotal</th>
                      <th className="py-3 px-4">GST</th>
                      <th className="py-3 px-4">Total</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs font-bold text-slate-800">
                          {inv.invoice_number}
                          <div className="text-[11px] font-sans font-normal text-slate-400">
                            Due: {inv.due_date ? String(inv.due_date).slice(0, 10) : 'Upon Receipt'}
                          </div>
                        </td>
                        {isSuperAdmin && (
                          <td className="py-3 px-4 font-medium text-slate-800">
                            {inv.schools?.name || 'Partner School'}
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-800">{inv.billing_month}</span>
                          <div className="text-xs text-slate-500">{inv.plan_name || 'Standard'}</div>
                        </td>
                        <td className="py-3 px-4">₹{Number(inv.subtotal || 0).toFixed(2)}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          ₹{Number(inv.gst_amount || 0).toFixed(2)} ({Number(inv.gst_rate ?? 18)}%)
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          ₹{Number(inv.total_amount || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4">
                          {isSuperAdmin ? (
                            <select
                              value={inv.status || 'Pending'}
                              onChange={(e) => handleStatusChange(inv.id, e.target.value)}
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${statusBadgeClass(inv.status)}`}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Paid">Paid</option>
                              <option value="Overdue">Overdue</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          ) : (
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${statusBadgeClass(inv.status)}`}>
                              {inv.status === 'Paid' && <FaCheckCircle />} {inv.status || 'Pending'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer"
                          >
                            <FaDownload /> PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* SuperAdmin Generate Invoice Modal */}
      {showInvoiceModal && isSuperAdmin && (
        <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Generate SaaS GST Invoice</h3>
            <form onSubmit={handleGenerateInvoice} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">School *</label>
                <select
                  required
                  value={invoiceForm.school_id}
                  onChange={(e) => {
                    const sch = schools.find((s) => String(s.id) === e.target.value);
                    setInvoiceForm({
                      ...invoiceForm,
                      school_id: e.target.value,
                      plan_name: sch?.package || invoiceForm.plan_name,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select School</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Billing Month *</label>
                  <input
                    type="month"
                    required
                    value={invoiceForm.billing_month}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, billing_month: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Plan Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Premium"
                    value={invoiceForm.plan_name}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, plan_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Subtotal (INR) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={invoiceForm.subtotal}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, subtotal: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">GST (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={invoiceForm.gst_rate}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, gst_rate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={invoiceForm.due_date}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
                <textarea
                  rows={2}
                  placeholder="Optional payment instructions or remarks..."
                  value={invoiceForm.notes}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInvoiceModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingInvoice}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                >
                  {creatingInvoice ? 'Creating...' : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
