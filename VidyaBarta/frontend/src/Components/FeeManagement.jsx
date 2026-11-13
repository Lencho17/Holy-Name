import React, { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { 
  FaMoneyCheckAlt, 
  FaLandmark, 
  FaExchangeAlt, 
  FaSpinner, 
  FaFileInvoiceDollar, 
  FaBullhorn, 
  FaUpload, 
  FaCheckCircle, 
  FaTimesCircle, 
  FaClock, 
  FaCopy, 
  FaCheck, 
  FaFileCsv, 
  FaExclamationTriangle, 
  FaSearch, 
  FaRedo,
  FaShieldAlt,
  FaDownload
} from 'react-icons/fa';
import FeeConfiguration from './FeeConfiguration';
import BankDetails from './BankDetails';
import ReadmissionCampaign from './ReadmissionCampaign';
import { SiteDataContext } from '../context/SiteDataContext';
import { generateFeeReceiptPdf } from '../utils/feeReceiptPdfGenerator';

const FeeManagement = ({ apiUrl, token, adminUser }) => {
  const { schoolProfile } = useContext(SiteDataContext) || {};
  const [activeTab, setActiveTab] = useState('configuration');
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Filter state
  const [statusFilter, setStatusFilter] = useState('all'); // all, pending, verified, rejected
  const [searchTerm, setSearchTerm] = useState('');

  // Bank Statement Reconciliation State
  const [statementFile, setStatementFile] = useState(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconciliationResult, setReconciliationResult] = useState(null);
  const [reconciliationError, setReconciliationError] = useState(null);
  const [showReconcileModal, setShowReconcileModal] = useState(false);

  // Manual Verify / Reject Modal
  const [actionTx, setActionTx] = useState(null);
  const [actionType, setActionType] = useState(null); // 'verify' | 'reject'
  const [rejectReason, setRejectReason] = useState('');
  const [actionProcessing, setActionProcessing] = useState(false);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${apiUrl}/fees/transactions`, { 
        headers: { Authorization: `Bearer ${token}` } 
      });
      setTransactions(res.data || []);
    } catch (err) {
      console.error('Error fetching transactions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'transactions') {
      fetchTransactions();
    }
  }, [activeTab, apiUrl, token]);

  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadTxReceipt = async (tx) => {
    try {
      const student = tx.students || {};
      const isAdmission = tx.fee_record_id?.startsWith('ADMISSION-');
      const feeCategory = isAdmission 
        ? 'Admission & Kit Fee' 
        : (tx.fee_record_id ? tx.fee_record_id.replace('-', ' ') : 'Quarterly Fee');

      const feeItems = [
        {
          description: `${feeCategory} - ${student.student_name || 'Student'} (${student.admission_id || tx.sbi_reference_id})`,
          amount: Number(tx.gross_amount || 0)
        }
      ];

      const receiptNumber = `RCP-${String(tx.id || Date.now()).substring(0, 8).toUpperCase()}`;
      const safeDate = tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB');

      await generateFeeReceiptPdf({
        schoolProfile: schoolProfile || {
          name: 'Holy Name Higher Secondary School',
          officeAddress: 'School Road, Near Circuit House, Assam, India',
          phone: '+91 373 232 0000',
          email: 'accounts@holyname.edu.in'
        },
        receiptNumber,
        receiptDate: safeDate,
        student: {
          name: student.student_name,
          admissionId: student.admission_id || (isAdmission ? tx.fee_record_id.replace('ADMISSION-', '') : 'N/A'),
          grade: student.grade,
          contactNumber: student.contact_number
        },
        feePeriod: feeCategory,
        feeItems,
        totalAmount: Number(tx.gross_amount || 0),
        paymentDetails: {
          method: tx.payment_method || 'UPI Transfer',
          utrNumber: tx.sbi_reference_id || tx.order_id || 'N/A',
          paymentDate: safeDate,
          verificationMethod: tx.sbi_response?.verification_method === 'bank_statement_csv' 
            ? 'Bank Statement Reconciled' 
            : 'Admin Verified & Approved',
          status: 'PAID & BANK VERIFIED'
        },
        isPending: false,
        autoDownload: true
      });
    } catch (err) {
      console.error('Error generating PDF receipt:', err);
      alert('Failed to generate fee receipt PDF.');
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setStatementFile(e.target.files[0]);
      setReconciliationError(null);
    }
  };

  const handleRunReconciliation = async (e) => {
    e.preventDefault();
    if (!statementFile) {
      setReconciliationError('Please select a bank statement CSV file.');
      return;
    }

    setReconciling(true);
    setReconciliationError(null);
    setReconciliationResult(null);

    try {
      const formData = new FormData();
      formData.append('statement', statementFile);

      const res = await axios.post(`${apiUrl}/fees/reconcile-statement`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      setReconciliationResult(res.data);
      setShowReconcileModal(true);
      // Refresh transactions after statement matching
      await fetchTransactions();
      setStatementFile(null);

    } catch (err) {
      console.error('Reconciliation error:', err);
      setReconciliationError(err.response?.data?.message || 'Failed to reconcile bank statement. Check file format.');
    } finally {
      setReconciling(false);
    }
  };

  const handleManualVerify = async () => {
    if (!actionTx) return;
    setActionProcessing(true);
    try {
      await axios.put(`${apiUrl}/fees/transactions/${actionTx.id}/verify`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Transaction verified successfully!');
      setActionTx(null);
      setActionType(null);
      fetchTransactions();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to verify transaction');
    } finally {
      setActionProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!actionTx) return;
    setActionProcessing(true);
    try {
      await axios.put(`${apiUrl}/fees/transactions/${actionTx.id}/reject`, {
        reason: rejectReason || 'Transaction ID not verified against bank statement'
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Transaction marked as rejected');
      setActionTx(null);
      setActionType(null);
      setRejectReason('');
      fetchTransactions();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reject transaction');
    } finally {
      setActionProcessing(false);
    }
  };

  // Filter transactions
  const filteredTransactions = transactions.filter(t => {
    const isPending = ['pending', 'Pending', 'pending_verification'].includes(t.status);
    const isVerified = ['Success', 'completed', 'Verified'].includes(t.status);
    const isRejected = ['rejected', 'Failed', 'failed'].includes(t.status);

    if (statusFilter === 'pending' && !isPending) return false;
    if (statusFilter === 'verified' && !isVerified) return false;
    if (statusFilter === 'rejected' && !isRejected) return false;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const studentName = (t.students?.student_name || '').toLowerCase();
      const admissionId = (t.students?.admission_id || '').toLowerCase();
      const ref = (t.sbi_reference_id || t.transaction_id || '').toLowerCase();
      return studentName.includes(term) || admissionId.includes(term) || ref.includes(term);
    }

    return true;
  });

  const pendingCount = transactions.filter(t => ['pending', 'Pending', 'pending_verification'].includes(t.status)).length;
  const verifiedCount = transactions.filter(t => ['Success', 'completed', 'Verified'].includes(t.status)).length;
  const rejectedCount = transactions.filter(t => ['rejected', 'Failed', 'failed'].includes(t.status)).length;

  const stats = {
    totalGross: transactions.reduce((acc, t) => acc + (parseFloat(t.gross_amount) || 0), 0),
    totalVerifiedGross: transactions.filter(t => ['Success', 'completed', 'Verified'].includes(t.status)).reduce((acc, t) => acc + (parseFloat(t.gross_amount) || 0), 0),
    totalNet: transactions.filter(t => ['Success', 'completed', 'Verified'].includes(t.status)).reduce((acc, t) => acc + (parseFloat(t.net_to_school) || 0), 0),
    totalTransactions: transactions.length,
    pendingCount
  };

  const isFinanceAdmin = ['admin', 'principal', 'developer', 'school_admin', 'superadmin'].includes(adminUser?.role?.toLowerCase());

  return (
    <div className="animate-fadeIn">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-black text-gray-800">Fee Management & Bank Statement Reconciliation</h2>
          <p className="text-gray-500 mt-1 text-xs">
            Manage fee structures, settlement bank accounts, and reconcile student UPI payments against CSV bank statements.
          </p>
        </div>
      </div>

      <div className="flex gap-2 sm:gap-4 mb-8 border-b border-gray-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('configuration')}
          className={`px-5 py-3 font-bold text-xs sm:text-sm border-b-2 transition-colors whitespace-nowrap ${activeTab === 'configuration' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
        >
          <FaMoneyCheckAlt className="inline mr-2" /> Fee Structure
        </button>

        {isFinanceAdmin && (
          <button
            onClick={() => setActiveTab('bank')}
            className={`px-5 py-3 font-bold text-xs sm:text-sm border-b-2 transition-colors whitespace-nowrap ${activeTab === 'bank' ? 'border-green-600 text-green-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            <FaLandmark className="inline mr-2" /> Bank & UPI Details
          </button>
        )}

        <button
          onClick={() => setActiveTab('readmission')}
          className={`px-5 py-3 font-bold text-xs sm:text-sm border-b-2 transition-colors whitespace-nowrap ${activeTab === 'readmission' ? 'border-orange-600 text-orange-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
        >
          <FaBullhorn className="inline mr-2" /> Readmissions
        </button>

        {isFinanceAdmin && (
          <button
            onClick={() => setActiveTab('transactions')}
            className={`px-5 py-3 font-bold text-xs sm:text-sm border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'transactions' ? 'border-purple-600 text-purple-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            <FaExchangeAlt className="inline" />
            <span>Transactions & Bank Statement Matcher</span>
            {pendingCount > 0 && (
              <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-amber-200">
                {pendingCount} Pending
              </span>
            )}
          </button>
        )}
      </div>

      {activeTab === 'configuration' && <FeeConfiguration apiUrl={apiUrl} token={token} />}
      {isFinanceAdmin && activeTab === 'bank' && <BankDetails apiUrl={apiUrl} token={token} />}
      {activeTab === 'readmission' && <ReadmissionCampaign apiUrl={apiUrl} token={token} />}
      
      {isFinanceAdmin && activeTab === 'transactions' && (
        <div className="space-y-6">
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-xl shrink-0">
                <FaFileInvoiceDollar />
              </div>
              <div>
                <p className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">Total Recorded</p>
                <p className="text-xl font-black text-gray-800">{stats.totalTransactions}</p>
              </div>
            </div>

            <div className={`p-5 rounded-2xl border shadow-sm flex items-center gap-3 ${stats.pendingCount > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-white border-gray-100'}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl shrink-0 ${stats.pendingCount > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500'}`}>
                <FaClock className={stats.pendingCount > 0 ? 'animate-pulse' : ''} />
              </div>
              <div>
                <p className="text-amber-800 text-[11px] font-bold uppercase tracking-wider">Pending (48h SLA)</p>
                <p className="text-xl font-black text-amber-950">{stats.pendingCount}</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center text-xl shrink-0">
                <FaExchangeAlt />
              </div>
              <div>
                <p className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">Verified Volume</p>
                <p className="text-xl font-black text-purple-900">₹{stats.totalVerifiedGross.toFixed(2)}</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl shrink-0">
                <FaLandmark />
              </div>
              <div>
                <p className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">Net School Inflow</p>
                <p className="text-xl font-black text-emerald-800">₹{stats.totalNet.toFixed(2)}</p>
              </div>
            </div>
          </div>

          {/* ======================= BANK STATEMENT RECONCILIATION ENGINE ======================= */}
          <div className="bg-gradient-to-br from-indigo-900 via-slate-900 to-purple-950 text-white p-6 md:p-8 rounded-3xl shadow-xl relative overflow-hidden">
            <div className="relative z-10">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-amber-300 border border-white/20 mb-2">
                    <FaFileCsv /> Automated Statement Reconciliation
                  </span>
                  <h3 className="text-xl md:text-2xl font-black tracking-tight">
                    Upload Bank Statement (CSV) to Match & Verify Payments
                  </h3>
                  <p className="text-xs text-white/70 max-w-2xl mt-1 leading-relaxed">
                    Upload official CSV bank statements exported from SBI, HDFC, ICICI, Axis, PNB, or Canara Bank. 
                    The automated engine extracts 12-digit UPI UTRs from deposit narrations, compares payable amounts, 
                    and verifies all matched student payments immediately.
                  </p>
                </div>
              </div>

              <form onSubmit={handleRunReconciliation} className="bg-white/10 backdrop-blur-md p-5 rounded-2xl border border-white/15 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-bold text-white/80 uppercase mb-2">
                    Select Statement CSV File
                  </label>
                  <input
                    type="file"
                    accept=".csv,text/csv,application/vnd.ms-excel"
                    onChange={handleFileChange}
                    className="w-full text-xs text-white/90 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-white file:text-indigo-900 hover:file:bg-white/90 cursor-pointer"
                  />
                  {statementFile && (
                    <p className="text-[11px] text-amber-300 mt-2 font-medium">
                      Selected: <strong>{statementFile.name}</strong> ({(statementFile.size / 1024).toFixed(1)} KB)
                    </p>
                  )}
                </div>

                <div className="w-full md:w-auto shrink-0 flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={reconciling || !statementFile}
                    className="w-full md:w-auto px-6 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-xs transition shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {reconciling ? (
                      <>
                        <FaSpinner className="animate-spin" /> Scanning & Matching Statement...
                      </>
                    ) : (
                      <>
                        <FaCheck /> Run Match & Verify Payments
                      </>
                    )}
                  </button>
                </div>
              </form>

              {reconciliationError && (
                <div className="mt-4 p-3 bg-red-500/20 border border-red-500/40 rounded-xl text-xs text-red-200 flex items-center gap-2">
                  <FaExclamationTriangle className="shrink-0 text-red-400" />
                  <span>{reconciliationError}</span>
                </div>
              )}
            </div>
          </div>

          {/* ======================= TRANSACTIONS LIST & FILTER BAR ======================= */}
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    statusFilter === 'all' 
                      ? 'bg-gray-800 text-white shadow-sm' 
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  All ({transactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('pending')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                    statusFilter === 'pending' 
                      ? 'bg-amber-600 text-white shadow-sm' 
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  <FaClock size={10} /> Pending Verification ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('verified')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                    statusFilter === 'verified' 
                      ? 'bg-emerald-600 text-white shadow-sm' 
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  <FaCheckCircle size={10} /> Verified ({verifiedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('rejected')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    statusFilter === 'rejected' 
                      ? 'bg-rose-600 text-white shadow-sm' 
                      : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
                  }`}
                >
                  Rejected ({rejectedCount})
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-full sm:w-64">
                  <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by student, UTR, ID..."
                    className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchTransactions}
                  className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl transition text-xs shrink-0"
                  title="Reload Transactions"
                >
                  <FaRedo />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-gray-500">
                <FaSpinner className="animate-spin inline mr-2 text-xl text-blue-600" /> Loading transactions...
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="py-12 text-center text-gray-400 font-medium">
                No transactions match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto border border-gray-100 rounded-2xl">
                <table className="w-full text-left text-xs min-w-[900px]">
                  <thead>
                    <tr className="bg-gray-50/80 text-gray-500 font-bold uppercase text-[10px] tracking-wider border-b border-gray-100">
                      <th className="p-3.5">Submission Date</th>
                      <th className="p-3.5">Student Details</th>
                      <th className="p-3.5">Fee Schedule</th>
                      <th className="p-3.5">Gross Amount</th>
                      <th className="p-3.5">Transaction ID / UTR</th>
                      <th className="p-3.5">Method</th>
                      <th className="p-3.5">48h SLA & Status</th>
                      <th className="p-3.5 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredTransactions.map(t => {
                      const isPending = ['pending', 'Pending', 'pending_verification'].includes(t.status);
                      const isVerified = ['Success', 'completed', 'Verified'].includes(t.status);
                      const isRejected = ['rejected', 'Failed', 'failed'].includes(t.status);
                      const utrStr = t.sbi_reference_id || t.transaction_id || t.utr_number || 'N/A';

                      return (
                        <tr key={t.id} className="hover:bg-gray-50/70 transition-colors">
                          <td className="p-3.5 text-gray-600 font-medium whitespace-nowrap">
                            {new Date(t.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            <span className="block text-[10px] text-gray-400">
                              {new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </td>

                          <td className="p-3.5">
                            <span className="font-bold text-gray-900 block text-xs">
                              {t.students?.student_name || 'N/A'}
                            </span>
                            <span className="text-[11px] text-gray-500">
                              Class {t.students?.grade || '-'} | ID: {t.students?.admission_id || '-'}
                            </span>
                          </td>

                          <td className="p-3.5 font-bold text-gray-700">
                            {t.fee_record_id || 'Fee'}
                          </td>

                          <td className="p-3.5 font-black text-gray-900 text-sm">
                            ₹{parseFloat(t.gross_amount).toFixed(2)}
                          </td>

                          <td className="p-3.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-indigo-900 bg-indigo-50 px-2 py-1 rounded-md border border-indigo-100 select-all">
                                {utrStr}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(utrStr, t.id)}
                                className="p-1 text-gray-400 hover:text-gray-700 transition"
                                title="Copy UTR"
                              >
                                {copiedId === t.id ? <FaCheck className="text-emerald-600 text-[11px]" /> : <FaCopy className="text-[11px]" />}
                              </button>
                            </div>
                          </td>

                          <td className="p-3.5 text-gray-600">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-700">
                              {t.payment_method || 'UPI'}
                            </span>
                          </td>

                          <td className="p-3.5">
                            {isVerified ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <FaCheckCircle size={10} /> Verified
                                </span>
                                <span className="block text-[10px] text-gray-400 mt-0.5">
                                  {t.sbi_response?.verification_method === 'bank_statement_csv' ? 'Statement Matched' : 'Admin Approved'}
                                </span>
                              </div>
                            ) : isPending ? (
                              <div>
                                {t.sla?.slaStatus === 'overdue_48h' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                    <FaClock size={9} /> Overdue 48h ({t.sla.hoursElapsed}h)
                                  </span>
                                ) : t.sla?.slaStatus === 'warning_24_48h' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                                    <FaClock size={9} /> Pending ({t.sla.hoursElapsed}h ago)
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                    <FaClock size={9} className="animate-spin" /> Pending ({t.sla?.hoursRemaining || 48}h left)
                                  </span>
                                )}
                                <span className="block text-[10px] text-gray-400 mt-0.5">
                                  Under 48h reconciliation
                                </span>
                              </div>
                            ) : (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                  <FaTimesCircle size={10} /> Rejected
                                </span>
                                {t.sbi_response?.rejection_reason && (
                                  <span className="block text-[10px] text-rose-600 mt-0.5 max-w-[150px] truncate" title={t.sbi_response.rejection_reason}>
                                    {t.sbi_response.rejection_reason}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="p-3.5 text-center">
                            {isPending && (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionTx(t);
                                    setActionType('verify');
                                  }}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition shadow-sm"
                                  title="Manually Verify Payment"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionTx(t);
                                    setActionType('reject');
                                    setRejectReason('');
                                  }}
                                  className="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-[11px] font-bold transition"
                                  title="Reject Invalid UTR"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                            {isVerified && (
                              <div className="flex items-center justify-center gap-1.5">
                                <span className="text-[11px] text-emerald-700 font-bold">
                                  ✓ Settled
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadTxReceipt(t)}
                                  className="px-2 py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[10px] font-bold transition flex items-center gap-1 border border-blue-200 shadow-xs"
                                  title="Download Fee Receipt (PDF)"
                                >
                                  <FaDownload size={9} /> Receipt
                                </button>
                              </div>
                            )}
                            {isRejected && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionTx(t);
                                  setActionType('verify');
                                }}
                                className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-[10px] font-bold transition"
                              >
                                Re-approve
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
        </div>
      )}

      {/* ======================= RECONCILIATION RESULT MODAL ======================= */}
      {showReconcileModal && reconciliationResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 md:p-8 shadow-2xl relative border border-gray-100 my-8 animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowReconcileModal(false)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition"
            >
              ✕
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg font-bold">
                <FaCheckCircle />
              </div>
              <div>
                <h3 className="text-xl font-black text-gray-900">
                  Bank Statement Reconciliation Complete
                </h3>
                <p className="text-xs text-gray-500">
                  {reconciliationResult.message}
                </p>
              </div>
            </div>

            {/* Reconciliation Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-100">
                <p className="text-[11px] font-bold text-emerald-700 uppercase">Auto-Verified</p>
                <p className="text-xl font-black text-emerald-900">{reconciliationResult.summary.verifiedCount || 0}</p>
              </div>

              <div className="p-3.5 bg-purple-50 rounded-2xl border border-purple-100">
                <p className="text-[11px] font-bold text-purple-700 uppercase">Verified Amount</p>
                <p className="text-xl font-black text-purple-900">₹{(reconciliationResult.summary.matchedVolume || 0).toFixed(0)}</p>
              </div>

              <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-100">
                <p className="text-[11px] font-bold text-amber-700 uppercase">Amount Mismatch</p>
                <p className="text-xl font-black text-amber-900">{reconciliationResult.summary.mismatchCount || 0}</p>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <p className="text-[11px] font-bold text-slate-600 uppercase">Unclaimed Credits</p>
                <p className="text-xl font-black text-slate-800">{reconciliationResult.summary.unclaimedCreditsCount || 0}</p>
              </div>
            </div>

            {/* Matched Details */}
            {reconciliationResult.matched && reconciliationResult.matched.length > 0 && (
              <div className="mb-6">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Verified Student Payments ({reconciliationResult.matched.length})
                </h4>
                <div className="max-h-52 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100 text-xs">
                  {reconciliationResult.matched.map((m, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between bg-white hover:bg-gray-50">
                      <div>
                        <p className="font-bold text-gray-800">{m.studentName} <span className="text-gray-400 font-normal">({m.admissionId})</span></p>
                        <p className="text-[11px] font-mono text-gray-500">UTR: {m.matchedUtr} | {m.feeRecordId}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-black text-emerald-700 block text-sm">₹{m.amount.toFixed(2)}</span>
                        <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">✓ Approved</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mismatch Warnings */}
            {reconciliationResult.amountMismatches && reconciliationResult.amountMismatches.length > 0 && (
              <div className="mb-6">
                <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FaExclamationTriangle className="text-amber-500" /> Amount Discrepancies (Require Review)
                </h4>
                <div className="max-h-40 overflow-y-auto border border-amber-200 rounded-xl divide-y divide-amber-100 text-xs bg-amber-50/50">
                  {reconciliationResult.amountMismatches.map((mis, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between">
                      <div>
                        <p className="font-bold text-amber-950">{mis.studentName}</p>
                        <p className="text-[11px] font-mono text-amber-800">UTR: {mis.submittedUtr}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-rose-700 block">
                          Expected: ₹{mis.expectedAmount} | Received: ₹{mis.actualAmount}
                        </span>
                        <span className="text-[10px] text-amber-700 font-bold">
                          Difference: ₹{mis.difference.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setShowReconcileModal(false)}
                className="px-6 py-2.5 bg-gray-800 text-white rounded-xl text-xs font-bold hover:bg-gray-900 transition shadow-sm"
              >
                Close Summary
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= MANUAL VERIFY / REJECT ACTION MODAL ======================= */}
      {actionTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative border border-gray-100 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-lg font-black text-gray-900 mb-2">
              {actionType === 'verify' ? 'Approve Payment Manually' : 'Reject Payment Reference'}
            </h3>
            
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-gray-700 mb-4 space-y-1">
              <p><span className="font-semibold text-gray-500">Student:</span> <strong className="text-gray-900">{actionTx.students?.student_name}</strong></p>
              <p><span className="font-semibold text-gray-500">Amount:</span> <strong className="text-gray-900">₹{parseFloat(actionTx.gross_amount).toFixed(2)}</strong></p>
              <p><span className="font-semibold text-gray-500">Transaction ID / UTR:</span> <code className="font-bold text-indigo-700">{actionTx.sbi_reference_id}</code></p>
              <p><span className="font-semibold text-gray-500">Fee Schedule:</span> {actionTx.fee_record_id}</p>
            </div>

            {actionType === 'reject' && (
              <div className="mb-4">
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                  Reason for Rejection *
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Transaction ID not found in bank statement, amount mismatch..."
                  className="w-full border border-gray-300 p-2.5 rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            )}

            {actionType === 'verify' && (
              <p className="text-xs text-gray-600 mb-4">
                Are you sure you want to approve this payment manually? This will update the student's status to <strong>Paid</strong> and credit the school escrow wallet.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  setActionTx(null);
                  setActionType(null);
                }}
                disabled={actionProcessing}
                className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition"
              >
                Cancel
              </button>

              {actionType === 'verify' ? (
                <button
                  type="button"
                  onClick={handleManualVerify}
                  disabled={actionProcessing}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 disabled:opacity-50"
                >
                  {actionProcessing ? <FaSpinner className="animate-spin" /> : <FaCheck />} Confirm Approval
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={actionProcessing}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 disabled:opacity-50"
                >
                  {actionProcessing ? <FaSpinner className="animate-spin" /> : <FaTimesCircle />} Confirm Rejection
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeeManagement;
