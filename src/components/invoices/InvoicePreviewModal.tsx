import { Download, MessageCircle, Printer, Tag } from 'lucide-react';
import type { Business, Invoice, Order } from '../../types/database';
import { formatDateIST, formatIndianPhone, formatINR } from '../../utils/formatters';
import { downloadInvoicePdf, printInvoicePdf } from '../../utils/pdfInvoice';
import { Modal } from '../ui/Modal';
import { PaymentStatusBadge } from '../ui/Badges';

interface InvoicePreviewModalProps {
  open: boolean;
  onClose: () => void;
  invoice: Invoice;
  order?: Order;
  business: Business;
  onShareWhatsApp?: () => void;
  onOpenShippingLabel?: () => void;
}

export function InvoicePreviewModal({
  open,
  onClose,
  invoice,
  order,
  business,
  onShareWhatsApp,
  onOpenShippingLabel,
}: InvoicePreviewModalProps) {
  const items = order?.items || [];
  const gstin = (invoice.gstin_snapshot || business.gstin || '').trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invoice ${invoice.invoice_number}`}
      subtitle={`Issued ${formatDateIST(invoice.invoice_date, true)}`}
      size="xl"
    >
      <div className="space-y-5">
        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#171A21] p-3">
          <div className="flex items-center gap-2">
            <PaymentStatusBadge status={invoice.payment_status} />
            {order && (
              <span className="text-xs text-zinc-400">
                Order: <span className="font-medium text-zinc-200">{order.order_number}</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenShippingLabel && (
              <button
                type="button"
                onClick={onOpenShippingLabel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
              >
                <Tag className="h-3.5 w-3.5 text-[#D4AF37]" />
                Shipping Label
              </button>
            )}
            <button
              type="button"
              onClick={() => printInvoicePdf(invoice, items, business, order?.order_number)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Printer className="h-3.5 w-3.5 text-zinc-300" />
              Reprint
            </button>
            <button
              type="button"
              onClick={() => downloadInvoicePdf(invoice, items, business, order?.order_number)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#E5C76B]"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            {onShareWhatsApp && (
              <button
                type="button"
                onClick={onShareWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Share on WhatsApp
              </button>
            )}
          </div>
        </div>

        {/* Printable Paper Preview */}
        <div className="overflow-hidden rounded-xl border border-zinc-700 bg-white text-zinc-900 shadow-lg">
          <div className="border-b-4 border-[#D4AF37] bg-[#12141A] px-6 py-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="font-brand text-xl font-bold tracking-wider text-[#D4AF37]">
                  {(business.name || 'VETRIO GLOBAL').toUpperCase()}
                </h3>
                {business.address && (
                  <p className="mt-1 max-w-md text-xs text-zinc-300">{business.address}</p>
                )}
                <p className="mt-1 text-xs text-zinc-400">
                  {[
                    business.phone ? `Phone: ${formatIndianPhone(business.phone)}` : '',
                    business.email ? `Email: ${business.email}` : '',
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
                {gstin && <p className="mt-1 text-xs font-medium text-[#E5C76B]">GSTIN: {gstin}</p>}
              </div>

              <div className="text-right">
                <div className="text-lg font-bold tracking-wide">
                  {gstin ? 'TAX INVOICE' : 'INVOICE'}
                </div>
                <div className="mt-1 text-sm font-semibold text-[#D4AF37]">
                  {invoice.invoice_number}
                </div>
                <div className="mt-1 text-xs text-zinc-300">
                  Date: {formatDateIST(invoice.invoice_date)}
                </div>
                {order && (
                  <div className="text-xs text-zinc-400">Order Ref: {order.order_number}</div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-5 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                  Bill To / Ship To
                </div>
                <div className="mt-1 text-sm font-bold text-zinc-900">{invoice.customer_name}</div>
                <div className="text-xs text-zinc-600">
                  Phone: {formatIndianPhone(invoice.customer_phone)}
                </div>
                <div className="mt-1 text-xs whitespace-pre-line text-zinc-600">
                  {invoice.shipping_address || invoice.billing_address}
                </div>
                {invoice.pin_code && (
                  <div className="text-xs text-zinc-600">PIN Code: {invoice.pin_code}</div>
                )}
              </div>
              <div className="sm:text-right">
                <div className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                  Payment Status
                </div>
                <div className="mt-1 inline-block rounded-md bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-900">
                  {invoice.payment_status}
                </div>
                {order?.courier_partner && (
                  <div className="mt-2 text-xs text-zinc-600">
                    Courier: {order.courier_partner}{' '}
                    {order.tracking_number ? `(${order.tracking_number})` : ''}
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#181B22] text-[#D4AF37]">
                    <th className="px-3 py-2.5 font-semibold">#</th>
                    <th className="px-3 py-2.5 font-semibold">Product</th>
                    <th className="px-3 py-2.5 font-semibold">SKU</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Qty</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Unit Price</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 text-zinc-500">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-medium text-zinc-900">
                        <div>{item.product_name}</div>
                        {item.customisation_notes && (
                          <div className="text-[11px] text-zinc-500">
                            Note: {item.customisation_notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-zinc-600">{item.sku || '—'}</td>
                      <td className="px-3 py-2.5 text-center text-zinc-900">{item.quantity}</td>
                      <td className="px-3 py-2.5 text-right text-zinc-900">
                        {formatINR(item.unit_price, true)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-zinc-900">
                        {formatINR(item.line_total, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span>{formatINR(invoice.subtotal, true)}</span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>- {formatINR(invoice.discount, true)}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-600">
                  <span>Delivery Charges</span>
                  <span>{formatINR(invoice.delivery_charges, true)}</span>
                </div>
                {invoice.tax_amount > 0 && (
                  <div className="flex justify-between text-zinc-600">
                    <span>{gstin ? 'GST / Applicable Tax' : 'Applicable Tax'}</span>
                    <span>{formatINR(invoice.tax_amount, true)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t-2 border-[#D4AF37] pt-2 text-sm font-bold text-zinc-900">
                  <span>Grand Total (INR)</span>
                  <span>{formatINR(invoice.grand_total, true)}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-3 text-xs text-zinc-600">
              <div className="font-semibold text-zinc-800">Terms &amp; Note</div>
              <p className="mt-1">{invoice.terms_and_notes || business.invoice_footer}</p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
