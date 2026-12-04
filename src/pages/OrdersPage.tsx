import { useMemo, useState } from 'react';
import {
  Eye,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import {
  ORDER_STATUS_LIST,
  PAYMENT_STATUS_LIST,
  type Invoice,
  type Order,
  type OrderFormPayload,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
} from '../types/database';
import { formatDateIST, formatIndianPhone, formatINR, getISTDateInputValue } from '../utils/formatters';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/Badges';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { OrderFormModal } from '../components/orders/OrderFormModal';
import { OrderDetailModal } from '../components/orders/OrderDetailModal';
import { InvoicePreviewModal } from '../components/invoices/InvoicePreviewModal';
import { WhatsAppShareModal } from '../components/orders/WhatsAppShareModal';
import { ShippingLabelModal } from '../components/orders/ShippingLabelModal';

export function OrdersPage() {
  const { isDemoMode } = useAuth();
  const { showToast } = useToast();
  const { business, products, orders, invoices, payments, isLoading, error, reloadWorkspace } =
    useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [invoiceModalState, setInvoiceModalState] = useState<{
    invoice: Invoice;
    order: Order;
  } | null>(null);
  const [waModalState, setWaModalState] = useState<{
    invoice: Invoice;
    order: Order;
  } | null>(null);
  const [labelOrder, setLabelOrder] = useState<Order | null>(null);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.order_status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && o.payment_status !== paymentFilter) return false;
      const day = getISTDateInputValue(o.order_date);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (q) {
        const hay = `${o.order_number} ${o.customer_name} ${o.mobile_number} ${o.whatsapp_number}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, paymentFilter, dateFrom, dateTo]);

  const activeDetailOrder = useMemo(
    () => orders.find((o) => o.id === detailOrderId) ?? null,
    [orders, detailOrderId]
  );

  const handleSaveOrder = async (payload: OrderFormPayload) => {
    if (editingOrder) {
      await dataService.updateOrder(editingOrder.id, payload, isDemoMode);
      showToast(`Order ${editingOrder.order_number} updated`, 'success');
    } else {
      const created = await dataService.createOrder(business.id, payload, isDemoMode);
      showToast(`Order ${created.order_number} created`, 'success');
    }
    await reloadWorkspace();
  };

  const handleQuickStatusUpdate = async (
    orderId: string,
    newStatus: OrderStatus,
    courier?: string,
    tracking?: string
  ) => {
    try {
      await dataService.updateOrderStatus(orderId, newStatus, courier, tracking, isDemoMode);
      await reloadWorkspace();
      showToast(`Order status updated to ${newStatus}`, 'success');
    } catch (err) {
      showToast(
        'Could not update status',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleRecordPayment = async (
    orderId: string,
    amount: number,
    method: PaymentMethod,
    ref: string,
    notes: string,
    isRefund: boolean
  ) => {
    try {
      await dataService.recordPayment(orderId, amount, method, ref, notes, isRefund, isDemoMode);
      await reloadWorkspace();
      showToast(isRefund ? 'Refund recorded' : 'Payment recorded', 'success');
    } catch (err) {
      showToast('Payment failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const ensureInvoiceForOrder = async (order: Order): Promise<Invoice> => {
    const existing = invoices.find((inv) => inv.order_id === order.id);
    if (existing) return existing;
    const created = await dataService.generateInvoice(order.id, undefined, isDemoMode);
    await reloadWorkspace();
    showToast(`Invoice ${created.invoice_number} generated`, 'success');
    return created;
  };

  const handleOpenInvoice = async (order: Order) => {
    try {
      const inv = await ensureInvoiceForOrder(order);
      setInvoiceModalState({ invoice: inv, order });
    } catch (err) {
      showToast('Failed to generate invoice', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleShareWhatsApp = async (order: Order) => {
    try {
      const inv = await ensureInvoiceForOrder(order);
      setWaModalState({ invoice: inv, order });
    } catch (err) {
      showToast('Failed to prepare WhatsApp share', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteOrder = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dataService.deleteOrder(deleteTarget.id, isDemoMode);
      await reloadWorkspace();
      showToast(`Order ${deleteTarget.order_number} deleted`, 'success');
      if (detailOrderId === deleteTarget.id) setDetailOrderId(null);
      setDeleteTarget(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-5">
      {/* Header & Search/Filters */}
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">WhatsApp &amp; Direct Orders</h2>
            <p className="text-xs text-zinc-400">
              Showing {filteredOrders.length} of {orders.length} total orders
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingOrder(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
          >
            <Plus className="h-4 w-4" /> New Order
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order ID (VG001), customer name or phone..."
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2 pr-3 pl-9 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
            className="rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Delivery Statuses</option>
            {ORDER_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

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

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From date"
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-2 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="To date"
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-2 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Orders Table */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          title="No matching orders"
          description="Try clearing filters or create a new WhatsApp order."
          action={
            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setFormOpen(true);
              }}
              className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
            >
              Create First Order
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Items</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium">Order Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredOrders.map((order) => {
                  const inv = invoices.find((i) => i.order_id === order.id);
                  return (
                    <tr key={order.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#E5C76B]">{order.order_number}</div>
                        <div className="text-[11px] text-zinc-400">
                          {formatDateIST(order.order_date)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-white">{order.customer_name}</div>
                        <div className="text-[11px] text-zinc-400">
                          {formatIndianPhone(order.mobile_number)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-zinc-300">
                        {(order.items || []).length} item(s)
                        <div className="max-w-[200px] truncate text-[11px] text-zinc-500">
                          {(order.items || []).map((i) => `${i.product_name} ×${i.quantity}`).join(', ')}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white">
                          {formatINR(order.total_amount)}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Paid: {formatINR(order.paid_amount)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <PaymentStatusBadge status={order.payment_status} />
                        <div className="mt-1 text-[11px] text-zinc-500">{order.payment_method}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <OrderStatusBadge status={order.order_status} />
                        {order.courier_partner && (
                          <div className="mt-1 text-[11px] text-zinc-500">
                            {order.courier_partner}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailOrderId(order.id)}
                            title="View details & update"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrder(order);
                              setFormOpen(true);
                            }}
                            title="Edit order"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLabelOrder(order)}
                            title="Print Amazon-style Shipping Label"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/10 hover:text-[#F5E7B2]"
                          >
                            <Tag className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenInvoice(order)}
                            title={inv ? `View Invoice ${inv.invoice_number}` : 'Generate Invoice'}
                            className="rounded-lg border border-zinc-800 p-1.5 text-[#D4AF37] hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/10"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShareWhatsApp(order)}
                            title="Share Invoice on WhatsApp"
                            className="rounded-lg border border-zinc-800 p-1.5 text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/10"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(order)}
                            title="Delete order"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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

      {/* Create / Edit Order Modal */}
      <OrderFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingOrder(null);
        }}
        products={products}
        editingOrder={editingOrder}
        defaultTaxRate={business.default_tax_rate}
        onSubmit={handleSaveOrder}
      />

      {/* Order Detail Modal */}
      {activeDetailOrder && (
        <OrderDetailModal
          open={Boolean(activeDetailOrder)}
          onClose={() => setDetailOrderId(null)}
          order={activeDetailOrder}
          invoice={invoices.find((i) => i.order_id === activeDetailOrder.id)}
          payments={payments}
          onEdit={() => {
            setEditingOrder(activeDetailOrder);
            setDetailOrderId(null);
            setFormOpen(true);
          }}
          onUpdateStatus={(st, courier, tracking) =>
            handleQuickStatusUpdate(activeDetailOrder.id, st, courier, tracking)
          }
          onRecordPayment={(amt, method, ref, notes, isRefund) =>
            handleRecordPayment(activeDetailOrder.id, amt, method, ref, notes, isRefund)
          }
          onOpenInvoice={() => handleOpenInvoice(activeDetailOrder)}
          onOpenShippingLabel={() => setLabelOrder(activeDetailOrder)}
          onShareWhatsApp={() => handleShareWhatsApp(activeDetailOrder)}
        />
      )}

      {/* Invoice Preview Modal */}
      {invoiceModalState && (
        <InvoicePreviewModal
          open={Boolean(invoiceModalState)}
          onClose={() => setInvoiceModalState(null)}
          invoice={invoiceModalState.invoice}
          order={orders.find((o) => o.id === invoiceModalState.order.id) ?? invoiceModalState.order}
          business={business}
          onOpenShippingLabel={() => {
            const ord =
              orders.find((o) => o.id === invoiceModalState.order.id) ?? invoiceModalState.order;
            setInvoiceModalState(null);
            setLabelOrder(ord);
          }}
          onShareWhatsApp={() => {
            const state = invoiceModalState;
            setInvoiceModalState(null);
            setWaModalState(state);
          }}
        />
      )}

      {/* Shipping Label Modal */}
      {labelOrder && (
        <ShippingLabelModal
          open={Boolean(labelOrder)}
          onClose={() => setLabelOrder(null)}
          order={orders.find((o) => o.id === labelOrder.id) ?? labelOrder}
          business={business}
          invoice={invoices.find((i) => i.order_id === labelOrder.id)}
        />
      )}

      {/* WhatsApp Share Modal */}
      {waModalState && (
        <WhatsAppShareModal
          open={Boolean(waModalState)}
          onClose={() => setWaModalState(null)}
          invoice={waModalState.invoice}
          order={orders.find((o) => o.id === waModalState.order.id) ?? waModalState.order}
          business={business}
        />
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Order ${deleteTarget?.order_number}?`}
        message="This permanently removes the order and its linked invoice. Any previously deducted inventory stock will be restored automatically."
        confirmLabel="Delete Order"
        isBusy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteOrder}
      />
    </div>
  );
}
