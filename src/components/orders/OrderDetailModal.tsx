import React, { useState } from 'react';
import {
  CreditCard,
  FileText,
  MessageCircle,
  Pencil,
  Tag,
  Truck,
} from 'lucide-react';
import {
  ORDER_STATUS_LIST,
  PAYMENT_METHOD_LIST,
  type Invoice,
  type Order,
  type OrderStatus,
  type Payment,
  type PaymentMethod,
} from '../../types/database';
import { formatDateIST, formatIndianPhone, formatINR } from '../../utils/formatters';
import { Modal } from '../ui/Modal';
import { OrderStatusBadge, PaymentStatusBadge } from '../ui/Badges';

interface OrderDetailModalProps {
  open: boolean;
  onClose: () => void;
  order: Order;
  invoice?: Invoice;
  payments: Payment[];
  onEdit: () => void;
  onUpdateStatus: (
    status: OrderStatus,
    courier?: string,
    tracking?: string
  ) => Promise<void>;
  onRecordPayment: (
    amount: number,
    method: PaymentMethod,
    ref: string,
    notes: string,
    isRefund: boolean
  ) => Promise<void>;
  onOpenInvoice: () => Promise<void>;
  onOpenShippingLabel: () => void;
  onShareWhatsApp: () => Promise<void>;
}

