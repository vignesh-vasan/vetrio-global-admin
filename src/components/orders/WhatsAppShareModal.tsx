import { useMemo, useState } from 'react';
import { Download, ExternalLink, Info, MessageCircle } from 'lucide-react';
import type { Business, Invoice, Order } from '../../types/database';
import { buildWhatsAppInvoiceMessage, buildWhatsAppUrl } from '../../utils/calculations';
import { formatIndianPhone, formatINR, isValidIndianMobile } from '../../utils/formatters';
import { downloadInvoicePdf } from '../../utils/pdfInvoice';
import { Modal } from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

interface WhatsAppShareModalProps {
  open: boolean;
  onClose: () => void;
  order: Order;
  invoice: Invoice;
  business: Business;
}

export function WhatsAppShareModal({
  open,
  onClose,
  order,
  invoice,
  business,
}: WhatsAppShareModalProps) {
  const { showToast } = useToast();
  const [phoneInput, setPhoneInput] = useState(
    order.whatsapp_number || order.mobile_number || invoice.customer_phone
  );

  const defaultMessage = useMemo(
    () =>
      buildWhatsAppInvoiceMessage({
        customerName: invoice.customer_name,
        invoiceNumber: invoice.invoice_number,
        orderNumber: order.order_number,
        totalAmount: invoice.grand_total,
        paymentStatus: invoice.payment_status,
        businessName: business.name,
      }),
    [business.name, invoice, order.order_number]
  );

  const [messageText, setMessageText] = useState(defaultMessage);
  const [downloadedPdf, setDownloadedPdf] = useState(false);

  const waUrl = buildWhatsAppUrl(phoneInput, messageText);
  const validMobile = isValidIndianMobile(phoneInput);

  const handleDownloadPdf = () => {
    downloadInvoicePdf(invoice, order.items || [], business, order.order_number);
    setDownloadedPdf(true);
    showToast('Invoice PDF downloaded', 'success', 'Attach this PDF manually inside WhatsApp.');
  };

  const handleOpenWhatsApp = () => {
    if (!waUrl) {
      showToast('Invalid phone number', 'error', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    showToast(
      'WhatsApp opened in a new tab',
      'info',
      'Remember to send the message and attach the downloaded PDF in WhatsApp.'
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share Invoice via WhatsApp"
      subtitle={`Invoice ${invoice.invoice_number} • Order ${order.order_number}`}
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 p-3.5 text-xs text-zinc-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
          <div className="space-y-1">
            <p className="font-semibold text-[#F5E7B2]">
              Important: WhatsApp web links do not attach PDF files automatically
            </p>
            <p className="text-zinc-300">
              Step 1: Download the invoice PDF below. Step 2: Click &ldquo;Open WhatsApp Chat&rdquo; to
              pre-fill the summary message, then attach the PDF and press Send in WhatsApp.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Customer WhatsApp Number (+91)
            </label>
            <input
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-lg border border-zinc-700 bg-[#0D0F14] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-zinc-400">
              Formatted: {formatIndianPhone(phoneInput)}{' '}
              {!validMobile && (
                <span className="text-amber-400">(Check 10-digit Indian mobile format)</span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#171A22] p-3 text-xs">
            <div className="text-zinc-400">Invoice Summary</div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-zinc-300">Grand Total</span>
              <span className="font-semibold text-white">{formatINR(invoice.grand_total, true)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-zinc-300">Payment Status</span>
              <span className="font-medium text-[#E5C76B]">{invoice.payment_status}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
            WhatsApp Message Preview (Editable)
          </label>
          <textarea
            rows={8}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-[#0D0F14] p-3 text-sm leading-relaxed text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800"
          >
            <Download className="h-4 w-4 text-[#D4AF37]" />
            {downloadedPdf ? 'PDF Downloaded (Download Again)' : '1. Download Invoice PDF'}
          </button>

          <button
            type="button"
            onClick={handleOpenWhatsApp}
            disabled={!waUrl}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" />
            2. Open WhatsApp Chat
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
