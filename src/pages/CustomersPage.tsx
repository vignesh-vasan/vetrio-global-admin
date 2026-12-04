import React, { useMemo, useState } from 'react';
import { Eye, MessageCircle, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import type { Customer, Order } from '../types/database';
import { buildWhatsAppUrl } from '../utils/calculations';
import { formatDateIST, formatIndianPhone, formatINR } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';

interface CustomerWithStats extends Customer {
  totalOrders: number;
  totalSpent: number;
  lastOrderDate: string | null;
  customerOrders: Order[];
}

export function CustomersPage() {
  const { isDemoMode } = useAuth();
  const { showToast } = useToast();
  const { customers, orders, isLoading, error, reloadWorkspace } = useWorkspace();

  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const enrichedCustomers = useMemo<CustomerWithStats[]>(() => {
    const q = search.trim().toLowerCase();
    return customers
      .map((c) => {
        const custOrders = orders.filter(
          (o) => o.customer_id === c.id || o.mobile_number === c.phone
        );
        const validOrders = custOrders.filter(
          (o) => o.order_status !== 'Cancelled' && o.order_status !== 'Returned'
        );
        const totalSpent = validOrders.reduce((s, o) => s + o.total_amount, 0);
        const lastOrderDate = custOrders[0]?.order_date ?? null;
        return {
          ...c,
          totalOrders: custOrders.length,
          totalSpent,
          lastOrderDate,
          customerOrders: custOrders,
        };
      })
      .filter((c) => {
        if (!q) return true;
        return `${c.name} ${c.phone} ${c.whatsapp_number} ${c.pin_code}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [customers, orders, search]);

  const activeCustomer = useMemo(
    () => enrichedCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [enrichedCustomers, selectedCustomerId]
  );

  const openDetail = (c: CustomerWithStats) => {
    setSelectedCustomerId(c.id);
    setNotesInput(c.notes || '');
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    setSavingNotes(true);
    try {
      await dataService.updateCustomer(activeCustomer.id, { notes: notesInput.trim() }, isDemoMode);
      await reloadWorkspace();
      showToast('Customer notes updated', 'success');
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingNotes(false);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div>
          <h2 className="text-base font-semibold text-white">Customer Directory</h2>
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
            Protected private customer records ({customers.length} total)
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer by name or phone..."
            className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2 pr-3 pl-9 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {enrichedCustomers.length === 0 ? (
        <EmptyState
          title="No customers found"
          description="Customers are automatically saved whenever you create an order."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Phone (+91)</th>
                  <th className="px-4 py-3 font-medium">PIN / City</th>
                  <th className="px-4 py-3 text-center font-medium">Orders</th>
                  <th className="px-4 py-3 text-right font-medium">Total Purchase</th>
                  <th className="px-4 py-3 font-medium">Last Order</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {enrichedCustomers.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.whatsapp_number || c.phone,
                    `Hello ${c.name}, greetings from Vetrio Global!`
                  );
                  return (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3.5 font-semibold text-white">{c.name}</td>
                      <td className="px-4 py-3.5 text-zinc-300">{formatIndianPhone(c.phone)}</td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        <div className="max-w-[220px] truncate">{c.address || '—'}</div>
                        {c.pin_code && <div className="text-[11px]">PIN: {c.pin_code}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-center font-semibold text-[#E5C76B]">
                        {c.totalOrders}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-white">
                        {formatINR(c.totalSpent, true)}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        {c.lastOrderDate ? formatDateIST(c.lastOrderDate) : '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(c)}
                            title="View order history"
                            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Message on WhatsApp"
                              className="rounded-lg border border-zinc-800 p-1.5 text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/10"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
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

      {activeCustomer && (
        <Modal
          open={Boolean(activeCustomer)}
          onClose={() => setSelectedCustomerId(null)}
          title={activeCustomer.name}
          subtitle={`${formatIndianPhone(activeCustomer.phone)} • ${
            activeCustomer.totalOrders
          } order(s) • Lifetime: ${formatINR(activeCustomer.totalSpent, true)}`}
          size="xl"
        >
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-800 bg-[#151821] p-4 text-xs">
                <div className="font-semibold text-[#E5C76B] uppercase">Contact &amp; Address</div>
                <div className="mt-2 text-zinc-300">
                  Mobile: {formatIndianPhone(activeCustomer.phone)}
                </div>
                <div className="text-zinc-400">
                  WhatsApp: {formatIndianPhone(activeCustomer.whatsapp_number || activeCustomer.phone)}
                </div>
                <div className="mt-2 text-zinc-300">{activeCustomer.address || '—'}</div>
                {activeCustomer.pin_code && (
                  <div className="text-zinc-400">PIN: {activeCustomer.pin_code}</div>
                )}
              </div>

              <form
                onSubmit={handleSaveNotes}
                className="space-y-2 rounded-xl border border-zinc-800 bg-[#151821] p-4 text-xs"
              >
                <div className="font-semibold text-[#E5C76B] uppercase">Private Customer Notes</div>
                <textarea
                  rows={3}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Sizing preferences, customisation history..."
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] p-2.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingNotes}
                  className="rounded-lg bg-[#D4AF37] px-3 py-1.5 font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
                >
                  {savingNotes ? 'Saving...' : 'Save Notes'}
                </button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300 uppercase">Order History</div>
              {activeCustomer.customerOrders.length === 0 ? (
                <EmptyState
                  title="No orders yet"
                  description="Orders placed by this customer will appear here."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-zinc-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#161922] text-zinc-400">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Order #</th>
                        <th className="px-4 py-2.5 font-medium">Date</th>
                        <th className="px-4 py-2.5 font-medium">Items</th>
                        <th className="px-4 py-2.5 text-right font-medium">Total</th>
                        <th className="px-4 py-2.5 font-medium">Payment</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800 bg-[#111319]">
                      {activeCustomer.customerOrders.map((o) => (
                        <tr key={o.id}>
                          <td className="px-4 py-2.5 font-semibold text-[#E5C76B]">
                            {o.order_number}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-400">{formatDateIST(o.order_date)}</td>
                          <td className="px-4 py-2.5 text-zinc-300">
                            {(o.items || []).map((i) => `${i.product_name} ×${i.quantity}`).join(', ')}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-white">
                            {formatINR(o.total_amount, true)}
                          </td>
                          <td className="px-4 py-2.5">
                            <PaymentStatusBadge status={o.payment_status} />
                          </td>
                          <td className="px-4 py-2.5">
                            <OrderStatusBadge status={o.order_status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