export function OrderDetailModal({
  open,
  onClose,
  order,
  invoice,
  payments,
  onEdit,
  onUpdateStatus,
  onRecordPayment,
  onOpenInvoice,
  onOpenShippingLabel,
  onShareWhatsApp,
}: OrderDetailModalProps) {
  const [nextStatus, setNextStatus] = useState<OrderStatus>(order.order_status);
  const [courier, setCourier] = useState(order.courier_partner);
  const [tracking, setTracking] = useState(order.tracking_number);
  const [statusSaving, setStatusSaving] = useState(false);

  const remaining = Math.max(order.total_amount - order.paid_amount, 0);
  const [payAmount, setPayAmount] = useState(remaining > 0 ? remaining : 0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>(order.payment_method);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isRefund, setIsRefund] = useState(false);
  const [paySaving, setPaySaving] = useState(false);

  const orderPayments = payments.filter((p) => p.order_id === order.id);

  const handleStatusSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusSaving(true);
    try {
      await onUpdateStatus(nextStatus, courier, tracking);
    } finally {
      setStatusSaving(false);
    }
  };

  const handlePaymentSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payAmount <= 0) return;
    setPaySaving(true);
    try {
      await onRecordPayment(payAmount, payMethod, payRef, payNotes, isRefund);
      setPayRef('');
      setPayNotes('');
    } finally {
      setPaySaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Order ${order.order_number}`}
      subtitle={`Placed on ${formatDateIST(order.order_date, true)}`}
      size="xl"
    >
      <div className="space-y-6">
        {/* Top Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#171A22] p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={order.order_status} />
            <PaymentStatusBadge status={order.payment_status} />
            <span className="rounded-full border border-zinc-700 px-2.5 py-0.5 text-[11px] text-zinc-300">
              {order.stock_deducted ? 'Stock Reserved/Deducted' : 'Stock Not Deducted'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              type="button"
              onClick={onOpenShippingLabel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Tag className="h-3.5 w-3.5 text-[#D4AF37]" /> Shipping Label
            </button>
            <button
              type="button"
              onClick={onOpenInvoice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E5C76B]"
            >
              <FileText className="h-3.5 w-3.5" />
              {invoice ? `Invoice ${invoice.invoice_number}` : 'Generate Invoice'}
            </button>
            <button
              type="button"
              onClick={onShareWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
            </button>
          </div>
        </div>

        {/* Customer + Order Totals */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-zinc-800 bg-[#14171F] p-4 text-xs">
            <div className="font-semibold tracking-wider text-[#E5C76B] uppercase">
              Customer &amp; Delivery
            </div>
            <div className="mt-2 text-sm font-semibold text-white">{order.customer_name}</div>
            <div className="mt-1 text-zinc-300">
              Mobile: {formatIndianPhone(order.mobile_number)}
            </div>
            <div className="text-zinc-400">
              WhatsApp: {formatIndianPhone(order.whatsapp_number || order.mobile_number)}
            </div>
            <div className="mt-2 text-zinc-300">{order.delivery_address}</div>
            {order.pin_code && <div className="text-zinc-400">PIN: {order.pin_code}</div>}
            {order.notes && (
              <div className="mt-2 rounded-lg border border-zinc-800 bg-[#0D0F14] p-2 text-zinc-300">
                Note: {order.notes}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#14171F] p-4 text-xs">
            <div className="font-semibold tracking-wider text-[#E5C76B] uppercase">
              Financial Breakdown
            </div>
            <div className="mt-2 space-y-1.5">
              <div className="flex justify-between text-zinc-300">
                <span>Subtotal</span>
                <span>{formatINR(order.subtotal, true)}</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount</span>
                  <span>- {formatINR(order.discount, true)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-300">
                <span>Delivery Charges</span>
                <span>{formatINR(order.delivery_charges, true)}</span>
              </div>
              {order.tax_amount > 0 && (
                <div className="flex justify-between text-zinc-300">
                  <span>Tax</span>
                  <span>{formatINR(order.tax_amount, true)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-zinc-800 pt-2 text-sm font-bold text-white">
                <span>Total Amount</span>
                <span>{formatINR(order.total_amount, true)}</span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span>Paid Amount ({order.payment_method})</span>
                <span>{formatINR(order.paid_amount, true)}</span>
              </div>
              <div className="flex justify-between font-semibold text-amber-300">
                <span>Balance Due</span>
                <span>{formatINR(remaining, true)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#171A22] text-zinc-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 text-center font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Unit Price</th>
                <th className="px-4 py-2.5 text-right font-medium">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800 bg-[#111319]">
              {(order.items || []).map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-2.5 text-white">
                    <div className="font-medium">{item.product_name}</div>
                    {item.customisation_notes && (
                      <div className="text-[11px] text-zinc-400">
                        Custom: {item.customisation_notes}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">{item.sku || '—'}</td>
                  <td className="px-4 py-2.5 text-center text-white">{item.quantity}</td>
                  <td className="px-4 py-2.5 text-right text-zinc-300">
                    {formatINR(item.unit_price, true)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold text-white">
                    {formatINR(item.line_total, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Fulfillment & Payment Update Forms */}
        <div className="grid gap-4 md:grid-cols-2">
          <form
            onSubmit={handleStatusSave}
            className="space-y-3 rounded-xl border border-zinc-800 bg-[#14171F] p-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E5C76B] uppercase">
              <Truck className="h-4 w-4" /> Fulfillment &amp; Delivery
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Order Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {ORDER_STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Courier Partner</label>
                <input
                  type="text"
                  value={courier}
                  onChange={(e) => setCourier(e.target.value)}
                  placeholder="Delhivery"
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Tracking Number</label>
                <input
                  type="text"
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  placeholder="AWB..."
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={statusSaving}
              className="w-full rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 py-2 text-xs font-semibold text-[#F5E7B2] hover:bg-[#D4AF37]/25 disabled:opacity-50"
            >
              {statusSaving ? 'Updating...' : 'Update Status & Tracking'}
            </button>
          </form>

          <form
            onSubmit={handlePaymentSave}
            className="space-y-3 rounded-xl border border-zinc-800 bg-[#14171F] p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E5C76B] uppercase">
                <CreditCard className="h-4 w-4" /> Record Payment / Refund
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                <input
                  type="checkbox"
                  checked={isRefund}
                  onChange={(e) => setIsRefund(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                Refund
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Amount (₹)</label>
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                >
                  {PAYMENT_METHOD_LIST.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UPI Ref / UTR (optional)"
                className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={paySaving || payAmount <= 0}
              className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {paySaving ? 'Recording...' : isRefund ? 'Record Refund' : 'Record Payment'}
            </button>
          </form>
        </div>

        {/* Payment History */}
        {orderPayments.length > 0 && (
          <div className="rounded-xl border border-zinc-800 bg-[#14171F] p-4">
            <div className="mb-2 text-xs font-semibold text-zinc-300">Payment Ledger</div>
            <div className="space-y-1.5 text-xs">
              {orderPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-[#0F1117] px-3 py-2"
                >
                  <div>
                    <span className={p.is_refund ? 'text-rose-400' : 'text-emerald-400'}>
                      {p.is_refund ? 'REFUND' : 'RECEIVED'} {formatINR(p.amount, true)}
                    </span>{' '}
                    <span className="text-zinc-400">via {p.payment_method}</span>
                    {p.reference_number && (
                      <span className="ml-2 text-zinc-500">Ref: {p.reference_number}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {formatDateIST(p.payment_date, true)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
