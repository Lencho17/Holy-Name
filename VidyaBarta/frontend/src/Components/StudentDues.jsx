import React, { useState, useContext, useEffect } from 'react';
import axios from 'axios';
import { 
  FaFileInvoiceDollar, 
  FaCheckCircle, 
  FaSpinner, 
  FaRupeeSign, 
  FaExclamationCircle, 
  FaClock, 
  FaCopy, 
  FaCheck, 
  FaQrcode, 
  FaTimes, 
  FaLandmark, 
  FaInfoCircle, 
  FaShieldAlt,
  FaDownload,
  FaMobileAlt
} from 'react-icons/fa';
import { SiteDataContext } from "../context/SiteDataContext";
import { FiShield } from 'react-icons/fi';
import { generateFeeReceiptPdf } from '../utils/feeReceiptPdfGenerator';

const StudentDues = () => {
  const { API_URL, schoolProfile } = useContext(SiteDataContext);
  const [formData, setFormData] = useState({ admissionId: '', contactNumber: '', isNewAdmission: 'false' });
  const [allDues, setAllDues] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Bank & UPI details
  const [bankDetails, setBankDetails] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [copiedNote, setCopiedNote] = useState(false);

  // Pay Modal State
  const [selectedQuarterData, setSelectedQuarterData] = useState(null); // { quarter, data }
  const [transactionIdInput, setTransactionIdInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI - Google Pay');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [submittingTxn, setSubmittingTxn] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [modalSuccess, setModalSuccess] = useState(null);

  // Fetch school bank & UPI details
  const fetchBankDetails = async () => {
    try {
      const res = await axios.get(`${API_URL}/fees/public-bank-details`);
      setBankDetails(res.data);
    } catch (err) {
      console.warn('Could not fetch public bank details, using fallback:', err);
      setBankDetails({
        school_name: 'Holy Name Higher Secondary School',
        upi_id: 'holyname.fees@sbi',
        account_holder_name: 'Holy Name Higher Secondary School',
        account_number: '39123456789',
        ifsc_code: 'SBIN0001234',
        bank_name: 'State Bank of India'
      });
    }
  };

  useEffect(() => {
    fetchBankDetails();
  }, [API_URL]);

  const fetchAllDues = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('studentToken');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      
      const promises = [1, 2, 3, 4].map(q => 
        axios.get(`${API_URL}/fees/my-dues`, {
          params: { ...formData, quarter: q },
          headers
        }).then(res => ({ quarter: q, data: res.data }))
      );

      const results = await Promise.all(promises);
      setAllDues(results);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch dues. Please check your credentials.');
      setAllDues(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('studentToken');
    if (token) {
      fetchAllDues();
    }
  }, [formData.isNewAdmission]);

  const handleOpenPayModal = (data, quarter) => {
    setSelectedQuarterData({ data, quarter });
    setTransactionIdInput('');
    setPaymentMethod('UPI - Google Pay');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setModalError(null);
    setModalSuccess(null);
  };

  const handleCopyUpi = () => {
    const upi = bankDetails?.upi_id || 'holyname.fees@sbi';
    navigator.clipboard.writeText(upi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleCopyAmount = (amt) => {
    navigator.clipboard.writeText(String(amt));
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2000);
  };

  const handleCopyNote = (note) => {
    navigator.clipboard.writeText(String(note));
    setCopiedNote(true);
    setTimeout(() => setCopiedNote(false), 2000);
  };

  const handleDownloadReceipt = async (qData, quarter, isPendingSlip = false) => {
    try {
      const studentInfo = allDues?.[0]?.data?.student || {};
      const rawBreakdown = qData?.breakdown || {};
      let feeItems = [];
      
      if (Array.isArray(rawBreakdown)) {
        feeItems = rawBreakdown.map(b => ({
          description: b.label || b.description || 'Fee Item',
          amount: Number(b.amount || 0)
        }));
      } else if (typeof rawBreakdown === 'object' && rawBreakdown !== null) {
        feeItems = Object.keys(rawBreakdown).map(k => ({
          description: k,
          amount: Number(rawBreakdown[k] || 0)
        }));
      }

      if (feeItems.length === 0) {
        feeItems = [
          { description: `Tuition & Academic Term Fee - Semester ${quarter}`, amount: Number(qData.total || 0) }
        ];
      }

      const receiptNumber = qData.transaction?.id 
        ? `RCP-${String(qData.transaction.id).substring(0, 8).toUpperCase()}` 
        : `RCP-SEM${quarter}-${Date.now().toString(36).toUpperCase()}`;

      await generateFeeReceiptPdf({
        schoolProfile: schoolProfile || {
          name: bankDetails?.school_name || 'Holy Name Higher Secondary School',
          officeAddress: 'School Road, Near Circuit House, Assam, India',
          phone: '+91 373 232 0000',
          email: 'accounts@holyname.edu.in'
        },
        receiptNumber,
        receiptDate: new Date().toLocaleDateString('en-GB'),
        student: {
          name: studentInfo.name || studentInfo.student_name,
          admissionId: studentInfo.admission_id || formData.admissionId,
          grade: studentInfo.grade,
          section: studentInfo.section,
          rollNumber: studentInfo.roll_number,
          fatherName: studentInfo.father_name || studentInfo.guardian_name,
          contactNumber: studentInfo.contact_number || formData.contactNumber
        },
        feePeriod: `Quarter ${quarter} (${qData.period || 'April - June'})`,
        feeItems,
        totalAmount: qData.total,
        paymentDetails: {
          method: qData.transaction?.payment_method || 'UPI Transfer',
          utrNumber: qData.transaction?.sbi_reference_id || qData.transactionId || 'N/A',
          paymentDate: qData.transaction?.created_at ? new Date(qData.transaction.created_at).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB'),
          verificationMethod: isPendingSlip ? 'Verification in Progress (48-Hour SLA)' : 'Bank Statement Reconciled & Approved',
          status: isPendingSlip ? 'PENDING 48H VERIFICATION' : 'PAID & BANK VERIFIED'
        },
        isPending: isPendingSlip,
        autoDownload: true
      });
    } catch (err) {
      console.error('Error generating fee receipt:', err);
      alert('Could not generate receipt PDF. Please try again.');
    }
  };

  const handleSubmitTransaction = async (e) => {
    e.preventDefault();
    if (!transactionIdInput.trim() || transactionIdInput.trim().length < 6) {
      setModalError('Please enter a valid Transaction ID / UTR number (at least 6 characters).');
      return;
    }

    setSubmittingTxn(true);
    setModalError(null);
    setModalSuccess(null);

    try {
      const token = localStorage.getItem('studentToken');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const payload = {
        admissionId: formData.admissionId,
        contactNumber: formData.contactNumber,
        studentId: selectedQuarterData.data.student_id,
        quarter: selectedQuarterData.quarter,
        fee_record_id: selectedQuarterData.data.fee_record_id,
        amount: selectedQuarterData.data.total,
        transactionId: transactionIdInput.trim(),
        paymentMethod,
        paymentDate
      };

      const res = await axios.post(`${API_URL}/fees/submit-transaction`, payload, { headers });

      setModalSuccess(res.data.message || 'Transaction ID submitted successfully!');
      
      // Refresh dues after brief delay
      setTimeout(() => {
        setSelectedQuarterData(null);
        fetchAllDues();
      }, 1500);

    } catch (err) {
      setModalError(err.response?.data?.message || 'Failed to submit transaction. Please check details.');
    } finally {
      setSubmittingTxn(false);
    }
  };

  const token = localStorage.getItem('studentToken');

  // Generate Dynamic Amount-Encoded UPI URI as per NPCI specs
  const upiId = bankDetails?.upi_id || 'holyname.fees@sbi';
  const schoolName = bankDetails?.school_name || schoolProfile?.name || 'Holy Name HS School';
  const totalAmount = selectedQuarterData?.data?.total || 0;
  const formattedAmount = Number(totalAmount).toFixed(2);
  const studentRef = (allDues?.[0]?.data?.student?.admission_id || formData.admissionId || 'FEES').replace(/[^a-zA-Z0-9]/g, '');
  const dynamicTxnNote = `FEES-Q${selectedQuarterData?.quarter || 1}-${studentRef}`.substring(0, 30);
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(schoolName)}&am=${formattedAmount}&cu=INR&tn=${encodeURIComponent(dynamicTxnNote)}`;

  return (
    <div className="bg-white rounded-3xl shadow-xl p-8 md:p-12 border border-gray-100 mt-8">
      <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
        <div className="flex items-center gap-3">
          <FaFileInvoiceDollar className="text-3xl text-blue-600" />
          <div>
            <h2 className="text-2xl font-black text-gray-800">My Dues & UPI Fee Payments</h2>
            <p className="text-xs text-gray-500">
              Pay via any UPI or Net Banking app, submit your Transaction ID once, and verify via 48h bank reconciliation.
            </p>
          </div>
        </div>

        {allDues && (
          <button
            onClick={() => fetchAllDues()}
            className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
          >
            <FaClock size={12} /> Refresh Status
          </button>
        )}
      </div>

      {(!allDues || !token) && (
        <form onSubmit={fetchAllDues} className="max-w-xl mb-12">
          <div className="space-y-4 mb-6">
            {!token && (
              <>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Admission ID</label>
                  <input 
                    required 
                    type="text" 
                    value={formData.admissionId} 
                    onChange={e => setFormData({...formData, admissionId: e.target.value})} 
                    className="w-full border-gray-300 border p-3 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono" 
                    placeholder="e.g. ADM-2026-001" 
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">Registered Mobile Number</label>
                  <input 
                    required 
                    type="text" 
                    value={formData.contactNumber} 
                    onChange={e => setFormData({...formData, contactNumber: e.target.value})} 
                    className="w-full border-gray-300 border p-3 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono" 
                    placeholder="10-digit mobile number" 
                  />
                </div>
              </>
            )}
          </div>
          
          {error && (
            <div className="flex items-start bg-red-50 border border-red-100 text-red-700 p-4 rounded-xl mb-6">
              <FaExclamationCircle className="text-xl mr-3 flex-shrink-0" />
              <p className="text-sm font-bold">{error}</p>
            </div>
          )}

          {!token && (
            <button type="submit" disabled={loading} className="px-8 py-3 bg-blue-600 text-white rounded-xl font-bold flex items-center gap-2 hover:bg-blue-700 disabled:opacity-50">
              {loading ? <FaSpinner className="animate-spin" /> : <FaFileInvoiceDollar />} Check Dues
            </button>
          )}
        </form>
      )}

      {loading && token && !allDues && (
        <div className="flex items-center justify-center py-20 text-blue-600">
          <FaSpinner className="animate-spin text-4xl" />
        </div>
      )}

      {allDues && (
        <div className="animate-fadeIn mt-8">
          <div className="text-center mb-10">
            <h2 className="text-headline-lg font-bold font-headline text-neutral mb-2">Fee Schedules</h2>
            <p className="text-title-md text-on-surface-variant max-w-2xl mx-auto">
              {allDues[0].data.student_name}'s fee breakdown for the academic year.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 text-left">
            {allDues.map(({ quarter, data }) => {
              const isPaid = data.isPaid;
              const isPending = data.isPending;
              const hasNoFees = Object.keys(data.breakdown || {}).length === 0;

              return (
                <div 
                  key={quarter} 
                  className={`p-6 rounded-3xl border flex flex-col justify-between transition-all duration-300 relative ${
                    isPaid 
                      ? 'bg-emerald-50/50 border-emerald-200' 
                      : isPending 
                      ? 'bg-amber-50/60 border-amber-200 shadow-sm'
                      : 'bg-white border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  <div className="flex justify-between items-start mb-4">
                    <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                      isPaid 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : isPending 
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-gray-100 text-gray-700'
                    }`}>
                      {quarter === 1 ? 'Semester 1 (Term 1)' : quarter === 2 ? 'Semester 2 (Term 2)' : `Quarter / Term ${quarter}`}
                    </span>

                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-bold bg-emerald-100/80 px-2 py-0.5 rounded-full">
                        <FaCheckCircle size={11} /> Verified
                      </span>
                    ) : isPending ? (
                      <span className="inline-flex items-center gap-1 text-amber-800 text-[11px] font-bold bg-amber-100 px-2 py-0.5 rounded-full">
                        <FaClock size={10} className="animate-pulse" /> Pending
                      </span>
                    ) : null}
                  </div>
                  
                  <div className="mb-4">
                    <h3 className="text-lg font-bold text-gray-800">
                      {quarter === 1 ? 'Half Yearly / April - Sept' : quarter === 2 ? 'Annual / Oct - March' : quarter === 3 ? 'October - December' : 'January - March'}
                    </h3>
                    <p className="text-2xl font-black text-gray-900 mt-2">
                      ₹{data.total.toFixed(2)}
                    </p>
                  </div>
                  
                  <ul className="space-y-2 mb-6 text-xs text-gray-600 flex-1 border-t border-b border-gray-100 py-3">
                    {Object.keys(data.breakdown || {}).map(item => (
                      <li key={item} className="flex justify-between items-center gap-2">
                        <span className="truncate">{item}</span>
                        <span className="font-bold text-gray-800 shrink-0">₹{data.breakdown[item].toFixed(2)}</span>
                      </li>
                    ))}
                    {hasNoFees && (
                      <li className="text-gray-400 italic py-2 text-center">No fees configured.</li>
                    )}
                  </ul>

                  {/* Actions / Status */}
                  <div>
                    {isPaid ? (
                      <div className="space-y-2">
                        <div className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex justify-center items-center gap-1.5 shadow-sm">
                          <FaCheckCircle /> Paid (Bank Verified)
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(data, quarter, false)}
                          className="w-full py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-300 flex justify-center items-center gap-1.5 transition-colors shadow-sm"
                        >
                          <FaDownload /> Download Official Receipt (PDF)
                        </button>
                      </div>
                    ) : isPending ? (
                      <div className="space-y-2">
                        <div className="w-full p-3 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-900 text-center">
                          <div className="font-bold text-xs flex items-center justify-center gap-1">
                            <FaClock className="text-amber-600 animate-spin" /> Pending Bank Verification
                          </div>
                          <div className="text-[11px] font-mono font-bold mt-1 text-amber-950 truncate" title={data.transaction?.sbi_reference_id}>
                            UTR: {data.transaction?.sbi_reference_id || 'Submitted'}
                          </div>
                          <div className="text-[10px] text-amber-700 mt-1 leading-tight">
                            Verification within 48 hours via official bank statement reconciliation.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(data, quarter, true)}
                          className="w-full py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200 flex justify-center items-center gap-1.5 transition-colors"
                        >
                          <FaDownload /> Download Submission Slip
                        </button>
                      </div>
                    ) : data.paymentStatus === 'Rejected' ? (
                      <div className="space-y-2">
                        <div className="text-[11px] bg-rose-50 text-rose-700 p-2 rounded-lg border border-rose-200 text-center font-medium">
                          Previous UTR rejected. Please re-enter correct transaction ID.
                        </div>
                        <button 
                          onClick={() => handleOpenPayModal(data, quarter)}
                          className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition-colors shadow flex justify-center items-center gap-1.5"
                        >
                          <FaQrcode /> Re-submit UTR
                        </button>
                      </div>
                    ) : data.total > 0 ? (
                      <button 
                        onClick={() => handleOpenPayModal(data, quarter)}
                        className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition-colors shadow-md shadow-blue-600/20 flex justify-center items-center gap-2"
                      >
                        <FaQrcode /> Pay via UPI / Bank
                      </button>
                    ) : (
                      <div className="w-full py-2.5 rounded-xl bg-gray-100 text-gray-400 text-center text-xs font-bold">
                        No Dues
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================= UPI / BANK TRANSFER PAYMENT MODAL ======================= */}
      {selectedQuarterData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 md:p-8 shadow-2xl relative border border-gray-100 my-8 animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setSelectedQuarterData(null)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition"
            >
              <FaTimes />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-bold">
                <FaQrcode />
              </div>
              <div>
                <h3 className="text-xl font-black text-gray-800">
                  Pay Quarter {selectedQuarterData.quarter} Fees
                </h3>
                <p className="text-xs text-gray-500">
                  Total Payable Amount: <span className="font-bold text-blue-600 text-sm">₹{selectedQuarterData.data.total.toFixed(2)}</span>
                </p>
              </div>
            </div>

            {/* Step 1: School Payment Info & Dynamic UPI QR */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 mb-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <FaLandmark className="text-blue-600" /> School Payment Details
                </span>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200 flex items-center gap-1">
                  <FaShieldAlt size={10} /> Dynamic Amount Encoded
                </span>
              </div>

              {/* Dynamic QR and Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                {/* QR Code Container */}
                <div className="md:col-span-5 flex flex-col items-center justify-center p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiUri)}`}
                    alt="Dynamic Amount UPI QR"
                    className="w-36 h-36 rounded-lg shadow-sm"
                  />
                  <div className="text-center mt-2 space-y-0.5">
                    <span className="inline-block text-[11px] font-extrabold text-blue-900 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                      ₹{formattedAmount} Locked
                    </span>
                    <p className="text-[10px] text-gray-500">Scan via GPay / PhonePe / Paytm</p>
                  </div>
                </div>

                {/* Details Breakdown */}
                <div className="md:col-span-7 space-y-2.5 text-xs text-gray-700">
                  {/* UPI ID */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase">
                      School UPI ID
                    </label>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-mono font-bold text-xs bg-white px-2.5 py-1.5 rounded-xl border border-gray-200 text-blue-900 truncate flex-1 select-all">
                        {upiId}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="p-1.5 bg-white hover:bg-gray-100 text-gray-700 rounded-xl border border-gray-200 transition shrink-0"
                        title="Copy UPI ID"
                      >
                        {copiedUpi ? <FaCheck className="text-emerald-600 text-xs" /> : <FaCopy className="text-xs" />}
                      </button>
                    </div>
                  </div>

                  {/* Pre-filled Reference Note & Amount */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 uppercase">
                        Amount (₹)
                      </label>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-bold text-xs bg-white px-2.5 py-1 rounded-lg border border-gray-200 text-emerald-800 flex-1">
                          ₹{formattedAmount}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyAmount(formattedAmount)}
                          className="p-1 bg-white hover:bg-gray-100 text-gray-600 rounded-lg border border-gray-200"
                          title="Copy Amount"
                        >
                          {copiedAmount ? <FaCheck className="text-emerald-600 text-[10px]" /> : <FaCopy className="text-[10px]" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 uppercase">
                        Payment Note
                      </label>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-bold text-[10px] bg-white px-2 py-1 rounded-lg border border-gray-200 text-slate-700 truncate flex-1" title={dynamicTxnNote}>
                          {dynamicTxnNote}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyNote(dynamicTxnNote)}
                          className="p-1 bg-white hover:bg-gray-100 text-gray-600 rounded-lg border border-gray-200"
                          title="Copy Note"
                        >
                          {copiedNote ? <FaCheck className="text-emerald-600 text-[10px]" /> : <FaCopy className="text-[10px]" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Bank Account Info */}
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200 text-[11px] space-y-0.5">
                    <p><span className="text-gray-500 font-semibold">Bank:</span> {bankDetails?.bank_name || 'State Bank of India'}</p>
                    <p><span className="text-gray-500 font-semibold">A/C:</span> <span className="font-mono font-bold">{bankDetails?.account_number || '39123456789'}</span></p>
                    <p><span className="text-gray-500 font-semibold">IFSC:</span> <span className="font-mono font-bold uppercase">{bankDetails?.ifsc_code || 'SBIN0001234'}</span></p>
                  </div>
                </div>
              </div>

              {/* Direct UPI App Launch Button (For mobile users) */}
              <a
                href={upiUri}
                className="flex items-center justify-center gap-2 w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 transition-all hover:scale-[1.01]"
              >
                <FaMobileAlt size={13} /> Open in UPI App (Google Pay / PhonePe / Paytm)
              </a>
            </div>

            {/* Step 2: Submission Form */}
            <form onSubmit={handleSubmitTransaction} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1.5">
                  Paste Transaction ID / UPI Reference (UTR) *
                </label>
                <input
                  required
                  type="text"
                  value={transactionIdInput}
                  onChange={(e) => setTransactionIdInput(e.target.value.toUpperCase())}
                  placeholder="e.g. 421512345678 or UPI reference"
                  className="w-full border border-gray-300 p-3 rounded-xl font-mono font-bold text-base focus:ring-2 focus:ring-blue-500 focus:border-blue-600 outline-none uppercase shadow-sm"
                  maxLength={40}
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Look in your payment app's receipt for the 12-digit UTR (UPI Transaction ID) or Bank Reference Number.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border border-gray-300 p-2.5 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 outline-none bg-white shadow-sm"
                  >
                    <option value="UPI - Google Pay">UPI - Google Pay</option>
                    <option value="UPI - PhonePe">UPI - PhonePe</option>
                    <option value="UPI - Paytm">UPI - Paytm</option>
                    <option value="UPI - BHIM">UPI - BHIM</option>
                    <option value="Bank Transfer (NEFT/IMPS)">Bank Transfer (NEFT / IMPS)</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full border border-gray-300 p-2.5 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 outline-none bg-white shadow-sm"
                  />
                </div>
              </div>

              {/* 48-Hour SLA Policy Notice */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <FaInfoCircle className="text-amber-600 text-base shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">48-Hour Bank Statement Verification Policy:</p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    When you submit this transaction ID, it will be saved in the database once. The payment will show as <strong>Pending Verification</strong> in your account and admin portal for up to 48 hours until verified against the bank statement CSV uploaded by the school administration.
                  </p>
                </div>
              </div>

              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2">
                  <FaExclamationCircle className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {modalSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
                  <FaCheckCircle className="shrink-0 text-emerald-600" />
                  <span>{modalSuccess}</span>
                </div>
              )}

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedQuarterData(null)}
                  disabled={submittingTxn}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTxn}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-bold text-xs transition shadow-md shadow-blue-600/20 flex items-center gap-2 disabled:opacity-50"
                >
                  {submittingTxn ? (
                    <>
                      <FaSpinner className="animate-spin" /> Submitting...
                    </>
                  ) : (
                    <>
                      <FaCheck /> Submit Transaction ID
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentDues;
