import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Generates an official A4 SaaS GST Tax Invoice PDF for partner schools.
 */
export const generateSaasInvoicePDF = (invoice) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const school = invoice.schools || {};

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('VIDYABARTA SAAS', 15, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Multi-Tenant School ERP & Portal Platform', 15, 23);

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('TAX INVOICE', 195, 17, { align: 'right' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`#${invoice.invoice_number}`, 195, 23, { align: 'right' });

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('BILLED TO:', 15, 45);
  doc.setFontSize(11);
  doc.text(school.name || 'Partner School', 15, 51);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (school.address) doc.text(school.address, 15, 56.5);
  if (school.email) doc.text(`Email: ${school.email}`, 15, 62);
  if (school.gst_number) doc.text(`GSTIN: ${school.gst_number}`, 15, 67.5);

  doc.setFont('helvetica', 'bold');
  doc.text(`Billing Cycle: ${invoice.billing_month}`, 195, 51, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Issued: ${invoice.issued_at || '—'}`, 195, 56.5, { align: 'right' });
  doc.text(`Due Date: ${invoice.due_date || 'Upon Receipt'}`, 195, 62, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Status: ${String(invoice.status || 'Pending').toUpperCase()}`, 195, 67.5, { align: 'right' });

  autoTable(doc, {
    startY: 78,
    margin: { left: 15, right: 15 },
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5 },
    head: [['Description', 'Plan', 'Billing Month', 'Amount (INR)']],
    body: [
      [
        'VidyaBarta Cloud ERP Subscription & Portal Hosting',
        invoice.plan_name || school.package || 'Standard',
        invoice.billing_month,
        `Rs. ${Number(invoice.subtotal || 0).toFixed(2)}`,
      ],
    ],
  });

  const endY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 10 : 120;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Subtotal:`, 145, endY);
  doc.text(`Rs. ${Number(invoice.subtotal || 0).toFixed(2)}`, 195, endY, { align: 'right' });

  doc.text(`GST (${Number(invoice.gst_rate ?? 18)}%):`, 145, endY + 7);
  doc.text(`Rs. ${Number(invoice.gst_amount || 0).toFixed(2)}`, 195, endY + 7, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.line(140, endY + 11, 195, endY + 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Total Due:`, 145, endY + 18);
  doc.text(`Rs. ${Number(invoice.total_amount || 0).toFixed(2)}`, 195, endY + 18, { align: 'right' });

  if (invoice.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Note: ${invoice.notes}`, 15, endY + 32);
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('This is a computer-generated SaaS tax invoice issued via VidyaBarta.', 105, 280, { align: 'center' });

  return doc;
};
