import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Converts a number to Indian currency words format
 * e.g. 2450 -> "Two Thousand Four Hundred and Fifty Rupees Only"
 */
export const numberToWords = (num) => {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ',
    'Eighteen ', 'Nineteen '
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n) => {
    let str = '';
    if (n > 9999999) {
      str += inWords(Math.floor(n / 10000000)) + 'Crore ';
      n %= 10000000;
    }
    if (n > 99999) {
      str += inWords(Math.floor(n / 100000)) + 'Lakh ';
      n %= 100000;
    }
    if (n > 999) {
      str += inWords(Math.floor(n / 1000)) + 'Thousand ';
      n %= 1000;
    }
    if (n > 99) {
      str += inWords(Math.floor(n / 100)) + 'Hundred ';
      n %= 100;
    }
    if (n > 0) {
      if (str !== '') str += 'and ';
      if (n < 20) str += a[n];
      else str += b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : ' ');
    }
    return str;
  };

  const rounded = Math.round(Number(num) || 0);
  if (rounded === 0) return 'Zero Rupees Only';
  return (inWords(rounded).trim() + ' Rupees Only');
};

/**
 * Safely load an image to data URL or Image object
 */
const safeLoadImage = (url) => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
  });
};

/**
 * Generates an official, high-fidelity School Fee Payment Receipt PDF
 * 
 * @param {Object} data Configuration payload
 * @param {Object} data.schoolProfile School branding details
 * @param {string} data.receiptNumber Unique Receipt No
 * @param {string} data.receiptDate Date of receipt issue
 * @param {Object} data.student Student details (name, admissionId, grade, rollNumber, fatherName, contactNumber)
 * @param {string} data.feePeriod Quarter or Fee Category (e.g. "Quarter 1 (April - June 2026)")
 * @param {Array} data.feeItems Array of { description: string, amount: number }
 * @param {number} data.totalAmount Total fee paid
 * @param {Object} data.paymentDetails Details of payment (method, utrNumber, paymentDate, verificationMethod, status)
 * @param {boolean} data.isPending Whether the payment is currently pending 48h bank verification
 * @param {string} data.fileName Desired PDF filename
 * @param {boolean} data.autoDownload Whether to trigger doc.save() immediately (default: true)
 * @returns {jsPDF} The generated jsPDF instance
 */
