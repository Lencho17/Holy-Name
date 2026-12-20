import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { FaMoneyBillWave, FaPlus, FaSpinner, FaTrash } from 'react-icons/fa';

const CATEGORIES = [
  'Salaries & Allowances',
  'Utilities & Electricity',
  'Maintenance & Repairs',
  'Stationery & Supplies',
  'Transport & Fuel',
  'Events & Activities',
  'IT & Equipment',
  'Petty Cash',
  'Other',
];

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card'];

const ExpenseLedger = ({ apiUrl, token }) => {
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({ totalExpenses: 0, totalFeeCollections: 0, netCashFlow: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [form, setForm] = useState({
    expense_date: new Date().toISOString().split('T')[0],
    category: 'Petty Cash',
    title: '',
    vendor_name: '',
    amount: '',
    payment_mode: 'Cash',
    reference_no: '',
    notes: '',
  });

  const headers = { Authorization: `Bearer ${token}` };

  const loadExpenses = async (cat = categoryFilter) => {
    try {
      setLoading(true);
      const res = await axios.get(`${apiUrl}/expenses`, {
        params: cat !== 'All' ? { category: cat } : undefined,
        headers,
      });
      setExpenses(res.data?.expenses || []);
      setSummary(res.data?.summary || { totalExpenses: 0, totalFeeCollections: 0, netCashFlow: 0 });
    } catch {
      toast.error('Failed to load expense ledger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses(categoryFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.post(`${apiUrl}/expenses`, form, { headers });
      toast.success('Expense recorded');
      setForm({
        expense_date: new Date().toISOString().split('T')[0],
        category: 'Petty Cash',
        title: '',
        vendor_name: '',
        amount: '',
        payment_mode: 'Cash',
        reference_no: '',
        notes: '',
      });
      loadExpenses(categoryFilter);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record expense');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this expense entry?')) return;
    try {
      await axios.delete(`${apiUrl}/expenses/${id}`, { headers });
      toast.success('Expense deleted');
      loadExpenses(categoryFilter);
    } catch {
      toast.error('Failed to delete expense');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <FaMoneyBillWave className="text-lg" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">School Expense &amp; Petty Cash Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Track operational spending and compare live net cash-flow against verified fee collections
              </p>
            </div>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold bg-white"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {/* Cash-Flow KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-xs font-semibold text-emerald-700">Verified Fee Collections</div>
            <div className="text-2xl font-black text-emerald-900 mt-1">
              ₹{Number(summary.totalFeeCollections || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-xs font-semibold text-rose-700">Recorded Expenses</div>
            <div className="text-2xl font-black text-rose-900 mt-1">
              ₹{Number(summary.totalExpenses || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${summary.netCashFlow >= 0 ? 'bg-blue-50 border-blue-200' : 'bg-amber-50 border-amber-200'}`}>
            <div className="text-xs font-semibold text-slate-700">Net Cash Position</div>
            <div className={`text-2xl font-black mt-1 ${summary.netCashFlow >= 0 ? 'text-blue-900' : 'text-amber-900'}`}>
              ₹{Number(summary.netCashFlow || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Add Expense Form */}
        <form onSubmit={handleSubmit} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 mb-6">
          <h3 className="text-sm font-bold text-slate-900 mb-0">Record New Expense</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Expense Title *"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="Amount (₹) *"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <input
              type="date"
              value={form.expense_date}
              onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <input
              type="text"
              value={form.vendor_name}
              onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
              placeholder="Vendor / Payee"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <select
              value={form.payment_mode}
              onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold"
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              value={form.reference_no}
              onChange={(e) => setForm({ ...form, reference_no: e.target.value })}
              placeholder="Receipt / UTR / Voucher No."
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {saving ? <FaSpinner className="animate-spin" /> : <FaPlus />} Add Expense
            </button>
          </div>
        </form>

        {/* Ledger Table */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading ledger...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider">
                  <th className="p-3">Date</th>
                  <th className="p-3">Particulars</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Mode / Ref</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      No expense entries recorded.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70">
                      <td className="p-3 whitespace-nowrap text-slate-600">{exp.expense_date}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{exp.title}</div>
                        {exp.vendor_name && <div className="text-slate-500">Payee: {exp.vendor_name}</div>}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                          {exp.category}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">
                        <div>{exp.payment_mode}</div>
                        {exp.reference_no && <div className="font-mono text-slate-400">{exp.reference_no}</div>}
                      </td>
                      <td className="p-3 font-bold text-rose-700">
                        ₹{Number(exp.amount).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(exp.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <FaTrash />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ExpenseLedger;
