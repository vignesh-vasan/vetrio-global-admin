import jsPDF from 'jspdf';
import type { Business, Invoice, Order } from '../types/database';
import { formatDateIST, formatIndianPhone } from './formatters';

function formatPdfINR(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return `Rs. ${formatted}`;
}

// Code 39 character table for scannable order/AWB barcodes on shipping labels
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw',
  C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn',
  G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww',
  O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn',
  S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw',
  W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

export function sanitizeCode39Value(raw: string): string {
  const upper = (raw || 'VG').toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '');
  return upper || 'VG';
}

function drawCode39Barcode(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  height: number
) {
  const clean = sanitizeCode39Value(value);
  const encoded = `*${clean}*`;
  const narrow = 0.34;
  const wide = 0.82;
  const gap = 0.34;

  // Compute total width and scale if needed to fit inside label box
  let rawWidth = 0;
  for (let i = 0; i < encoded.length; i++) {
    const pattern = CODE39_MAP[encoded[i]] || CODE39_MAP['-'];
    for (let j = 0; j < pattern.length; j++) {
      rawWidth += pattern[j] === 'w' ? wide : narrow;
    }
    if (i < encoded.length - 1) rawWidth += gap;
  }

  const scale = rawWidth > maxWidth ? maxWidth / rawWidth : 1;
  let cursorX = x + Math.max((maxWidth - rawWidth * scale) / 2, 0);

  doc.setFillColor(0, 0, 0);
  for (let i = 0; i < encoded.length; i++) {
    const pattern = CODE39_MAP[encoded[i]] || CODE39_MAP['-'];
    for (let j = 0; j < pattern.length; j++) {
      const w = (pattern[j] === 'w' ? wide : narrow) * scale;
      if (j % 2 === 0) {
        doc.rect(cursorX, y, w, height, 'F');
      }
      cursorX += w;
    }
    cursorX += gap * scale;
  }
}

export interface ShippingLabelOptions {
  hideItemNames?: boolean;
  parcelWeight?: string;
}

export function getCodCollectAmount(order: Order): number {
  if (order.payment_status === 'Paid' || order.payment_status === 'Refunded') return 0;
  if (order.payment_method === 'Cash on Delivery') {
    return Math.max(order.total_amount - order.paid_amount, 0);
  }
  return 0;
}

/**
 * Generates an Amazon-style 4x6 inch (101.6mm x 152.4mm) outer parcel shipping label PDF.
 */
