import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ORDER_STATUS_LIST, type OrderStatus } from '../types/database';
import { formatDateIST, formatINR, getISTDateInputValue } from '../utils/formatters';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';

type DatePreset = 'all' | '30d' | '7d' | 'month' | 'custom';

const STATUS_CHART_COLORS: Record<OrderStatus, string> = {
  New: '#38bdf8',
  Confirmed: '#818cf8',
  Processing: '#a78bfa',
  Packed: '#fbbf24',
  Shipped: '#22d3ee',
  Delivered: '#34d399',
  Cancelled: '#fb7185',
  Returned: '#fb923c',
};

export function DashboardPage() {
  const { orders, products, isLoading, error, reloadWorkspace } = useWorkspace();
  const [preset, setPreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const todayIST = getISTDateInputValue();
  const currentMonthPrefix = todayIST.slice(0, 7);

  const filteredOrders = useMemo(() => {
    const now = Date.now();
    return orders.filter((order) => {
      const orderDay = getISTDateInputValue(order.order_date);
      if (preset === 'month') {
        return orderDay.startsWith(currentMonthPrefix);
      }
      if (preset === '7d') {
        return now - new Date(order.order_date).getTime() <= 7 * 86400000;
      }
      if (preset === '30d') {
        return now - new Date(order.order_date).getTime() <= 30 * 86400000;
      }
      if (preset === 'custom') {
        if (customStart && orderDay < customStart) return false;
        if (customEnd && orderDay > customEnd) return false;
      }
      return true;
    });
  }, [orders, preset, customStart, customEnd, currentMonthPrefix]);

  const stats = useMemo(() => {
    const activeOrders = filteredOrders.filter(
      (o) => o.order_status !== 'Cancelled' && o.order_status !== 'Returned'
    );
    const todaysOrders = orders.filter(
      (o) =>
        getISTDateInputValue(o.order_date) === todayIST &&
        o.order_status !== 'Cancelled'
    );
    const monthlyOrders = orders.filter(
      (o) =>
        getISTDateInputValue(o.order_date).startsWith(currentMonthPrefix) &&
        o.order_status !== 'Cancelled' &&
        o.order_status !== 'Returned'
    );

    const totalSales = activeOrders.reduce((sum, o) => sum + o.total_amount, 0);
    const monthlySales = monthlyOrders.reduce((sum, o) => sum + o.total_amount, 0);

    const pendingPayments = activeOrders.reduce((sum, o) => {
      if (o.payment_status === 'Paid' || o.payment_status === 'Refunded') return sum;
      return sum + Math.max(o.total_amount - o.paid_amount, 0);
    }, 0);

    const deliveredCount = filteredOrders.filter((o) => o.order_status === 'Delivered').length;
    const lowStockProducts = products.filter(
      (p) => p.is_active && p.available_stock <= p.low_stock_threshold
    );

    // Estimated Gross Profit = Net Product Revenue (subtotal - discount) - Recorded COGS
    const estimatedGrossProfit = activeOrders.reduce((sum, o) => {
      const netProductRev = Math.max(o.subtotal - o.discount, 0);
      const cogs = (o.items || []).reduce((c, item) => c + item.cost_price * item.quantity, 0);
      return sum + (netProductRev - cogs);
    }, 0);

    return {
      totalOrders: filteredOrders.length,
      todaysOrdersCount: todaysOrders.length,
      totalSales,
      monthlySales,
      pendingPayments,
      deliveredCount,
      lowStockProducts,
      estimatedGrossProfit,
    };
  }, [filteredOrders, orders, products, todayIST, currentMonthPrefix]);

  const monthlyChartData = useMemo(() => {
    const buckets = new Map<string, { month: string; revenue: number; profit: number }>();
    const active = orders.filter(
      (o) => o.order_status !== 'Cancelled' && o.order_status !== 'Returned'
    );

    for (const o of active) {
      const ym = getISTDateInputValue(o.order_date).slice(0, 7);
      if (!ym) continue;
      const existing = buckets.get(ym) ?? { month: ym, revenue: 0, profit: 0 };
      const cogs = (o.items || []).reduce((c, item) => c + item.cost_price * item.quantity, 0);
      existing.revenue += o.total_amount;
      existing.profit += Math.max(o.subtotal - o.discount, 0) - cogs;
      buckets.set(ym, existing);
    }

    return Array.from(buckets.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-8)
      .map((row) => ({
        ...row,
        label: new Date(`${row.month}-01T00:00:00`).toLocaleDateString('en-IN', {
          month: 'short',
          year: '2-digit',
        }),
      }));
  }, [orders]);

  const statusDistribution = useMemo(() => {
    return ORDER_STATUS_LIST.map((status) => ({
      name: status,
      value: filteredOrders.filter((o) => o.order_status === status).length,
      color: STATUS_CHART_COLORS[status],
    })).filter((item) => item.value > 0);
  }, [filteredOrders]);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  const kpiCards = [
    {
      label: 'Total Orders',
      value: String(stats.totalOrders),
      sub: 'In selected period',
      icon: ShoppingBag,
      accent: 'text-sky-400',
    },
    {
      label: "Today's Orders",
      value: String(stats.todaysOrdersCount),
      sub: 'Active today (IST)',
      icon: Clock,
      accent: 'text-[#D4AF37]',
    },
    {
      label: 'Total Sales',
      value: formatINR(stats.totalSales),
      sub: 'Excl. cancelled & returned',
      icon: IndianRupee,
      accent: 'text-emerald-400',
    },
    {
      label: 'Monthly Sales',
      value: formatINR(stats.monthlySales),
      sub: 'Current month (IST)',
      icon: Calendar,
      accent: 'text-indigo-400',
    },
    {
      label: 'Pending Payments',
      value: formatINR(stats.pendingPayments),
      sub: 'Outstanding receivable',
      icon: AlertTriangle,
      accent: 'text-amber-400',
    },
    {
      label: 'Delivered Orders',
      value: String(stats.deliveredCount),
      sub: 'Completed deliveries',
      icon: CheckCircle2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Low-Stock Products',
      value: String(stats.lowStockProducts.length),
      sub: 'At or below threshold',
      icon: Package,
      accent: stats.lowStockProducts.length > 0 ? 'text-rose-400' : 'text-zinc-400',
    },
    {
      label: 'Est. Gross Profit',
      value: formatINR(stats.estimatedGrossProfit),
      sub: 'Product revenue minus COGS',
      icon: TrendingUp,
      accent: 'text-[#E5C76B]',
    },
  ];

  const recentOrders = filteredOrders.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Time'],
              ['month', 'This Month'],
              ['30d', 'Last 30 Days'],
              ['7d', 'Last 7 Days'],
              ['custom', 'Custom Range'],
            ] as Array<[DatePreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                preset === key
                  ? 'bg-[#D4AF37] text-black'
                  : 'bg-[#171A22] text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <span className="text-zinc-500">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5 transition-colors hover:border-zinc-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">{card.label}</span>
                <div className="rounded-lg border border-zinc-800 bg-[#171A22] p-2">
                  <Icon className={`h-4 w-4 ${card.accent}`} />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold tracking-tight text-white">{card.value}</div>
              <div className="mt-1 text-[11px] text-zinc-500">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Monthly Revenue &amp; Gross Profit</h2>
              <p className="text-xs text-zinc-400">Recorded sales vs estimated gross profit (INR)</p>
            </div>
          </div>
          {monthlyChartData.length === 0 ? (
            <EmptyState
              title="No revenue data yet"
              description="Orders you create will appear in the monthly revenue chart."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222631" vertical={false} />
                  <XAxis dataKey="label" stroke="#71717a" fontSize={12} />
                  <YAxis
                    stroke="#71717a"
                    fontSize={11}
                    tickFormatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#12141A',
                      borderColor: '#27272a',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(val: number, name: string) => [
                      formatINR(val, true),
                      name === 'revenue' ? 'Sales Revenue' : 'Gross Profit',
                    ]}
                  />
                  <Bar dataKey="revenue" fill="#D4AF37" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="profit" fill="#34d399" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Order Status Distribution</h2>
            <p className="text-xs text-zinc-400">Breakdown for selected date filter</p>
          </div>
          {statusDistribution.length === 0 ? (
            <EmptyState
              title="No orders in range"
              description="Adjust your date filter or create your first WhatsApp order."
            />
          ) : (
            <div className="space-y-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {statusDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12141A',
                        borderColor: '#27272a',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {statusDistribution.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/70 bg-[#161922] px-2.5 py-1.5"
                  >
                    <span className="flex items-center gap-1.5 text-zinc-300">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-semibold text-white">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Orders & Low Stock Alerts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Recent Orders</h2>
              <p className="text-xs text-zinc-400">Latest WhatsApp &amp; direct orders</p>
            </div>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] hover:text-[#E5C76B]"
            >
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <EmptyState
              title="No orders recorded"
              description="Create your first order to track WhatsApp sales and deliveries."
              action={
                <Link
                  to="/orders"
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
                >
                  Create Order
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="pb-3 font-medium">Order ID</th>
                    <th className="pb-3 font-medium">Customer</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium">Total</th>
                    <th className="pb-3 font-medium">Payment</th>
                    <th className="pb-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 font-semibold text-[#E5C76B]">{order.order_number}</td>
                      <td className="py-3 text-white">{order.customer_name}</td>
                      <td className="py-3 text-zinc-400">{formatDateIST(order.order_date)}</td>
                      <td className="py-3 font-medium text-white">
                        {formatINR(order.total_amount)}
                      </td>
                      <td className="py-3">
                        <PaymentStatusBadge status={order.payment_status} />
                      </td>
                      <td className="py-3">
                        <OrderStatusBadge status={order.order_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Low-Stock Alerts</h2>
              <p className="text-xs text-zinc-400">Active items needing restock</p>
            </div>
            <Link
              to="/products"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] hover:text-[#E5C76B]"
            >
              Inventory <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {stats.lowStockProducts.length === 0 ? (
            <EmptyState
              title="Inventory healthy"
              description="All active jewellery products are above their low-stock thresholds."
            />
          ) : (
            <div className="space-y-2.5">
              {stats.lowStockProducts.slice(0, 6).map((prod) => (
                <div
                  key={prod.id}
                  className="flex items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-xs font-semibold text-white">{prod.name}</div>
                    <div className="text-[11px] text-zinc-400">
                      SKU: {prod.sku} • Min: {prod.low_stock_threshold}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      prod.available_stock <= 0
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {prod.available_stock} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
