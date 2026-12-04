import { useState } from 'react';
import { Download, EyeOff, Package, Printer } from 'lucide-react';
import type { Business, Invoice, Order } from '../../types/database';
import { formatDateIST, formatIndianPhone, formatINR } from '../../utils/formatters';
import {
  downloadShippingLabelPdf,
  getCodCollectAmount,
  printShippingLabelPdf,
} from '../../utils/pdfShippingLabel';
import { Modal } from '../ui/Modal';

interface ShippingLabelModalProps {
  open: boolean;
  onClose: () => void;
  order: Order;
  business: Business;
  invoice?: Invoice;
}

export function ShippingLabelModal({
  open,
  onClose,
  order,
  business,
  invoice,
}: ShippingLabelModalProps) {
  const [hideItemNames, setHideItemNames] = useState(false);
  const [parcelWeight, setParcelWeight] = useState('');

  const codDue = getCodCollectAmount(order);
  const isCod = codDue > 0;
  const totalQty = (order.items || []).reduce((s, i) => s + i.quantity, 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Shipping Label — ${order.order_number}`}
      subtitle="4×6 in Amazon-style outer parcel label (thermal & A4 printable)"
      size="lg"
    >
      <div className="space-y-4">
        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#171A22] p-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={hideItemNames}
                onChange={(e) => setHideItemNames(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              <EyeOff className="h-3.5 w-3.5 text-[#D4AF37]" />
              Discreet packaging (hide jewellery names)
            </label>
            <input
              type="text"
              value={parcelWeight}
              onChange={(e) => setParcelWeight(e.target.value)}
              placeholder="Weight (e.g. 150g)"
              className="w-32 rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                printShippingLabelPdf(order, business, invoice, { hideItemNames, parcelWeight })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Label
            </button>
            <button
              type="button"
              onClick={() =>
                downloadShippingLabelPdf(order, business, invoice, { hideItemNames, parcelWeight })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E5C76B]"
            >
              <Download className="h-3.5 w-3.5" />
              Download 4×6 PDF
            </button>
          </div>
        </div>

        {/* Visual High-Contrast Label Preview */}
        <div className="mx-auto max-w-md overflow-hidden rounded-lg border-2 border-zinc-900 bg-white text-black shadow-xl">
          {/* Top Header */}
          <div className="flex items-center justify-between bg-zinc-950 px-4 py-3 text-white">
            <div>
              <div className="text-sm font-bold tracking-wider">
                {(business.name || 'VETRIO GLOBAL').toUpperCase()}
              </div>
              <div className="text-[10px] text-zinc-300">
                {order.courier_partner
                  ? `CARRIER: ${order.courier_partner.toUpperCase()}`
                  : 'STANDARD PARCEL'}
              </div>
            </div>
            <div className="rounded bg-white px-2.5 py-1 text-center text-black">
              <div className="text-xs font-extrabold">
                {isCod ? 'COD PARCEL' : 'PREPAID'}
              </div>
              <div className="text-[10px] font-semibold">
                {isCod ? formatINR(codDue, true) : 'DO NOT COLLECT CASH'}
              </div>
            </div>
          </div>

          {/* Ship To */}
          <div className="border-b border-zinc-900 p-4">
            <div className="text-[10px] font-bold tracking-wider text-zinc-600 uppercase">
              Ship To:
            </div>
            <div className="mt-1 text-base font-extrabold uppercase">{order.customer_name}</div>
            <div className="mt-1 text-xs leading-relaxed text-zinc-800">
              {order.delivery_address}
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold">
                Ph: {formatIndianPhone(order.mobile_number)}
              </span>
              {order.pin_code && (
                <span className="border-2 border-zinc-900 px-2.5 py-0.5 text-xs font-extrabold">
                  PIN: {order.pin_code}
                </span>
              )}
            </div>
          </div>

          {/* Barcode Representation */}
          <div className="border-b border-zinc-900 px-4 py-3 text-center">
            <div className="mx-auto flex h-10 max-w-[260px] items-stretch justify-center gap-[2px]">
              {(order.tracking_number || order.order_number)
                .split('')
                .map((ch, idx) => (
                  <div key={`${ch}-${idx}`} className="flex gap-[1.5px]">
                    <span className="w-[2px] bg-black" />
                    <span className="w-[1px] bg-white" />
                    <span className="w-[3px] bg-black" />
                    <span className="w-[1.5px] bg-white" />
                    <span className="w-[1px] bg-black" />
                  </div>
                ))}
            </div>
            <div className="mt-1.5 font-mono text-xs font-bold tracking-wider">
              {order.tracking_number ? `AWB: ${order.tracking_number}` : `ORDER: ${order.order_number}`}
            </div>
          </div>

          {/* Order Metadata */}
          <div className="grid grid-cols-2 gap-1 border-b border-zinc-900 px-4 py-2 text-[11px]">
            <div>
              <strong>Order #:</strong> {order.order_number}
            </div>
            <div className="text-right">
              <strong>Date:</strong> {formatDateIST(order.order_date)}
            </div>
            <div>
              {invoice ? (
                <>
                  <strong>Invoice #:</strong> {invoice.invoice_number}
                </>
              ) : (
                <>
                  <strong>Payment:</strong> {order.payment_status}
                </>
              )}
            </div>
            <div className="text-right">
              <strong>Qty:</strong> {totalQty} pc(s){parcelWeight ? ` | ${parcelWeight}` : ''}
            </div>
          </div>

          {/* Contents */}
          <div className="border-b border-zinc-900 px-4 py-2.5 text-[11px]">
            <div className="flex items-center gap-1 font-bold uppercase">
              <Package className="h-3 w-3" /> Package Contents:
            </div>
            <div className="mt-0.5 text-zinc-800">
              {hideItemNames
                ? `Fashion Jewellery & Accessories (${totalQty} piece${totalQty === 1 ? '' : 's'})`
                : (order.items || [])
                    .map((i) => `${i.product_name}${i.sku ? ` [${i.sku}]` : ''} ×${i.quantity}`)
                    .join(', ')}
            </div>
          </div>

          {/* From Address */}
          <div className="px-4 py-2.5 text-[10px]">
            <div className="font-bold text-zinc-600 uppercase">From (If Undelivered, Return To):</div>
            <div className="mt-0.5 font-bold">{(business.name || 'Vetrio Global').toUpperCase()}</div>
            <div className="text-zinc-700">
              {[
                business.address,
                business.phone ? `Ph: ${formatIndianPhone(business.phone)}` : '',
                business.gstin ? `GSTIN: ${business.gstin}` : '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </div>
          </div>

          {/* Fragile Strip */}
          <div className="border-t border-zinc-900 bg-zinc-100 py-1.5 text-center text-[10px] font-bold tracking-wide">
            FRAGILE • JEWELLERY PARCEL • HANDLE WITH CARE
          </div>
        </div>
      </div>
    </Modal>
  );
}
