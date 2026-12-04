import type { MemberRole, OrderStatus, PaymentStatus } from '../../types/database';

const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  New: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Confirmed: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  Processing: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  Packed: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Shipped: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  Delivered: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  Returned: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
};

const PAYMENT_STATUS_STYLES: Record<PaymentStatus, string> = {
  Unpaid: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'Partially Paid': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Paid: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Refunded: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ORDER_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${PAYMENT_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function StockBadge({ stock, threshold }: { stock: number; threshold: number }) {
  if (stock <= 0) {
    return (
      <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300">
        Out of Stock ({stock})
      </span>
    );
  }
  if (stock <= threshold) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
        Low Stock ({stock})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
      In Stock ({stock})
    </span>
  );
}

export function RoleBadge({ role }: { role: MemberRole }) {
  return role === 'owner' ? (
    <span className="inline-flex items-center rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-2.5 py-0.5 text-xs font-semibold text-[#E5C76B]">
      Owner
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-zinc-600/50 bg-zinc-700/30 px-2.5 py-0.5 text-xs font-medium text-zinc-200">
      Partner
    </span>
  );
}
