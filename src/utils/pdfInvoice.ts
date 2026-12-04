import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Business, Invoice, OrderItem } from '../types/database';
import { formatDateIST, formatIndianPhone } from './formatters';

function formatPdfINR(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return `Rs. ${formatted}`;
}

export function buildInvoicePdfDoc(
  invoice: Invoice,
  items: OrderItem[],
  business: Business,
  orderNumber?: string
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band - Charcoal & Gold accent
  doc.setFillColor(18, 20, 26);
  doc.rect(0, 0, pageWidth, 42, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 42, pageWidth, 1.2, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text((business.name || 'VETRIO GLOBAL').toUpperCase(), 14, 17);

  doc.setTextColor(220, 224, 232);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const bizLines: string[] = [];
  if (business.address) bizLines.push(business.address);
  const contactParts: string[] = [];
  if (business.phone) contactParts.push(`Phone: ${formatIndianPhone(business.phone)}`);
  if (business.email) contactParts.push(`Email: ${business.email}`);
  if (contactParts.length > 0) bizLines.push(contactParts.join('  |  '));
  const gstin = (invoice.gstin_snapshot || business.gstin || '').trim();
  if (gstin) bizLines.push(`GSTIN: ${gstin}`);
  if (bizLines.length > 0) {
    doc.text(bizLines, 14, 24);
  }

  // Right side: INVOICE title & metadata
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(gstin ? 'TAX INVOICE' : 'INVOICE', pageWidth - 14, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(212, 175, 55);
  doc.text(`Invoice #: ${invoice.invoice_number}`, pageWidth - 14, 23, { align: 'right' });

  doc.setTextColor(220, 224, 232);
  doc.setFontSize(8.5);
  doc.text(`Date: ${formatDateIST(invoice.invoice_date)}`, pageWidth - 14, 29, { align: 'right' });
  if (orderNumber) {
    doc.text(`Order Ref: ${orderNumber}`, pageWidth - 14, 34, { align: 'right' });
  }
  doc.text(`Payment: ${invoice.payment_status}`, pageWidth - 14, 39, { align: 'right' });

  // Customer Billing & Shipping Blocks
  doc.setTextColor(30, 34, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('BILL TO / SHIP TO', 14, 54);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoice.customer_name, 14, 60);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70, 76, 88);
  const addressLines = doc.splitTextToSize(
    [
      `Phone: ${formatIndianPhone(invoice.customer_phone)}`,
      invoice.shipping_address || invoice.billing_address,
      invoice.pin_code ? `PIN Code: ${invoice.pin_code}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    110
  );
  doc.text(addressLines, 14, 66);

  const tableStartY = Math.max(88, 66 + addressLines.length * 4.5 + 8);

  // Line Items Table
  const tableRows = items.map((item, idx) => [
    String(idx + 1),
    item.customisation_notes
      ? `${item.product_name}\nNote: ${item.customisation_notes}`
      : item.product_name,
    item.sku || '—',
    String(item.quantity),
    formatPdfINR(item.unit_price),
    formatPdfINR(item.line_total),
  ]);

  autoTable(doc, {
    startY: tableStartY,
    head: [['#', 'Item Description', 'SKU', 'Qty', 'Unit Price', 'Total']],
    body: tableRows,
    theme: 'grid',
    headStyles: {
      fillColor: [24, 27, 34],
      textColor: [212, 175, 55],
      fontStyle: 'bold',
      fontSize: 9,
    },
    styles: {
      fontSize: 8.8,
      textColor: [30, 34, 42],
      cellPadding: 3.5,
      lineColor: [226, 232, 240],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 74 },
      2: { cellWidth: 28 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'right', cellWidth: 28 },
      5: { halign: 'right', cellWidth: 28 },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? tableStartY + 20;

  // Totals summary box
  const summaryX = pageWidth - 82;
  let cursorY = finalY + 10;

  const drawRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9);
    doc.setTextColor(bold ? 18 : 70, bold ? 20 : 76, bold ? 26 : 88);
    doc.text(label, summaryX, cursorY);
    doc.text(value, pageWidth - 14, cursorY, { align: 'right' });
    cursorY += bold ? 7 : 5.5;
  };

  drawRow('Subtotal', formatPdfINR(invoice.subtotal));
  if (invoice.discount > 0) {
    drawRow('Discount', `- ${formatPdfINR(invoice.discount)}`);
  }
  drawRow('Delivery Charges', formatPdfINR(invoice.delivery_charges));
  if (invoice.tax_amount > 0) {
    drawRow(gstin ? 'GST / Applicable Tax' : 'Applicable Tax', formatPdfINR(invoice.tax_amount));
  }

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.line(summaryX, cursorY - 2, pageWidth - 14, cursorY - 2);
  cursorY += 3;
  drawRow('Grand Total (INR)', formatPdfINR(invoice.grand_total), true);

  // Payment Status Badge Line
  cursorY += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(90, 96, 108);
  doc.text(`Payment Status: ${invoice.payment_status}`, summaryX, cursorY);

  // Terms & Footer
  const footerY = Math.max(cursorY + 18, 252);
  doc.setDrawColor(226, 232, 240);
  doc.line(14, footerY - 6, pageWidth - 14, footerY - 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 34, 42);
  doc.text('Terms & Note:', 14, footerY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(90, 96, 108);
  const termsText =
    invoice.terms_and_notes ||
    business.invoice_footer ||
    'Thank you for shopping with Vetrio Global!';
  const splitTerms = doc.splitTextToSize(termsText, pageWidth - 28);
  doc.text(splitTerms, 14, footerY + 5);

  return doc;
}

export function downloadInvoicePdf(
  invoice: Invoice,
  items: OrderItem[],
  business: Business,
  orderNumber?: string
): void {
  const doc = buildInvoicePdfDoc(invoice, items, business, orderNumber);
  doc.save(`${invoice.invoice_number}.pdf`);
}

export function printInvoicePdf(
  invoice: Invoice,
  items: OrderItem[],
  business: Business,
  orderNumber?: string
): void {
  const doc = buildInvoicePdfDoc(invoice, items, business, orderNumber);
  doc.autoPrint();
  const blobUrl = doc.output('bloburl');
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
}
