import React, { useState, useEffect, useContext } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { SiteDataContext } from '../context/SiteDataContext';
import { 
  FaCheckCircle, 
  FaSpinner, 
  FaShoppingCart, 
  FaDownload, 
  FaUser, 
  FaBoxOpen, 
  FaCreditCard, 
  FaArrowRight, 
  FaArrowLeft, 
  FaCheck, 
  FaTimes,
  FaLandmark,
  FaClock,
  FaCopy,
  FaQrcode,
  FaShieldAlt,
  FaMobileAlt,
  FaInfoCircle,
  FaExclamationCircle
} from 'react-icons/fa';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { generateFeeReceiptPdf } from '../utils/feeReceiptPdfGenerator';

function AdmissionCheckout() {
  const { refNum } = useParams();
  const navigate = useNavigate();
  const { API_URL, schoolProfile, admissionPage, admissionFee } = useContext(SiteDataContext);
  const apiBase = API_URL || import.meta.env.VITE_API_URL || '/api';

  const [admissionData, setAdmissionData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [kit, setKit] = useState(null);

  // 3-step flow: 'verify', 'kit', 'payment'
  const [step, setStep] = useState('verify');
  const [selectedOptional, setSelectedOptional] = useState({});
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [transactionId, setTransactionId] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Bank & UPI details state
  const [bankDetails, setBankDetails] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [copiedNote, setCopiedNote] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI - Google Pay');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [submissionError, setSubmissionError] = useState(null);
  const [isPendingVerification, setIsPendingVerification] = useState(false);
  const [slaInfo, setSlaInfo] = useState(null);

  // Fetch school bank & UPI details
  useEffect(() => {
    axios.get(`${apiBase}/fees/public-bank-details`)
      .then(res => setBankDetails(res.data))
      .catch(err => {
        console.warn('Using fallback school bank details for admission:', err);
        setBankDetails({
          school_name: schoolProfile?.name || 'Holy Name Higher Secondary School',
          upi_id: 'holyname.fees@sbi',
          account_holder_name: 'Holy Name Higher Secondary School',
          account_number: '39123456789',
          ifsc_code: 'SBIN0001234',
          bank_name: 'State Bank of India'
        });
      });
  }, [apiBase, schoolProfile]);

  useEffect(() => {
    if (refNum) {
      const schoolIdQuery = schoolProfile?.id ? `&school_id=${schoolProfile.id}` : '';
      axios.get(`${apiBase}/admissions/status?q=${refNum}${schoolIdQuery}`)
        .then(res => {
          const data = res.data.data || res.data;
          setAdmissionData(data);

          if (data.is_paid) {
            setPaymentSuccess(true);
            setTransactionId(data.transaction?.sbi_reference_id || data.upi_transaction_id);
          } else if (data.is_pending) {
            setIsPendingVerification(true);
            setTransactionId(data.transaction?.sbi_reference_id || data.upi_transaction_id);
            setSlaInfo(data.sla);
          }
          
          // Match the kit from admissionPage context
          const kits = admissionPage?.admissionKits || [];
          const rawGrade = data.grade_applied || data.gradeApplied || '';
          
          // Helper to normalize grade (e.g. "CLASS IV A" -> "IV", "IV A" -> "IV")
          const normalizeGrade = (g) => {
            if (!g) return '';
            let stripped = g.toUpperCase().replace(/CLASS\s+/g, '').trim();
            return stripped.split(' ')[0]; // Take only the base class, ignore section
          };

          const normalizedGrade = normalizeGrade(rawGrade);

          const matchedKit = kits.find(k => {
            const kNorm = normalizeGrade(k.className);
            return kNorm === normalizedGrade;
          });

          setKit(matchedKit);
          
          // Default: all optional items are INCLUDED (user can exclude)
          if (matchedKit && matchedKit.optionalItems) {
            const initialOptional = {};
            matchedKit.optionalItems.forEach(item => {
              initialOptional[item.name] = true; // included by default
            });
            setSelectedOptional(initialOptional);
          }
          setLoading(false);
        })
        .catch(err => {
          console.error(err);
          setError("Could not load admission details.");
          setLoading(false);
        });
    }
  }, [refNum, apiBase, admissionPage, schoolProfile]);

  const toggleOptional = (name) => {
    setSelectedOptional(prev => ({
      ...prev,
      [name]: !prev[name]
    }));
  };

  const getCompulsoryTotal = () => {
    if (!kit || !kit.compulsoryItems) return 0;
    return kit.compulsoryItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  };

  const getOptionalTotal = () => {
    if (!kit || !kit.optionalItems) return 0;
    return kit.optionalItems.reduce((sum, item) => {
      return selectedOptional[item.name] ? sum + (Number(item.price) || 0) : sum;
    }, 0);
  };

  const ADMISSION_FEE = admissionData?.dynamic_admission_fee !== undefined && admissionData?.dynamic_admission_fee !== null 
    ? Number(admissionData.dynamic_admission_fee) 
    : 0;
  
  const Q1_FEE = admissionData?.dynamic_q1_fee ? Number(admissionData.dynamic_q1_fee) : 0;

  const getTotal = () => ADMISSION_FEE + Q1_FEE + getCompulsoryTotal() + getOptionalTotal();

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

  const handlePayment = () => {
    setUtrInput('');
    setPaymentMethod('UPI - Google Pay');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setSubmissionError(null);
    setShowPaymentModal(true);
  };

  const handleSubmitAdmissionPayment = async (e) => {
    if (e) e.preventDefault();
    if (!utrInput || utrInput.trim().length < 6) {
      setSubmissionError('Please enter a valid Transaction ID / UTR number (at least 6 characters).');
      return;
    }

    setPaymentProcessing(true);
    setSubmissionError(null);
    try {
      const purchasedItems = [
        ...(kit?.compulsoryItems || []).map(i => ({ ...i, type: 'compulsory' })),
        ...(kit?.optionalItems || []).filter(i => selectedOptional[i.name]).map(i => ({ ...i, type: 'optional' }))
      ];

      const cleanUtr = utrInput.trim().toUpperCase();
      const payload = {
        purchasedItems,
        paymentTotal: getTotal(),
        transactionId: cleanUtr,
        paymentMethod,
        paymentDate
      };

      const res = await axios.post(`${apiBase}/admissions/checkout/${refNum}`, payload);
      setTransactionId(res.data.transactionId || cleanUtr);
      setShowPaymentModal(false);
      setIsPendingVerification(true);
      setStep('payment');
    } catch (err) {
      console.error(err);
      setSubmissionError(err.response?.data?.message || 'Payment submission failed. Please try again.');
    } finally {
      setPaymentProcessing(false);
    }
  };

  const generateOfficialReceipt = async (isPending = false) => {
    try {
      const purchasedItems = [
        ...(kit?.compulsoryItems || []).map(i => ({ description: `${i.name} (Compulsory Kit)`, amount: Number(i.price) || 0 })),
        ...(kit?.optionalItems || []).filter(i => selectedOptional[i.name]).map(i => ({ description: `${i.name} (Optional Kit)`, amount: Number(i.price) || 0 }))
      ];

      const feeItems = [];
      if (ADMISSION_FEE > 0) {
        feeItems.push({ description: 'Admission Registration Fee', amount: ADMISSION_FEE });
      }
      if (Q1_FEE > 0) {
        feeItems.push({ description: 'Quarter 1 Tuition Fee', amount: Q1_FEE });
      }
      feeItems.push(...purchasedItems);

      const receiptNumber = `RCP-ADM-${refNum}`;
      const safeDate = new Date().toLocaleDateString('en-GB');

      await generateFeeReceiptPdf({
        schoolProfile: schoolProfile || {
          name: bankDetails?.school_name || 'Holy Name Higher Secondary School',
          officeAddress: 'School Road, Near Circuit House, Assam, India',
          phone: '+91 373 232 0000',
          email: 'accounts@holyname.edu.in'
        },
        receiptNumber,
        receiptDate: safeDate,
        student: {
          name: admissionData?.student_name || admissionData?.studentName,
          admissionId: refNum,
          grade: admissionData?.grade_applied || admissionData?.gradeApplied,
          contactNumber: admissionData?.contact_number || admissionData?.contactNumber,
          fatherName: admissionData?.father_name || admissionData?.guardian_name
        },
        feePeriod: admissionData?.is_readmission ? 'Readmission Session' : 'New Admission & Kit Fees',
        feeItems: feeItems.length > 0 ? feeItems : [{ description: 'New Admission & Enrollment Fee', amount: getTotal() }],
        totalAmount: getTotal(),
        paymentDetails: {
          method: paymentMethod || 'UPI Transfer',
          utrNumber: transactionId || utrInput || 'Submitted',
          paymentDate: safeDate,
          verificationMethod: isPending ? 'Verification in Progress (48-Hour SLA)' : 'Bank Statement Reconciled & Approved',
          status: isPending ? 'PENDING 48H VERIFICATION' : 'PAID & BANK VERIFIED'
        },
        isPending,
        fileName: `Admission_Fee_Receipt_${refNum}.pdf`,
        autoDownload: true
      });
    } catch (e) {
      console.error('Error generating admission receipt:', e);
      alert('Could not generate receipt PDF. Please try again.');
    }
  };

  // Helper function for PDF generation
  const loadImage = (url) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
    });
  };

  const addPdfHeader = async (doc) => {
    const primaryColor = [15, 23, 42];
    if (schoolProfile?.logo) {
      const logoImg = await loadImage(schoolProfile.logo);
      if (logoImg) doc.addImage(logoImg, 'PNG', 15, 8, 25, 25);
    }
    doc.setTextColor(...primaryColor);
    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text(schoolProfile?.name || "Our School", 105, 18, { align: 'center' });
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const safeAddress = (schoolProfile?.officeAddress || "Assam, India").replace(/\n/g, ', ');
    doc.text(safeAddress, 105, 25, { align: 'center' });
    doc.text(`Phone: ${schoolProfile?.phone || ''} | Email: ${schoolProfile?.email || ''}`, 105, 30, { align: 'center' });
    doc.setDrawColor(...primaryColor);
    doc.setLineWidth(0.5);
    doc.line(15, 36, 195, 36);
    return primaryColor;
  };

  // Receipt 1: Proof of Payment
  const generatePaymentProof = async () => {
    const doc = new jsPDF();
    const primaryColor = await addPdfHeader(doc);

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("PAYMENT RECEIPT", 105, 46, { align: 'center' });

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text("Official Proof of Payment", 105, 52, { align: 'center' });

    doc.setTextColor(...primaryColor);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    const dateStr = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

    autoTable(doc, {
      startY: 62,
      body: [
        ['Reference Number', refNum],
        ['Transaction ID', transactionId || 'N/A'],
        ['Student Name', admissionData?.student_name || admissionData?.studentName || 'N/A'],
        ['Class Applied', admissionData?.grade_applied || admissionData?.gradeApplied || 'N/A'],
        ['Email', admissionData?.email || 'N/A'],
        ['Contact', admissionData?.contact_number || admissionData?.contactNumber || 'N/A'],
        ['Payment Date', dateStr],
        ['Total Amount Paid', `Rs. ${getTotal()}`],
        ['Payment Status', 'SUCCESSFUL ✓'],
      ],
      theme: 'plain',
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 55, textColor: [100, 116, 139] },
        1: { fontStyle: 'bold', textColor: [15, 23, 42] }
      },
      styles: { fontSize: 10, cellPadding: 3 },
      margin: { left: 15, right: 15 },
    });

    const finalY = doc.lastAutoTable.finalY || 150;
    
    doc.setDrawColor(200);
    doc.setLineWidth(0.3);
    doc.line(15, finalY + 10, 195, finalY + 10);

    doc.setFontSize(9);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(150);
    doc.text("This is a computer-generated receipt and does not require a physical signature.", 105, finalY + 20, { align: 'center' });
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 105, finalY + 26, { align: 'center' });

    doc.save(`Payment_Receipt_${refNum}.pdf`);
  };

  // Receipt 2: Kit Items Invoice
  const generateKitInvoice = async () => {
    const doc = new jsPDF();
    const primaryColor = await addPdfHeader(doc);

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("ADMISSION KIT INVOICE", 105, 46, { align: 'center' });

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text("Itemized List of Purchased Kit Items", 105, 52, { align: 'center' });

    doc.setTextColor(...primaryColor);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    const dateStr = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
    doc.text(`Reference No: ${refNum}`, 15, 62);
    doc.text(`Date: ${dateStr}`, 140, 62);
    doc.text(`Student: ${admissionData?.student_name || admissionData?.studentName || 'N/A'}`, 15, 70);
    doc.text(`Class: ${admissionData?.grade_applied || admissionData?.gradeApplied || 'N/A'}`, 140, 70);

    const tableData = [];
    let slNo = 1;
    const itemImages = {};
    
    // Preload images
    const loadItemImage = async (item, rowIndex) => {
      if (item.image) {
        const img = await loadImage(item.image);
        if (img) itemImages[rowIndex] = img;
      }
    };

    const preloadPromises = [];

    if (kit?.compulsoryItems) {
      kit.compulsoryItems.forEach(item => {
        tableData.push([slNo++, '', item.name, "Compulsory", `Rs. ${Number(item.price) || 0}`]);
        preloadPromises.push(loadItemImage(item, tableData.length - 1));
      });
    }
    if (kit?.optionalItems) {
      kit.optionalItems.filter(i => selectedOptional[i.name]).forEach(item => {
        tableData.push([slNo++, '', item.name, "Optional", `Rs. ${Number(item.price) || 0}`]);
        preloadPromises.push(loadItemImage(item, tableData.length - 1));
      });
    }
    
    await Promise.all(preloadPromises);

    const footArr = [
      ['', '', '', admissionData?.is_readmission ? 'Readmission Fee' : 'New Admission Fee', `Rs. ${ADMISSION_FEE}`]
    ];
    if (Q1_FEE > 0) footArr.push(['', '', '', 'Quarter 1 Tuition Fee', `Rs. ${Q1_FEE}`]);
    footArr.push(['', '', '', 'Compulsory Total', `Rs. ${getCompulsoryTotal()}`]);
    footArr.push(['', '', '', 'Optional Total', `Rs. ${getOptionalTotal()}`]);
    footArr.push(['', '', '', 'GRAND TOTAL', `Rs. ${getTotal()}`]);

    autoTable(doc, {
      startY: 80,
      head: [['Sl.', 'Image', 'Item Name', 'Category', 'Amount (Rs.)']],
      body: tableData,
      foot: footArr,
      theme: 'grid',
      headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontSize: 10, fontStyle: 'bold' },
      styles: { fontSize: 10, cellPadding: 4, minCellHeight: 14 },
      columnStyles: {
        0: { cellWidth: 15, halign: 'center', valign: 'middle' },
        1: { cellWidth: 20, halign: 'center', valign: 'middle' },
        2: { cellWidth: 'auto', valign: 'middle' },
        3: { cellWidth: 35, valign: 'middle' },
        4: { cellWidth: 35, halign: 'right', fontStyle: 'bold', valign: 'middle' }
      },
      footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' },
      didDrawCell: function (data) {
        if (data.section === 'body' && data.column.index === 1) {
          const img = itemImages[data.row.index];
          if (img) {
            const dim = 10;
            const x = data.cell.x + (data.cell.width - dim) / 2;
            const y = data.cell.y + (data.cell.height - dim) / 2;
            doc.addImage(img, 'PNG', x, y, dim, dim);
          }
        }
      },
      margin: { left: 15, right: 15 },
    });

    const finalY = doc.lastAutoTable.finalY || 150;
    
    doc.setDrawColor(200);
    doc.setLineWidth(0.3);
    doc.line(15, finalY + 10, 195, finalY + 10);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(80);
    doc.text("Please present this invoice at the school office to collect your items.", 105, finalY + 20, { align: 'center' });
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(150);
    doc.text(`Transaction ID: ${transactionId || 'N/A'}`, 105, finalY + 28, { align: 'center' });
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 105, finalY + 34, { align: 'center' });

    doc.save(`Kit_Invoice_${refNum}.pdf`);
  };

  // Generate Dynamic Amount-Encoded UPI URI
  const upiId = bankDetails?.upi_id || 'holyname.fees@sbi';
  const schoolName = bankDetails?.school_name || schoolProfile?.name || 'Holy Name HS School';
  const formattedAmount = getTotal().toFixed(2);
  const cleanRef = (refNum || 'ADM').replace(/[^a-zA-Z0-9-]/g, '');
  const dynamicTxnNote = `ADM-${cleanRef}`.substring(0, 30);
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(schoolName)}&am=${formattedAmount}&cu=INR&tn=${encodeURIComponent(dynamicTxnNote)}`;

  // Step indicator
  const steps = [
    { key: 'verify', label: 'Verify Details', icon: FaUser },
    { key: 'kit', label: 'Select Kit', icon: FaBoxOpen },
    { key: 'payment', label: 'Payment', icon: FaCreditCard }
  ];

  const currentStepIndex = steps.findIndex(s => s.key === step);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <FaSpinner className="animate-spin text-4xl text-primary opacity-50" />
          <p className="text-gray-500 font-medium">Loading admission details...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-red-50 text-red-600 p-6 rounded-2xl border border-red-100 shadow-sm text-center">
          <p className="font-bold">{error}</p>
          <button onClick={() => navigate('/admission')} className="mt-4 text-sm underline">Go Back</button>
        </div>
      </div>
    );
  }

  if (!kit) {
    return (
      <div className="min-h-screen bg-slate-50 pt-32 pb-20 px-4">
        <div className="max-w-2xl mx-auto bg-white rounded-3xl shadow-xl p-10 text-center border border-gray-100">
          <FaCheckCircle className="text-6xl text-green-500 mx-auto mb-6" />
          <h2 className="text-3xl font-black text-gray-900 mb-4">
            {admissionData?.is_readmission ? "Readmission Started!" : "Application Submitted!"}
          </h2>
          <p className="text-gray-600 mb-8 text-lg">
            {admissionData?.is_readmission 
              ? <>You are proceeding with readmission (Ref: <strong>{refNum}</strong>). <br/><br/></>
              : <>Your admission form was submitted successfully (Ref: <strong>{refNum}</strong>). <br/><br/></>}
            No admission kit is configured for <strong>{admissionData?.grade_applied || admissionData?.gradeApplied}</strong> at this moment.
          </p>
          <button onClick={() => window.location.href = 'https://student.vidyabarta.com'} className="bg-primary text-white px-8 py-3 rounded-full font-bold shadow-lg hover:bg-primary/90 transition-all">
            Go to Your Account
          </button>
        </div>
      </div>
    );
  }

  // Payment pending 48-hour bank statement verification screen
  if (isPendingVerification && !paymentSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-white to-blue-50 pt-20 pb-20 px-4">
        <div className="max-w-2xl mx-auto">
          {/* Pending card */}
          <div className="bg-white rounded-3xl shadow-xl p-8 sm:p-10 text-center border border-amber-200 mb-8 relative overflow-hidden">
            <div className="w-20 h-20 bg-amber-100 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-5 shadow-sm">
              <FaClock className="text-4xl animate-pulse" />
            </div>

            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 mb-3">
              <FaClock size={11} className="animate-spin" /> Pending Bank Statement Verification (48h)
            </span>

            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 mb-2">
              Payment Details Submitted!
            </h2>
            <p className="text-gray-500 mb-1">Application Ref: <strong className="text-gray-900">{refNum}</strong></p>
            <p className="text-gray-500 mb-6">
              Submitted UTR: <strong className="text-gray-900 font-mono text-sm bg-gray-100 px-2 py-0.5 rounded border border-gray-200">{transactionId}</strong>
            </p>
            
            <div className="bg-gradient-to-r from-amber-500/10 to-blue-50 p-5 rounded-2xl mb-6 text-left border border-amber-100 space-y-2.5">
              <div className="flex justify-between items-center border-b border-amber-200/60 pb-2">
                <span className="font-bold text-gray-700 text-sm">Payable Amount</span>
                <span className="text-2xl font-black text-gray-900">₹{getTotal()}</span>
              </div>
              <div className="text-xs text-amber-900 space-y-1 pt-1">
                <p className="font-bold flex items-center gap-1.5">
                  <FaInfoCircle className="text-amber-600 shrink-0" /> 48-Hour SLA Verification Window:
                </p>
                <p className="text-amber-800 text-[11px] leading-relaxed">
                  Your Transaction ID / UTR has been saved once in the database. The school finance office reconciles pending payments against bank settlement statements within 48 hours. Once verified, your admission is marked confirmed.
                </p>
              </div>
            </div>

            <p className="text-gray-500 text-xs mb-2">
              You can download your payment submission acknowledgement slip and kit invoice below.
            </p>
          </div>

          {/* Download cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button 
              onClick={() => generateOfficialReceipt(true)}
              className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm hover:shadow-md hover:border-amber-400 transition-all text-left group"
            >
              <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <FaDownload className="text-xl" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Submission Slip (PDF)</h3>
              <p className="text-xs text-gray-500">Official fee payment acknowledgement with UTR</p>
            </button>

            <button 
              onClick={generateKitInvoice}
              className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm hover:shadow-md hover:border-primary/30 transition-all text-left group"
            >
              <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <FaDownload className="text-xl" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Kit Selection Invoice</h3>
              <p className="text-xs text-gray-500">Itemized list of kit items for school office</p>
            </button>
          </div>

          <div className="text-center mt-8">
            <button onClick={() => navigate('/admission')} className="text-gray-500 hover:text-gray-700 font-medium text-sm underline">
              Return to Admission Portal
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Payment success screen with official fee receipt & kit invoice
  if (paymentSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 via-white to-blue-50 pt-20 pb-20 px-4">
        <div className="max-w-2xl mx-auto">
          {/* Success card */}
          <div className="bg-white rounded-3xl shadow-xl p-10 text-center border border-gray-100 mb-8">
            <div className="w-24 h-24 bg-green-100 text-green-500 rounded-full flex items-center justify-center mx-auto mb-6 animate-bounce">
              <FaCheckCircle className="text-5xl" />
            </div>
            <h2 className="text-3xl font-black text-gray-900 mb-2">Payment Verified & Confirmed!</h2>
            <p className="text-gray-500 mb-2">Reference: <strong className="text-gray-900">{refNum}</strong></p>
            <p className="text-gray-500 mb-6">Transaction ID: <strong className="text-gray-900 font-mono text-sm">{transactionId}</strong></p>
            
            <div className="bg-gradient-to-r from-primary/5 to-blue-50 p-6 rounded-2xl mb-8">
              <div className="flex justify-between items-center">
                <span className="font-bold text-gray-700">Total Amount Paid</span>
                <span className="text-3xl font-black text-primary">₹{getTotal()}</span>
              </div>
            </div>

            <p className="text-gray-500 text-sm mb-8">Your enrollment and bank verification are complete. Please download your official receipts below.</p>
          </div>

          {/* Receipt download cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button 
              onClick={() => generateOfficialReceipt(false)}
              className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm hover:shadow-md hover:border-emerald-400 transition-all text-left group"
            >
              <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <FaDownload className="text-xl" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Official Fee Receipt</h3>
              <p className="text-sm text-gray-500">Bank-verified receipt with school stamp & seal</p>
            </button>

            <button 
              onClick={generateKitInvoice}
              className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm hover:shadow-md hover:border-primary/30 transition-all text-left group"
            >
              <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <FaDownload className="text-xl" />
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Kit Invoice</h3>
              <p className="text-sm text-gray-500">Itemized list of kit items with amounts</p>
            </button>
          </div>

          <div className="text-center mt-8">
            <button onClick={() => window.location.href = 'https://student.vidyabarta.com'} className="text-gray-500 hover:text-gray-700 font-medium text-sm underline">
              Go to Your Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pt-20 pb-20">
      <div className="max-w-4xl mx-auto px-4">
        
        {/* Step Indicator */}
        <div className="flex items-center justify-center mb-12">
          {steps.map((s, idx) => {
            const StepIcon = s.icon;
            const isActive = s.key === step;
            const isCompleted = idx < currentStepIndex;
            return (
              <React.Fragment key={s.key}>
                <div className="flex flex-col items-center gap-2">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold transition-all duration-300 ${
                    isCompleted ? 'bg-green-500 text-white shadow-lg shadow-green-200' :
                    isActive ? 'bg-primary text-white shadow-lg shadow-primary/30 scale-110' :
                    'bg-gray-200 text-gray-500'
                  }`}>
                    {isCompleted ? <FaCheck /> : <StepIcon />}
                  </div>
                  <span className={`text-xs font-bold ${isActive ? 'text-primary' : isCompleted ? 'text-green-600' : 'text-gray-400'}`}>
                    {s.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div className={`w-16 sm:w-24 h-1 mx-2 rounded-full transition-all ${idx < currentStepIndex ? 'bg-green-500' : 'bg-gray-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* STEP 1: Verify Details */}
        {step === 'verify' && (
          <div className="animate-fade-in">
            <div className="text-center mb-8">
              <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-2">Verify Your Details</h1>
              <p className="text-gray-500">Please confirm the information below is correct before proceeding.</p>
            </div>

            <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100 mb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  { label: 'Student Name', value: admissionData?.student_name || admissionData?.studentName },
                  { label: 'Class Applied', value: admissionData?.grade_applied || admissionData?.gradeApplied },
                  { label: 'Date of Birth', value: admissionData?.date_of_birth || admissionData?.dateOfBirth },
                  { label: 'Gender', value: admissionData?.gender },
                  { label: "Father's Name", value: admissionData?.father_name || admissionData?.fatherName },
                  { label: "Mother's Name", value: admissionData?.mother_name || admissionData?.motherName },
                  { label: 'Contact Number', value: admissionData?.contact_number || admissionData?.contactNumber },
                  { label: 'Email', value: admissionData?.email },
                  { label: 'Address', value: admissionData?.address },
                  { label: 'Reference No.', value: refNum },
                ].map((field, idx) => (
                  <div key={idx} className="flex flex-col">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">{field.label}</span>
                    <span className="text-gray-900 font-semibold">{field.value || 'N/A'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button 
                onClick={() => setStep('kit')} 
                className="bg-primary text-white px-8 py-4 rounded-xl font-bold shadow-lg hover:bg-primary/90 transition-all flex items-center gap-2"
              >
                Confirm & Continue <FaArrowRight />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Kit Selection */}
        {step === 'kit' && (
          <div className="animate-fade-in">
            <div className="text-center mb-8">
              <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-2">Admission Kit</h1>
              <p className="text-gray-500">Review items for <strong>{admissionData?.grade_applied || admissionData?.gradeApplied}</strong>. Optional items are included by default but can be removed.</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                {/* Compulsory Items */}
                <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100 relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-2 h-full bg-red-500"></div>
                  <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-3">
                    Compulsory Items
                    <span className="text-xs font-bold bg-red-100 text-red-600 px-3 py-1 rounded-full uppercase tracking-wider">Required</span>
                  </h2>
                  
                  <div className="space-y-3">
                    {kit.compulsoryItems && kit.compulsoryItems.length > 0 ? kit.compulsoryItems.map((item, idx) => (
                      <div key={idx} className="flex justify-between items-center p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        <div className="flex items-center gap-4">
                          <div className="w-6 h-6 rounded bg-green-500 text-white flex items-center justify-center">
                            <FaCheck className="text-xs" />
                          </div>
                          <span className="font-bold text-gray-800">{item.name}</span>
                        </div>
                        <span className="font-black text-gray-900">₹{Number(item.price) || 0}</span>
                      </div>
                    )) : (
                      <p className="text-gray-500 italic">No compulsory items configured.</p>
                    )}
                  </div>
                </div>

                {/* Optional Items */}
                <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100 relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-2 h-full bg-blue-500"></div>
                  <h2 className="text-xl font-bold text-gray-900 mb-2 flex items-center gap-3">
                    Optional Items
                    <span className="text-xs font-bold bg-blue-100 text-blue-600 px-3 py-1 rounded-full uppercase tracking-wider">Adjustable</span>
                  </h2>
                  <p className="text-sm text-gray-500 mb-6">All optional items are included by default. Uncheck any you do not want.</p>
                  
                  <div className="space-y-3">
                    {kit.optionalItems && kit.optionalItems.length > 0 ? kit.optionalItems.map((item, idx) => (
                      <label key={idx} className={`flex justify-between items-center p-4 rounded-2xl border cursor-pointer transition-all ${selectedOptional[item.name] ? 'bg-blue-50 border-blue-200 shadow-sm' : 'bg-white border-gray-200 hover:border-gray-300 opacity-60'}`}>
                        <input 
                          type="checkbox" 
                          className="hidden" 
                          checked={!!selectedOptional[item.name]} 
                          onChange={() => toggleOptional(item.name)} 
                        />
                        <div className="flex items-center gap-4">
                          <div className={`flex-shrink-0 w-6 h-6 rounded flex items-center justify-center border-2 transition-all ${selectedOptional[item.name] ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300'}`}>
                            {selectedOptional[item.name] && <FaCheck className="text-xs" />}
                          </div>
                          {item.image && <img src={item.image} alt={item.name} className="w-12 h-12 object-cover rounded-lg shadow-sm border border-gray-100" />}
                          <span className={`font-bold ${selectedOptional[item.name] ? 'text-blue-900' : 'text-gray-500 line-through'}`}>{item.name}</span>
                        </div>
                        <span className="font-black text-gray-900">₹{Number(item.price) || 0}</span>
                      </label>
                    )) : (
                      <p className="text-gray-500 italic">No optional items configured.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Order Summary */}
              <div className="lg:col-span-1">
                <div className="bg-primary text-white rounded-3xl p-8 shadow-xl sticky top-32">
                  <h3 className="text-xl font-black mb-6">Order Summary</h3>
                  
                  <div className="space-y-4 mb-8">
                    <div className="flex justify-between items-center text-white/80 pb-3 border-b border-white/20">
                      <span>{admissionData?.is_readmission ? "Readmission Fee" : "New Admission Fee"}</span>
                      <span className="font-bold text-white">₹{ADMISSION_FEE}</span>
                    </div>
                    {Q1_FEE > 0 && (
                      <div className="flex justify-between items-center text-white/80">
                        <span>Quarter 1 Tuition Fee</span>
                        <span className="font-bold text-white">₹{Q1_FEE}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-white/80">
                      <span>Compulsory Kit Total</span>
                      <span className="font-bold text-white">₹{getCompulsoryTotal()}</span>
                    </div>
                    <div className="flex justify-between items-center text-white/80 pb-4 border-b border-white/20">
                      <span>Optional Total</span>
                      <span className="font-bold text-white">₹{getOptionalTotal()}</span>
                    </div>
                    <div className="flex justify-between items-center text-xl">
                      <span className="font-bold">Total to Pay</span>
                      <span className="font-black">₹{getTotal()}</span>
                    </div>
                  </div>

                  <button 
                    onClick={() => setStep('payment')} 
                    className="w-full bg-white text-primary font-black py-4 rounded-xl flex items-center justify-center gap-2 shadow-lg hover:scale-105 transition-all"
                  >
                    Continue to Payment <FaArrowRight />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-start mt-6">
              <button 
                onClick={() => setStep('verify')} 
                className="text-gray-500 hover:text-gray-700 font-medium flex items-center gap-2"
              >
                <FaArrowLeft /> Back to Verification
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Payment */}
        {step === 'payment' && (
          <div className="animate-fade-in">
            <div className="text-center mb-8">
              <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-2">Complete Payment</h1>
              <p className="text-gray-500">Review your order and proceed to pay.</p>
            </div>

            <div className="max-w-2xl mx-auto">
              {/* Summary Card */}
              <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100 mb-6">
                <h3 className="font-bold text-gray-700 mb-4 text-sm uppercase tracking-wider">Payment Summary</h3>
                
                <div className="space-y-3 mb-6">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-600">{admissionData?.is_readmission ? "Readmission Fee" : "New Admission Fee"} <span className="text-xs text-red-500 font-bold">(Required)</span></span>
                    <span className="font-bold">₹{ADMISSION_FEE}</span>
                  </div>
                  {Q1_FEE > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">Quarter 1 Tuition Fee <span className="text-xs text-red-500 font-bold">(Required)</span></span>
                      <span className="font-bold">₹{Q1_FEE}</span>
                    </div>
                  )}
                  {(kit?.compulsoryItems || []).map((item, idx) => (
                    <div key={`c-${idx}`} className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">{item.name} <span className="text-xs text-red-500 font-bold">(Required)</span></span>
                      <span className="font-bold">₹{Number(item.price) || 0}</span>
                    </div>
                  ))}
                  {(kit?.optionalItems || []).filter(i => selectedOptional[i.name]).map((item, idx) => (
                    <div key={`o-${idx}`} className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">{item.name} <span className="text-xs text-blue-500 font-bold">(Optional)</span></span>
                      <span className="font-bold">₹{Number(item.price) || 0}</span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-gray-100 pt-4">
                  <div className="flex justify-between items-center">
                    <span className="text-lg font-bold text-gray-900">Total Amount</span>
                    <span className="text-3xl font-black text-primary">₹{getTotal()}</span>
                  </div>
                </div>
              </div>

              {/* Student Info */}
              <div className="bg-gray-50 rounded-2xl p-6 mb-6 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div><span className="text-gray-400 font-bold text-xs">STUDENT</span><br/><span className="font-bold text-gray-900">{admissionData?.student_name || admissionData?.studentName}</span></div>
                  <div><span className="text-gray-400 font-bold text-xs">CLASS</span><br/><span className="font-bold text-gray-900">{admissionData?.grade_applied || admissionData?.gradeApplied}</span></div>
                  <div><span className="text-gray-400 font-bold text-xs">REF NO.</span><br/><span className="font-bold text-gray-900">{refNum}</span></div>
                  <div><span className="text-gray-400 font-bold text-xs">EMAIL</span><br/><span className="font-bold text-gray-900">{admissionData?.email}</span></div>
                </div>
              </div>

              {/* Pay Button */}
              <button 
                onClick={handlePayment} 
                disabled={paymentProcessing}
                className={`w-full bg-primary text-white font-black py-5 rounded-2xl flex items-center justify-center gap-3 text-lg shadow-xl transition-all ${paymentProcessing ? 'opacity-80 cursor-not-allowed' : 'hover:scale-[1.02] hover:shadow-2xl'}`}
              >
                {paymentProcessing ? (
                  <><FaSpinner className="animate-spin" /> Processing Payment...</>
                ) : (
                  <><FaCreditCard /> Pay ₹{getTotal()}</>
                )}
              </button>
              <p className="text-gray-400 text-xs text-center mt-3">🔒 Secure payment processing</p>

              <div className="flex justify-start mt-6">
                <button 
                  onClick={() => setStep('kit')} 
                  className="text-gray-500 hover:text-gray-700 font-medium flex items-center gap-2"
                >
                  <FaArrowLeft /> Back to Kit Selection
                </button>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Real UPI & Bank Transfer Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 md:p-8 my-8 relative animate-scale-in border border-gray-100">
            <button
              onClick={() => setShowPaymentModal(false)}
              className="absolute top-5 right-5 text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition"
            >
              <FaTimes />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-lg font-bold">
                <FaQrcode />
              </div>
              <div>
                <h3 className="text-xl font-black text-gray-800">
                  Admission & Kit Payment
                </h3>
                <p className="text-xs text-gray-500">
                  Application Ref: <span className="font-bold text-gray-800">{refNum}</span> | Total: <span className="font-bold text-indigo-600 text-sm">₹{getTotal()}</span>
                </p>
              </div>
            </div>

            {/* School Bank & Dynamic UPI QR Block */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 mb-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <FaLandmark className="text-indigo-600" /> School Payment Details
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
                    <span className="inline-block text-[11px] font-extrabold text-indigo-900 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                      ₹{getTotal().toFixed(2)} Locked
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
                      <span className="font-mono font-bold text-xs bg-white px-2.5 py-1.5 rounded-xl border border-gray-200 text-indigo-900 truncate flex-1 select-all">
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
                          ₹{getTotal().toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyAmount(getTotal().toFixed(2))}
                          className="p-1 bg-white hover:bg-gray-100 text-gray-600 rounded-lg border border-gray-200"
                          title="Copy Amount"
                        >
                          {copiedAmount ? <FaCheck className="text-emerald-600 text-[10px]" /> : <FaCopy className="text-[10px]" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 uppercase">
                        Ref Note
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
                className="flex items-center justify-center gap-2 w-full py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 transition-all hover:scale-[1.01]"
              >
                <FaMobileAlt size={13} /> Open in UPI App (Google Pay / PhonePe / Paytm)
              </a>
            </div>

            {/* Submission Form */}
            <form onSubmit={handleSubmitAdmissionPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1.5">
                  Paste Transaction ID / UPI Reference (UTR) *
                </label>
                <input
                  required
                  type="text"
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                  placeholder="e.g. 421512345678 or UPI reference"
                  className="w-full border border-gray-300 p-3 rounded-xl font-mono font-bold text-base focus:ring-2 focus:ring-indigo-500 focus:border-indigo-600 outline-none uppercase shadow-sm"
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
                    className="w-full border border-gray-300 p-2.5 rounded-xl text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white shadow-sm"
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
                    className="w-full border border-gray-300 p-2.5 rounded-xl text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white shadow-sm"
                  />
                </div>
              </div>

              {/* 48-Hour SLA Policy Notice */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <FaInfoCircle className="text-amber-600 text-base shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">48-Hour Bank Statement Verification Policy:</p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    When you submit this transaction ID, it is registered in the database once. The admission payment will show as <strong>Pending Verification</strong> for up to 48 hours until reconciled against the school bank statement CSV.
                  </p>
                </div>
              </div>

              {submissionError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2">
                  <FaExclamationCircle className="shrink-0" />
                  <span>{submissionError}</span>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paymentProcessing}
                  className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 text-white rounded-xl font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                >
                  {paymentProcessing ? (
                    <>
                      <FaSpinner className="animate-spin" /> Submitting UTR...
                    </>
                  ) : (
                    <>
                      <FaCheck /> Submit Payment & UTR
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        @keyframes scale-in {
          from { transform: scale(0.9); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        .animate-scale-in { animation: scale-in 0.3s ease-out; }
        .animate-fade-in { animation: fadeIn 0.4s ease-out; }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

export default AdmissionCheckout;
