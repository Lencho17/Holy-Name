import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const formatReadableDate = (val) => {
  if (!val) return '—';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return String(val);
  }
};

const getAttestationStatement = (certificateType, { studentName, fatherName, motherName, admissionId, grade, section, academicYear }) => {
  const parents = fatherName
    ? motherName
      ? `${fatherName} and ${motherName}`
      : fatherName
    : 'their parent/guardian';

  switch (certificateType) {
    case 'Transfer Certificate':
      return `This is to certify that ${studentName}, son/daughter of ${parents}, bearing Admission ID ${admissionId}, was a bonafide student of Class ${grade} (${section}) during the academic session ${academicYear}. All school dues have been cleared and the student is granted this Transfer Certificate in accordance with school records.`;
    case 'Character Certificate':
      return `This is to certify that ${studentName}, son/daughter of ${parents} (Admission ID: ${admissionId}), has been a student of Class ${grade} (${section}) during ${academicYear}. To the best of our knowledge, the student bears a good moral character and maintained satisfactory discipline throughout their tenure.`;
    case 'Bonafide Certificate':
      return `This is to certify that ${studentName}, son/daughter of ${parents}, Admission ID ${admissionId}, is a bonafide student studying in Class ${grade} (${section}) at this institution for the academic session ${academicYear}.`;
    case 'Migration Certificate':
      return `This certifies that ${studentName}, son/daughter of ${parents} (Admission ID: ${admissionId}), studied in Class ${grade} (${section}) during ${academicYear} and the institution has no objection to their migration to another recognized board or institution.`;
    default:
      return `This is to certify that ${studentName}, son/daughter of ${parents}, Admission ID ${admissionId}, has been enrolled in Class ${grade} (${section}) during academic session ${academicYear} as per official school records.`;
  }
};

/**
 * Generates an official A4 PDF Certificate with QR verification embedding.
 */
export const generateCertificatePDF = (certData, qrDataUrl = null) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;

  const school = certData.school || {};
  const student = certData.student || certData.students || {};
  const meta = certData.metadata || {};

  const schoolName = (school.name || meta.schoolName || 'VIDYABARTA PARTNER SCHOOL').toUpperCase();
  const schoolAddress = school.address || meta.schoolAddress || '';
  const udiseCode = school.udise_code || meta.udiseCode || '';
  const studentName = student.student_name || meta.studentName || 'N/A';
  const admissionId = student.admission_id || meta.admissionId || 'N/A';
  const penNumber = student.pen_number || meta.penNumber || '—';
  const fatherName = student.father_name || student.guardian_name || meta.fatherName || '—';
  const motherName = student.mother_name || meta.motherName || '—';
  const dob = student.date_of_birth || meta.dob || null;
  const grade = student.grade || meta.grade || 'N/A';
  const section = student.section || meta.section || 'A';
  const certificateType = certData.certificate_type || 'Certificate';
  const certificateNumber = certData.certificate_number || `CERT-${String(certData.id || '').slice(0, 8).toUpperCase()}`;
  const academicYear = certData.academic_year || meta.academicYear || '2026-27';
  const issueDate = formatReadableDate(certData.issue_date);

  // Double institutional frame border
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(1.2);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(13, 13, pageWidth - 26, pageHeight - 26);

  // Header Banner
  doc.setFillColor(30, 58, 138);
  doc.rect(13, 13, pageWidth - 26, 4, 'F');

  doc.setTextColor(30, 58, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(schoolName, pageWidth / 2, 31, { align: 'center' });

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (schoolAddress) {
    doc.text(schoolAddress, pageWidth / 2, 38, { align: 'center' });
  }
  const subMetaParts = [];
  if (udiseCode) subMetaParts.push(`UDISE Code: ${udiseCode}`);
  if (school.phone) subMetaParts.push(`Tel: ${school.phone}`);
  if (school.email) subMetaParts.push(school.email);
  if (subMetaParts.length > 0) {
    doc.text(subMetaParts.join('  •  '), pageWidth / 2, schoolAddress ? 43.5 : 38, { align: 'center' });
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(20, 49, pageWidth - 20, 49);

  // Certificate Title Pill
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(30, 58, 138);
  doc.roundedRect(45, 55, pageWidth - 90, 11, 2, 2, 'FD');
  doc.setTextColor(30, 58, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(certificateType.toUpperCase(), pageWidth / 2, 62.5, { align: 'center' });

  // Serial No & Date row
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.text(`Ref / Serial No: ${certificateNumber}`, 22, 76);
  doc.text(`Date of Issue: ${issueDate}`, pageWidth - 22, 76, { align: 'right' });

  // Particulars Table
  autoTable(doc, {
    startY: 83,
    margin: { left: 22, right: 22 },
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.2, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 62, fontStyle: 'bold', textColor: [71, 85, 105] },
      1: { cellWidth: 104 },
    },
    body: [
      ['Student Full Name', studentName],
      ['Admission / Roll ID', admissionId],
      ['UDISE+ PEN Number', penNumber],
      ["Father's / Guardian's Name", fatherName],
      ["Mother's Name", motherName],
      ['Date of Birth', formatReadableDate(dob)],
      ['Class & Section', `${grade} — Section ${section}`],
      ['Academic Session', academicYear],
      ['Remarks / Conduct', certData.remarks || 'Good / Satisfactory'],
    ],
  });

  // Statement Body
  const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 12 : 175;
  const statement = getAttestationStatement(certificateType, {
    studentName,
    fatherName,
    motherName,
    admissionId,
    grade,
    section,
    academicYear,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  const splitText = doc.splitTextToSize(statement, pageWidth - 44);
  doc.text(splitText, 22, finalY, { lineHeightFactor: 1.5 });

  // Footer QR Verification & Signatures
  const footerY = 232;
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', 22, footerY - 2, 28, 28);
    } catch {
      doc.rect(22, footerY - 2, 28, 28);
    }
  } else {
    doc.setDrawColor(203, 213, 225);
    doc.rect(22, footerY - 2, 28, 28);
  }

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85);
  doc.text('SCAN QR TO VERIFY', 36, footerY + 30.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  if (certData.verificationUrl) {
    const shortUrl = certData.verificationUrl.length > 52
      ? `${certData.verificationUrl.slice(0, 52)}...`
      : certData.verificationUrl;
    doc.text(shortUrl, 55, footerY + 10);
  }
  doc.text(`Digitally logged ID: ${certificateNumber}`, 55, footerY + 16);

  // Signature Blocks
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  doc.line(110, footerY + 20, 145, footerY + 20);
  doc.line(154, footerY + 20, 189, footerY + 20);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Prepared / Verified By', 127.5, footerY + 25, { align: 'center' });
  doc.setTextColor(30, 58, 138);
  doc.text('Principal / Headmaster', 171.5, footerY + 25, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('(With Official School Seal)', 171.5, footerY + 29, { align: 'center' });

  return doc;
};