export const generateFeeReceiptPdf = async ({
  schoolProfile = {},
  receiptNumber,
  receiptDate,
  student = {},
  feePeriod = 'Quarterly Fee',
  feeItems = [],
  totalAmount = 0,
  paymentDetails = {},
  isPending = false,
  fileName,
  autoDownload = true
}) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Colors
  const primaryNavy = [26, 54, 93];       // #1A365D
  const darkSlate = [15, 23, 42];         // #0F172A
  const mutedSlate = [100, 116, 139];     // #64748B
  const borderSlate = [226, 232, 240];    // #E2E8F0
  const emeraldGreen = [16, 185, 129];    // #10B981
  const amberWarning = [217, 119, 6];     // #D97706

  // 1. Outer Border & Frame
  doc.setDrawColor(...borderSlate);
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, margin, contentWidth, pageHeight - margin * 2, 3, 3, 'D');

  // Inner subtle border
  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin + 1.5, margin + 1.5, contentWidth - 3, pageHeight - margin * 2 - 3, 2, 2, 'D');

  // Top Accent Banner
  doc.setFillColor(...primaryNavy);
  doc.roundedRect(margin, margin, contentWidth, 4.5, 3, 3, 'F');
  doc.rect(margin, margin + 2, contentWidth, 2.5, 'F'); // square bottom corners

  // 2. School Header
  let headerY = margin + 11;
  const schoolName = schoolProfile?.name || 'HOLY NAME HIGHER SECONDARY SCHOOL';
  const schoolAddress = (schoolProfile?.officeAddress || 'Near Circuit House, School Road, Assam, India').replace(/\n/g, ', ');
  const schoolContact = `Phone: ${schoolProfile?.phone || '+91 373 232 0000'}  |  Email: ${schoolProfile?.email || 'accounts@holyname.edu.in'}`;
  const affiliationText = schoolProfile?.affiliationNumber ? `Affiliation / Code: ${schoolProfile.affiliationNumber}` : 'Govt. Recognized & Board Affiliated Institution';

  // Try rendering School Logo if available
  if (schoolProfile?.logo) {
    try {
      const logoImg = await safeLoadImage(schoolProfile.logo);
      if (logoImg) {
        doc.addImage(logoImg, 'PNG', margin + 4, headerY - 2, 20, 20);
      }
    } catch (e) {
      // Fallback cleanly if logo cannot be loaded
    }
  }

  doc.setTextColor(...primaryNavy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(schoolName.toUpperCase(), pageWidth / 2, headerY, { align: 'center' });

  headerY += 5;
  doc.setTextColor(...mutedSlate);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(schoolAddress, pageWidth / 2, headerY, { align: 'center' });

  headerY += 4;
  doc.text(schoolContact, pageWidth / 2, headerY, { align: 'center' });

  headerY += 3.8;
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'italic');
  doc.text(affiliationText, pageWidth / 2, headerY, { align: 'center' });

  // Divider Line
  headerY += 3.5;
  doc.setDrawColor(...borderSlate);
  doc.setLineWidth(0.5);
  doc.line(margin + 5, headerY, margin + contentWidth - 5, headerY);

  // 3. Receipt Title & Status Bar
  headerY += 4;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin + 4, headerY, contentWidth - 8, 8, 1.5, 1.5, 'F');
  doc.setDrawColor(...borderSlate);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin + 4, headerY, contentWidth - 8, 8, 1.5, 1.5, 'D');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...darkSlate);
  doc.text('OFFICIAL FEE PAYMENT RECEIPT', margin + 8, headerY + 5.5);

  // Right side: Status Tag
  const statusText = isPending ? 'PAYMENT SUBMITTED (PENDING 48H VERIFICATION)' : 'PAID & BANK VERIFIED';
  const statusColor = isPending ? amberWarning : emeraldGreen;
  doc.setFontSize(7.5);
  doc.setTextColor(...statusColor);
  doc.text(`[ ${statusText} ]`, margin + contentWidth - 8, headerY + 5.5, { align: 'right' });

  // 4. Receipt Metadata Box
  headerY += 12;
  const metaBoxHeight = 11;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...borderSlate);
  doc.roundedRect(margin + 4, headerY, contentWidth - 8, metaBoxHeight, 1.5, 1.5, 'D');

  const metaColWidth = (contentWidth - 8) / 3;
  
  // Col 1: Receipt No
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...mutedSlate);
  doc.text('RECEIPT NO:', margin + 8, headerY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...darkSlate);
  const safeReceiptNum = receiptNumber || `RCP-${Date.now().toString(36).toUpperCase()}`;
  doc.text(safeReceiptNum, margin + 8, headerY + 8.5);

  // Col 2: Date
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...mutedSlate);
  doc.text('DATE OF ISSUE:', margin + 8 + metaColWidth, headerY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...darkSlate);
  const safeReceiptDate = receiptDate || new Date().toLocaleDateString('en-GB');
  doc.text(safeReceiptDate, margin + 8 + metaColWidth, headerY + 8.5);

  // Col 3: Academic Session / Fee Term
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...mutedSlate);
  doc.text('FEE SCHEDULE / TERM:', margin + 8 + metaColWidth * 2, headerY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...primaryNavy);
  doc.text(String(feePeriod || 'Current Session'), margin + 8 + metaColWidth * 2, headerY + 8.5);

  // 5. Student Information Card
  headerY += metaBoxHeight + 4;
  const stuBoxHeight = 25;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...borderSlate);
  doc.roundedRect(margin + 4, headerY, contentWidth - 8, stuBoxHeight, 2, 2, 'FD');

  const stuCol1X = margin + 8;
  const stuCol2X = margin + 8 + (contentWidth - 8) / 2;

  const drawInfoRow = (label, val, x, y) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedSlate);
    doc.text(`${label}:`, x, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...darkSlate);
    doc.text(String(val || 'N/A'), x + 34, y);
  };

  drawInfoRow('Student Name', student.name || student.student_name || 'N/A', stuCol1X, headerY + 6);
  drawInfoRow('Admission / Ref ID', student.admissionId || student.admission_id || student.reference_number || 'N/A', stuCol1X, headerY + 12);
  drawInfoRow('Class & Section', `${student.grade || student.class || 'N/A'} ${student.section ? `(${student.section})` : ''}`.trim(), stuCol1X, headerY + 18);

  drawInfoRow('Guardian / Father', student.fatherName || student.father_name || student.guardian_name || 'N/A', stuCol2X, headerY + 6);
  drawInfoRow('Contact Number', student.contactNumber || student.contact_number || 'N/A', stuCol2X, headerY + 12);
  drawInfoRow('Roll Number', student.rollNumber || student.roll_number || 'N/A', stuCol2X, headerY + 18);

  // 6. Itemized Fee Breakdown Table
  const tableStartY = headerY + stuBoxHeight + 5;

  // Prepare table rows
  const items = (feeItems && feeItems.length > 0) ? feeItems : [
    { description: `${feePeriod} - Composite Tuition & Activity Fee`, amount: totalAmount }
  ];

  const tableBody = items.map((it, idx) => [
    (idx + 1).toString(),
    it.description || it.name || it.label || 'Fee Item',
    `INR ${Number(it.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  ]);

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: margin + 4, right: margin + 4 },
    head: [['#', 'Fee Particulars / Description', 'Amount']],
    body: tableBody,
    foot: [
      ['', 'TOTAL AMOUNT PAID:', `INR ${Number(totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ['', 'NET BALANCE DUE:', 'INR 0.00']
    ],
    theme: 'grid',
    headStyles: {
      fillColor: primaryNavy,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 2.2
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { halign: 'left' },
      2: { cellWidth: 38, halign: 'right', fontStyle: 'bold' }
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: darkSlate,
      cellPadding: 2
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: darkSlate,
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.2
    }
  });

  let currentY = doc.lastAutoTable.finalY + 4;

  // 7. Amount in Words Box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...borderSlate);
  doc.roundedRect(margin + 4, currentY, contentWidth - 8, 9, 1.5, 1.5, 'D');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...mutedSlate);
  doc.text('AMOUNT IN WORDS:', margin + 7, currentY + 4);

  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8);
  doc.setTextColor(...darkSlate);
  const wordsText = numberToWords(totalAmount);
  doc.text(wordsText, margin + 7, currentY + 7.5);

  currentY += 13;

  // 8. Banking & Transaction Details Box
  const pmtBoxHeight = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...borderSlate);
  doc.roundedRect(margin + 4, currentY, contentWidth - 8, pmtBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...primaryNavy);
  doc.text('PAYMENT SETTLEMENT & TRANSACTION DETAILS', margin + 8, currentY + 5);

  const drawPmtField = (lbl, val, x, y) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...mutedSlate);
    doc.text(`${lbl}:`, x, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...darkSlate);
    doc.text(String(val || 'N/A'), x + 34, y);
  };

  const pCol1 = margin + 8;
  const pCol2 = margin + 8 + (contentWidth - 8) / 2;

  drawPmtField('Payment Mode', paymentDetails.method || paymentDetails.payment_method || 'UPI Transfer', pCol1, currentY + 11);
  drawPmtField('UTR / Transaction Ref', paymentDetails.utrNumber || paymentDetails.sbi_reference_id || paymentDetails.transactionId || 'N/A', pCol1, currentY + 17);

  drawPmtField('Payment Date', paymentDetails.paymentDate || safeReceiptDate, pCol2, currentY + 11);
  const verMethod = isPending 
    ? 'Verification In Progress (48-Hour SLA)' 
    : (paymentDetails.verificationMethod || 'Bank Statement Reconciled & Approved');
  drawPmtField('Verification Mode', verMethod, pCol2, currentY + 17);

  currentY += pmtBoxHeight + 8;

  // 9. Signatures and Office Stamp Area
  const sigBoxY = currentY + 12;

  // Left Signatory
  doc.setDrawColor(...borderSlate);
  doc.setLineWidth(0.4);
  doc.line(margin + 12, sigBoxY, margin + 65, sigBoxY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...darkSlate);
  doc.text('CASHIER / ACCOUNTS OFFICER', margin + 38.5, sigBoxY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...mutedSlate);
  doc.text('Holy Name Accounts Division', margin + 38.5, sigBoxY + 7.5, { align: 'center' });

  // Center: Official Stamp placeholder circle
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.circle(pageWidth / 2, sigBoxY - 4, 11, 'D');
  doc.setFontSize(5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(148, 163, 184);
  doc.text('OFFICIAL SEAL', pageWidth / 2, sigBoxY - 5, { align: 'center' });
  doc.text('HOLY NAME ACADEMY', pageWidth / 2, sigBoxY - 2.5, { align: 'center' });

  // Right Signatory
  doc.line(margin + contentWidth - 65, sigBoxY, margin + contentWidth - 12, sigBoxY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...darkSlate);
  doc.text('PRINCIPAL / INSTITUTION HEAD', margin + contentWidth - 38.5, sigBoxY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...mutedSlate);
  doc.text('Authorized Signatory', margin + contentWidth - 38.5, sigBoxY + 7.5, { align: 'center' });

  // 10. Footer Disclaimer & Verification Note
  const footerY = pageHeight - margin - 6;
  doc.setDrawColor(...borderSlate);
  doc.setLineWidth(0.3);
  doc.line(margin + 5, footerY - 3, margin + contentWidth - 5, footerY - 3);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(...mutedSlate);
  const genTime = new Date().toLocaleString('en-IN');
  doc.text(
    `This is a system-generated official fee receipt issued on ${genTime}. Valid for all official, taxation, and educational purposes.`,
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );

  // Save if requested
  const outputFileName = fileName || `Fee_Receipt_${safeReceiptNum}_${student.admissionId || 'Student'}.pdf`;
  if (autoDownload) {
    doc.save(outputFileName);
  }

  return doc;
};

