import { jsPDF } from 'jspdf';

const CARD_WIDTH_MM = 53.98;
const CARD_HEIGHT_MM = 85.6;

function getPersonCardMeta(person, schoolProfile) {
  const schoolName = schoolProfile?.school_name || schoolProfile?.name || 'OUR SCHOOL';
  const personName = person.student_name || person.name || 'N/A';
  const idStr =
    person.admission_id ||
    person.admissionId ||
    person.roll_number ||
    person.rollNumber ||
    person.employee_id ||
    'N/A';
  const rawClass = person.class_name || person.grade || person.classLevel || person.class_level;
  const classStr = rawClass
    ? `${rawClass}${person.section ? ` (${person.section})` : ''}`
    : person.department || person.job_profile || 'N/A';
  const isStudent = Boolean(rawClass || person.admission_id || person.admissionId);
  const roleStr = person.role || (isStudent ? 'Student' : 'Staff');
  const contactStr = person.contact_number || person.contactNumber || person.phone || 'N/A';

  return { schoolName, personName, idStr, classStr, roleStr, contactStr, isStudent };
}

function drawIDCardPage(doc, person, schoolProfile) {
  const { schoolName, personName, idStr, classStr, roleStr, contactStr, isStudent } =
    getPersonCardMeta(person, schoolProfile);

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM, 'F');

  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, CARD_WIDTH_MM, 15, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName, CARD_WIDTH_MM / 2, 6, { align: 'center', maxWidth: CARD_WIDTH_MM - 6 });
  doc.setFontSize(5);
  doc.setFont('helvetica', 'normal');
  doc.text(isStudent ? 'STUDENT ID CARD' : 'STAFF ID CARD', CARD_WIDTH_MM / 2, 11, { align: 'center' });

  doc.setDrawColor(200, 200, 200);
  doc.rect(CARD_WIDTH_MM / 2 - 10, 18, 20, 25);
  doc.setTextColor(150, 150, 150);
  doc.text('PHOTO', CARD_WIDTH_MM / 2, 32, { align: 'center' });

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(personName, CARD_WIDTH_MM / 2, 48, { align: 'center', maxWidth: CARD_WIDTH_MM - 8 });

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');

  const details = [
    `ID/Roll No: ${idStr}`,
    `${isStudent ? 'Class' : 'Role'}: ${isStudent ? classStr : `${roleStr} - ${classStr}`}`,
    `Contact: ${contactStr}`,
  ];

  let yPos = 55;
  details.forEach((detail) => {
    doc.text(detail, 5, yPos, { maxWidth: CARD_WIDTH_MM - 10 });
    yPos += 5.5;
  });

  doc.setFillColor(30, 58, 138);
  doc.rect(0, CARD_HEIGHT_MM - 8, CARD_WIDTH_MM, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(4);
  doc.text('This card is the property of the school.', CARD_WIDTH_MM / 2, CARD_HEIGHT_MM - 3, { align: 'center' });
}

export const generatePDFData = (person, schoolProfile) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [CARD_HEIGHT_MM, CARD_WIDTH_MM] });
  drawIDCardPage(doc, person, schoolProfile);
  return doc.output('arraybuffer');
};

export const generateCombinedIDCardsPDF = (people, schoolProfile) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [CARD_HEIGHT_MM, CARD_WIDTH_MM] });
  people.forEach((person, index) => {
    if (index > 0) {
      doc.addPage([CARD_WIDTH_MM, CARD_HEIGHT_MM], 'portrait');
    }
    drawIDCardPage(doc, person, schoolProfile);
  });
  return doc;
};

export const generateImageCard = async (person, schoolProfile, format = 'image/jpeg') => {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 635;
    const ctx = canvas.getContext('2d');
    const { schoolName, personName, idStr, classStr, roleStr, contactStr, isStudent } =
      getPersonCardMeta(person, schoolProfile);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, canvas.width, 110);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(schoolName, canvas.width / 2, 45, canvas.width - 32);
    ctx.font = '15px Arial';
    ctx.fillText(isStudent ? 'STUDENT ID CARD' : 'STAFF ID CARD', canvas.width / 2, 80);

    ctx.strokeStyle = '#CCCCCC';
    ctx.lineWidth = 2;
    ctx.strokeRect(canvas.width / 2 - 75, 135, 150, 185);
    ctx.fillStyle = '#999999';
    ctx.font = '20px Arial';
    ctx.fillText('PHOTO', canvas.width / 2, 235);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(personName, canvas.width / 2, 360, canvas.width - 32);

    ctx.textAlign = 'left';
    ctx.font = '18px Arial';
    ctx.fillText(`ID/Roll No: ${idStr}`, 36, 420, canvas.width - 72);
    ctx.fillText(`${isStudent ? 'Class' : 'Role'}: ${isStudent ? classStr : `${roleStr} - ${classStr}`}`, 36, 460, canvas.width - 72);
    ctx.fillText(`Contact: ${contactStr}`, 36, 500, canvas.width - 72);

    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, canvas.height - 60, canvas.width, 60);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = '12px Arial';
    ctx.fillText('This card is the property of the school.', canvas.width / 2, canvas.height - 25);

    const dataUrl = canvas.toDataURL(format, 0.9);
    resolve(dataUrl.split(',')[1]);
  });
};