export function buildShippingLabelPdfDoc(
  order: Order,
  business: Business,
  invoice?: Invoice,
  options: ShippingLabelOptions = {}
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [101.6, 152.4],
  });

  const W = 101.6;
  const M = 4.5;
  const innerW = W - M * 2;
  const codDue = getCodCollectAmount(order);
  const isCod = codDue > 0;
  const totalQty = (order.items || []).reduce((s, i) => s + i.quantity, 0);

  // Outer label border
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.rect(M, M, innerW, 152.4 - M * 2);

  // 1. Top Header Band: Brand + Payment Mode (PREPAID vs COD)
  doc.setFillColor(18, 18, 18);
  doc.rect(M, M, innerW, 13, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text((business.name || 'VETRIO GLOBAL').toUpperCase(), M + 3, M + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(order.courier_partner ? `CARRIER: ${order.courier_partner.toUpperCase()}` : 'STANDARD PARCEL', M + 3, M + 10.5);

  // Payment badge box on right
  doc.setFillColor(255, 255, 255);
  doc.rect(W - M - 31, M + 2, 29, 9, 'F');
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isCod ? 8.5 : 9.5);
  doc.text(isCod ? 'COD PARCEL' : 'PREPAID', W - M - 16.5, M + 6.3, { align: 'center' });
  doc.setFontSize(6.8);
  doc.text(isCod ? formatPdfINR(codDue) : 'DO NOT COLLECT CASH', W - M - 16.5, M + 9.8, {
    align: 'center',
  });

  let y = M + 13;

  // 2. SHIP TO (Recipient Block)
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('SHIP TO:', M + 3, y + 4.5);

  doc.setFontSize(11.5);
  doc.text(order.customer_name.toUpperCase(), M + 3, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addrLines = doc.splitTextToSize(order.delivery_address || 'Address not provided', innerW - 6);
  const clippedAddr = addrLines.slice(0, 4);
  doc.text(clippedAddr, M + 3, y + 15);

  const afterAddrY = y + 15 + clippedAddr.length * 4;

  // Phone + Prominent PIN box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Ph: ${formatIndianPhone(order.mobile_number)}`, M + 3, afterAddrY + 2);

  if (order.pin_code) {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.4);
    doc.rect(W - M - 28, afterAddrY - 3, 25, 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`PIN: ${order.pin_code}`, W - M - 15.5, afterAddrY + 1.8, { align: 'center' });
  }

  y = Math.max(afterAddrY + 6, M + 48);
  doc.setLineWidth(0.4);
  doc.line(M, y, W - M, y);

  // 3. Barcode + Tracking / Order Ref Block
  const barcodeValue = order.tracking_number || order.order_number;
  drawCode39Barcode(doc, barcodeValue, M + 4, y + 3, innerW - 8, 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    order.tracking_number
      ? `AWB: ${order.tracking_number}`
      : `ORDER: ${order.order_number}`,
    W / 2,
    y + 21,
    { align: 'center' }
  );

  y += 23.5;
  doc.line(M, y, W - M, y);

  // 4. Order Metadata & Contents Grid
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`Order #: ${order.order_number}`, M + 3, y + 4.5);
  doc.text(`Date: ${formatDateIST(order.order_date)}`, W - M - 3, y + 4.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const invLine = invoice ? `Invoice #: ${invoice.invoice_number}` : `Payment: ${order.payment_status}`;
  doc.text(invLine, M + 3, y + 9);
  const rightMeta = options.parcelWeight
    ? `Qty: ${totalQty} | Wt: ${options.parcelWeight}`
    : `Total Qty: ${totalQty} pc(s)`;
  doc.text(rightMeta, W - M - 3, y + 9, { align: 'right' });

  y += 11.5;
  doc.line(M, y, W - M, y);

  // Contents / Packing Slip Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.text('PACKAGE CONTENTS:', M + 3, y + 4.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  let contentsText: string;
  if (options.hideItemNames) {
    contentsText = `Fashion Jewellery & Accessories (${totalQty} piece${totalQty === 1 ? '' : 's'}) — Handle Carefully`;
  } else {
    const itemsDesc = (order.items || [])
      .map((i) => `${i.product_name}${i.sku ? ` [${i.sku}]` : ''} x${i.quantity}`)
      .join(', ');
    contentsText = itemsDesc || `Order Items (${totalQty} pcs)`;
  }
  const wrappedContents = doc.splitTextToSize(contentsText, innerW - 6).slice(0, 3);
  doc.text(wrappedContents, M + 3, y + 8.5);

  y += 9 + wrappedContents.length * 3.5 + 1.5;
  doc.line(M, y, W - M, y);

  // 5. Return / Ship From Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('FROM (IF UNDELIVERED, RETURN TO):', M + 3, y + 4.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text((business.name || 'Vetrio Global').toUpperCase(), M + 3, y + 8.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  const fromParts = [
    business.address,
    business.phone ? `Ph: ${formatIndianPhone(business.phone)}` : '',
    business.gstin ? `GSTIN: ${business.gstin}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  const fromLines = doc.splitTextToSize(fromParts || 'India', innerW - 6).slice(0, 3);
  doc.text(fromLines, M + 3, y + 12);

  // 6. Bottom Fragile / Handling Strip
  const footerY = 152.4 - M - 8;
  doc.setFillColor(240, 240, 240);
  doc.rect(M, footerY, innerW, 8, 'F');
  doc.line(M, footerY, W - M, footerY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(0, 0, 0);
  doc.text('FRAGILE • JEWELLERY PARCEL • HANDLE WITH CARE', W / 2, footerY + 5, {
    align: 'center',
  });

  return doc;
}

export function downloadShippingLabelPdf(
  order: Order,
  business: Business,
  invoice?: Invoice,
  options?: ShippingLabelOptions
): void {
  const doc = buildShippingLabelPdfDoc(order, business, invoice, options);
  doc.save(`${order.order_number}-shipping-label.pdf`);
}

export function printShippingLabelPdf(
  order: Order,
  business: Business,
  invoice?: Invoice,
  options?: ShippingLabelOptions
): void {
  const doc = buildShippingLabelPdfDoc(order, business, invoice, options);
  doc.autoPrint();
  const blobUrl = doc.output('bloburl');
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
}
