import { useMemo, useState } from 'react';
import { Download, Eye, FilePlus2, MessageCircle, Printer, Search, Tag } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import { PAYMENT_STATUS_LIST, type Invoice, type Order, type PaymentStatus } from '../types/database';
import { formatDateIST, formatIndianPhone, formatINR } from '../utils/formatters';
import { downloadInvoicePdf, printInvoicePdf } from '../utils/pdfInvoice';
import { PaymentStatusBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { InvoicePreviewModal } from '../components/invoices/InvoicePreviewModal';
import { WhatsAppShareModal } from '../components/orders/WhatsAppShareModal';
import { ShippingLabelModal } from '../components/orders/ShippingLabelModal';

export function InvoicesPage() {
  const { isDemoMode } = useAuth();
  const { showToast } = useToast();
  const { business, invoices, orders, isLoading, error, reloadWorkspace } = useWorkspace();

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [selectedOrderIdToGenerate, setSelectedOrderIdToGenerate] = useState('');
  const [generating, setGenerating] = useState(false);

  const [previewState, setPreviewState] = useState<{ invoice: Invoice; order?: Order } | null>(
    null
  );
  const [waState, setWaState] = useState<{ invoice: Invoice; order: Order } | null>(null);
  const [labelState, setLabelState] = useState<{ invoice: Invoice; order: Order } | null>(null);

  const invoicedOrderIds = useMemo(() => new Set(invoices.map((i) => i.order_id)), [invoices]);

  const uninvoicedOrders = useMemo(
    () => orders.filter((o) => !invoicedOrderIds.has(o.id) && o.order_status !== 'Cancelled'),
    [orders, invoicedOrderIds]
  );

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (paymentFilter !== 'ALL' && inv.payment_status !== paymentFilter) return false;
      if (q) {
        const order = orders.find((o) => o.id === inv.order_id);
        const hay = `${inv.invoice_number} ${inv.customer_name} ${inv.customer_phone} ${
          order?.order_number || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, orders, search, paymentFilter]);

  const handleGenerate = async () => {
    if (!selectedOrderIdToGenerate) return;
    setGenerating(true);
    try {
      const inv = await dataService.generateInvoice(selectedOrderIdToGenerate, undefined, isDemoMode);
      await reloadWorkspace();
      setSelectedOrderIdToGenerate('');
      showToast(`Invoice ${inv.invoice_number} generated`, 'success');
      const order = orders.find((o) => o.id === inv.order_id);
      setPreviewState({ invoice: inv, order });
    } catch (err) {
      showToast('Could not generate invoice', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-5">
      {/* Generate & Filter Bar */}
      <div className="grid gap-4 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#E5C76B] uppercase">
            Generate Invoice for Order
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={selectedOrderIdToGenerate}
              onChange={(e) => setSelectedOrderIdToGenerate(e.target.value)}
              className="min-w-[220px] flex-1 rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="">
                {uninvoicedOrders.length === 0
                  ? 'All active orders already have invoices'
                  : 'Select order to generate invoice...'}
              </option>
              {uninvoicedOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_number} — {o.customer_name} ({formatINR(o.total_amount)})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedOrderIdToGenerate || generating}
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-40"
            >
              <FilePlus2 className="h-4 w-4" />
              {generating ? 'Generating...' : 'Generate Invoice'}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-zinc-400 uppercase">Search &amp; Filter</div>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice #, order #, customer or phone..."
                className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2 pr-3 pl-9 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentStatus)}
              className="rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="ALL">All Payment Statuses</option>
              {PAYMENT_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      {filteredInvoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Generate an invoice from an order above or from the Orders module."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Invoice #</th>
                  <th className="px-4 py-3 font-medium">Order Ref</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Grand Total</th>
                  <th className="px-4 py-3 font-medium">Payment Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredInvoices.map((inv) => {
                  const order = orders.find((o) => o.id === inv.order_id);
                  return (
                    <tr key={inv.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3.5 font-semibold text-[#E5C76B]">
                        {inv.invoice_number}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-300">{order?.order_number || '—'}</td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-white">{inv.customer_name}</div>
                        <div className="text-[11px] text-zinc-400">
                          {formatIndianPhone(inv.customer_phone)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-zinc-400">{formatDateIST(inv.invoice_date)}</td>
                      <td className="px-4 py-3.5 font-semibold text-white">
                        {formatINR(inv.grand_total, true)}
                      </td>
                      <td className="px-4 py-3.5">
                        <PaymentStatusBadge status={inv.payment_status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewState({ invoice: inv, order })}
                            title="Preview invoice"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadInvoicePdf(
                                inv,
                                order?.items || [],
                                business,
                                order?.order_number
                              )
                            }
                            title="Download PDF"
                            className="rounded-lg border border-zinc-800 p-1.5 text-[#D4AF37] hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/10"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printInvoicePdf(
                                inv,
                                order?.items || [],
                                business,
                                order?.order_number
                              )
                            }
                            title="Reprint invoice"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {order && (
                            <>
                              <button
                                type="button"
                                onClick={() => setLabelState({ invoice: inv, order })}
                                title="Print Shipping Label"
                                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/10 hover:text-[#F5E7B2]"
                              >
                                <Tag className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setWaState({ invoice: inv, order })}
                                title="Share on WhatsApp"
                                className="rounded-lg border border-zinc-800 p-1.5 text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/10"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {previewState && (
        <InvoicePreviewModal
          open={Boolean(previewState)}
          onClose={() => setPreviewState(null)}
          invoice={previewState.invoice}
          order={previewState.order}
          business={business}
          onOpenShippingLabel={
            previewState.order
              ? () => {
                  const target = { invoice: previewState.invoice, order: previewState.order! };
                  setPreviewState(null);
                  setLabelState(target);
                }
              : undefined
          }
          onShareWhatsApp={
            previewState.order
              ? () => {
                  const target = { invoice: previewState.invoice, order: previewState.order! };
                  setPreviewState(null);
                  setWaState(target);
                }
              : undefined
          }
        />
      )}

      {labelState && (
        <ShippingLabelModal
          open={Boolean(labelState)}
          onClose={() => setLabelState(null)}
          order={labelState.order}
          business={business}
          invoice={labelState.invoice}
        />
      )}

      {waState && (
        <WhatsAppShareModal
          open={Boolean(waState)}
          onClose={() => setWaState(null)}
          invoice={waState.invoice}
          order={waState.order}
          business={business}
        />
      )}
    </div>
  );
}
