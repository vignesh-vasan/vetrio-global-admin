import { useMemo, useState } from 'react';
import { Download, IndianRupee, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { exportToCSV, formatDateIST, formatINR, getISTDateInputValue } from '../utils/formatters';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { PaymentStatusBadge } from '../components/ui/Badges';

type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'custom';

export function ReportsPage() {
  const { orders, expenses, payments, isLoading, error, reloadWorkspace } = useWorkspace();

  const todayIST = getISTDateInputValue();
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 30 * 86400000);
    return getISTDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState(todayIST);

  const dateBounds = useMemo(() => {
    if (period === 'daily') return { start: todayIST, end: todayIST };
    if (period === 'weekly') {
      const start = getISTDateInputValue(new Date(Date.now() - 6 * 86400000));
      return { start, end: todayIST };
    }
    if (period === 'monthly') {
      return { start: `${todayIST.slice(0, 7)}-01`, end: todayIST };
    }
    return { start: customStart, end: customEnd };
  }, [period, todayIST, customStart, customEnd]);

  const scopedOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.order_status === 'Cancelled' || o.order_status === 'Returned') return false;
      const day = getISTDateInputValue(o.order_date);
      if (dateBounds.start && day < dateBounds.start) return false;
      if (dateBounds.end && day > dateBounds.end) return false;
      return true;
    });
  }, [orders, dateBounds]);

  const scopedExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (dateBounds.start && e.expense_date < dateBounds.start) return false;
      if (dateBounds.end && e.expense_date > dateBounds.end) return false;
      return true;
    });
  }, [expenses, dateBounds]);

  const scopedPayments = useMemo(() => {
    return payments.filter((p) => {
      const day = getISTDateInputValue(p.payment_date);
      if (dateBounds.start && day < dateBounds.start) return false;
      if (dateBounds.end && day > dateBounds.end) return false;
      return true;
    });
  }, [payments, dateBounds]);

  const financials = useMemo(() => {
    let billedSales = 0;
    let netProductRevenue = 0;
    let deliveryCollected = 0;
    let taxCollected = 0;
    let cogs = 0;

    for (const o of scopedOrders) {
      billedSales += o.total_amount;
      netProductRevenue += Math.max(o.subtotal - o.discount, 0);
      deliveryCollected += o.delivery_charges;
      taxCollected += o.tax_amount;
      for (const item of o.items || []) {
        cogs += item.cost_price * item.quantity;
      }
    }

    const grossProfit = netProductRevenue - cogs;
    const shippingExpenses = scopedExpenses
      .filter((e) => e.category === 'Shipping')
      .reduce((s, e) => s + e.amount, 0);
    const otherExpenses = scopedExpenses
      .filter((e) => e.category !== 'Shipping')
      .reduce((s, e) => s + e.amount, 0);
    const totalExpenses = shippingExpenses + otherExpenses;

    // Net Profit = (Gross Profit + Delivery Charges Collected) - Total Recorded Expenses
    // Note: Tax collected is pass-through and never treated as profit.
    const netProfit = grossProfit + deliveryCollected - totalExpenses;

    const collectedPayments = scopedPayments
      .filter((p) => !p.is_refund)
      .reduce((s, p) => s + p.amount, 0);
    const refundedPayments = scopedPayments
      .filter((p) => p.is_refund)
      .reduce((s, p) => s + p.amount, 0);
    const netCollected = collectedPayments - refundedPayments;

    const outstandingOrders = orders.filter(
      (o) =>
        o.order_status !== 'Cancelled' &&
        o.order_status !== 'Returned' &&
        o.payment_status !== 'Paid' &&
        o.payment_status !== 'Refunded' &&
        o.total_amount - o.paid_amount > 0
    );
    const totalOutstanding = outstandingOrders.reduce(
      (s, o) => s + Math.max(o.total_amount - o.paid_amount, 0),
      0
    );

    return {
      billedSales,
      netProductRevenue,
      deliveryCollected,
      taxCollected,
      cogs,
      grossProfit,
      shippingExpenses,
      otherExpenses,
      totalExpenses,
      netProfit,
      netCollected,
      refundedPayments,
      outstandingOrders,
      totalOutstanding,
    };
  }, [scopedOrders, scopedExpenses, scopedPayments, orders]);

  const productPerformance = useMemo(() => {
    const map = new Map<
      string,
      {
        productName: string;
        sku: string;
        unitsSold: number;
        revenue: number;
        cogs: number;
        grossProfit: number;
      }
    >();

    for (const o of scopedOrders) {
      for (const item of o.items || []) {
        const key = item.product_id || `${item.product_name}-${item.sku}`;
        const prev = map.get(key) ?? {
          productName: item.product_name,
          sku: item.sku || '—',
          unitsSold: 0,
          revenue: 0,
          cogs: 0,
          grossProfit: 0,
        };
        const itemCost = item.cost_price * item.quantity;
        prev.unitsSold += item.quantity;
        prev.revenue += item.line_total;
        prev.cogs += itemCost;
        prev.grossProfit += item.line_total - itemCost;
        map.set(key, prev);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [scopedOrders]);

  const dailyBreakdownChart = useMemo(() => {
    const dayMap = new Map<string, { day: string; sales: number; expenses: number; profit: number }>();

    for (const o of scopedOrders) {
      const d = getISTDateInputValue(o.order_date);
      const row = dayMap.get(d) ?? { day: d, sales: 0, expenses: 0, profit: 0 };
      const cogs = (o.items || []).reduce((s, i) => s + i.cost_price * i.quantity, 0);
      row.sales += o.total_amount;
      row.profit += Math.max(o.subtotal - o.discount, 0) + o.delivery_charges - cogs;
      dayMap.set(d, row);
    }

    for (const e of scopedExpenses) {
      const row = dayMap.get(e.expense_date) ?? {
        day: e.expense_date,
        sales: 0,
        expenses: 0,
        profit: 0,
      };
      row.expenses += e.amount;
      row.profit -= e.amount;
      dayMap.set(e.expense_date, row);
    }

    return Array.from(dayMap.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((r) => ({ ...r, label: r.day.slice(5) }));
  }, [scopedOrders, scopedExpenses]);

  const handleExportSummaryCsv = () => {
    exportToCSV(`vetrio-sales-profit-${dateBounds.start}-to-${dateBounds.end}.csv`, [
      {
        PeriodStart: dateBounds.start,
        PeriodEnd: dateBounds.end,
        OrdersCount: scopedOrders.length,
        BilledSalesINR: financials.billedSales.toFixed(2),
        NetProductRevenueINR: financials.netProductRevenue.toFixed(2),
        RecordedCOGS_INR: financials.cogs.toFixed(2),
        EstimatedGrossProfitINR: financials.grossProfit.toFixed(2),
        ShippingExpensesINR: financials.shippingExpenses.toFixed(2),
        OtherExpensesINR: financials.otherExpenses.toFixed(2),
        EstimatedNetProfitINR: financials.netProfit.toFixed(2),
        NetPaymentsCollectedINR: financials.netCollected.toFixed(2),
      },
    ]);
  };

  const handleExportProductsCsv = () => {
    if (productPerformance.length === 0) return;
    exportToCSV(
      `vetrio-product-sales-${dateBounds.start}-to-${dateBounds.end}.csv`,
      productPerformance.map((p) => ({
        Product: p.productName,
        SKU: p.sku,
        UnitsSold: p.unitsSold,
        RevenueINR: p.revenue.toFixed(2),
        COGS_INR: p.cogs.toFixed(2),
        GrossProfitINR: p.grossProfit.toFixed(2),
      }))
    );
  };

  const handleExportOutstandingCsv = () => {
    if (financials.outstandingOrders.length === 0) return;
    exportToCSV(
      `vetrio-outstanding-payments-${todayIST}.csv`,
      financials.outstandingOrders.map((o) => ({
        OrderNumber: o.order_number,
        OrderDate: formatDateIST(o.order_date),
        Customer: o.customer_name,
        Phone: o.mobile_number,
        TotalINR: o.total_amount.toFixed(2),
        PaidINR: o.paid_amount.toFixed(2),
        BalanceDueINR: Math.max(o.total_amount - o.paid_amount, 0).toFixed(2),
        PaymentStatus: o.payment_status,
      }))
    );
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-6">
      {/* Period Selector & CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['daily', 'Daily (Today)'],
              ['weekly', 'Weekly (7 Days)'],
              ['monthly', 'Monthly (MTD)'],
              ['custom', 'Custom Range'],
            ] as Array<[ReportPeriod, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                period === key
                  ? 'bg-[#D4AF37] text-black'
                  : 'bg-[#171A22] text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}

          {period === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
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

        <button
          type="button"
          onClick={handleExportSummaryCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-3.5 py-2 text-xs font-semibold text-[#F5E7B2] hover:bg-[#D4AF37]/25"
        >
          <Download className="h-3.5 w-3.5" /> Export P&amp;L CSV
        </button>
      </div>

      {/* Profit & Loss Cards (Revenue != Profit clearly separated) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-[#12141A] p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Billed Sales</span>
            <IndianRupee className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {formatINR(financials.billedSales, true)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {scopedOrders.length} orders • Product rev: {formatINR(financials.netProductRevenue)}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-[#12141A] p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Estimated Gross Profit</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-400">
            {formatINR(financials.grossProfit, true)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Net product sales minus COGS ({formatINR(financials.cogs)})
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-[#12141A] p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Recorded Expenses</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-300">
            {formatINR(financials.totalExpenses, true)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Shipping: {formatINR(financials.shippingExpenses)} • Other:{' '}
            {formatINR(financials.otherExpenses)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#141720] p-5">
          <div className="flex items-center justify-between text-xs text-[#E5C76B]">
            <span>Estimated Net Profit</span>
            <TrendingUp className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              financials.netProfit >= 0 ? 'text-[#F5E7B2]' : 'text-rose-400'
            }`}
          >
            {formatINR(financials.netProfit, true)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            Gross profit + delivery ({formatINR(financials.deliveryCollected)}) − expenses
          </div>
        </div>
      </div>

      {/* Revenue vs Expenses vs Profit Chart + Payment Collection Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5 lg:col-span-2">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Daily Sales, Expenses &amp; Net Profit</h3>
            <p className="text-xs text-zinc-400">
              Range: {dateBounds.start} to {dateBounds.end}
            </p>
          </div>
          {dailyBreakdownChart.length === 0 ? (
            <EmptyState
              title="No activity in selected range"
              description="Adjust the date filter to view sales and expense trends."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyBreakdownChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222631" vertical={false} />
                  <XAxis dataKey="label" stroke="#71717a" fontSize={11} />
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
                    formatter={(value: number, name: string) => [
                      formatINR(value, true),
                      name === 'sales' ? 'Sales' : name === 'expenses' ? 'Expenses' : 'Est. Profit',
                    ]}
                  />
                  <Bar dataKey="sales" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" fill="#fb7185" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" fill="#34d399" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5">
          <h3 className="text-sm font-semibold text-white">Payment Collection Report</h3>
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-zinc-800 bg-[#161922] p-3.5">
              <div className="text-zinc-400">Net Collected in Period</div>
              <div className="mt-1 text-xl font-bold text-emerald-400">
                {formatINR(financials.netCollected, true)}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                {scopedPayments.length} payment transaction(s)
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#161922] p-3.5">
              <div className="text-zinc-400">Refunds Issued in Period</div>
              <div className="mt-1 text-lg font-semibold text-rose-300">
                {formatINR(financials.refundedPayments, true)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
              <div className="text-amber-200">Total Outstanding Receivables (All Orders)</div>
              <div className="mt-1 text-xl font-bold text-amber-300">
                {formatINR(financials.totalOutstanding, true)}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400">
                Across {financials.outstandingOrders.length} unpaid / partially paid order(s)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Product-Wise Sales & Best Sellers */}
      <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Product-Wise Sales &amp; Best-Selling Products
            </h3>
            <p className="text-xs text-zinc-400">Ranked by gross revenue in selected period</p>
          </div>
          <button
            type="button"
            disabled={productPerformance.length === 0}
            onClick={handleExportProductsCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        {productPerformance.length === 0 ? (
          <EmptyState
            title="No product sales in period"
            description="Orders recorded in this period will populate product performance metrics."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="pb-3 font-medium">Product</th>
                  <th className="pb-3 font-medium">SKU</th>
                  <th className="pb-3 text-center font-medium">Units Sold</th>
                  <th className="pb-3 text-right font-medium">Revenue</th>
                  <th className="pb-3 text-right font-medium">Recorded COGS</th>
                  <th className="pb-3 text-right font-medium">Est. Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {productPerformance.map((p) => (
                  <tr key={`${p.productName}-${p.sku}`} className="hover:bg-white/[0.02]">
                    <td className="py-3 font-medium text-white">{p.productName}</td>
                    <td className="py-3 font-mono text-zinc-400">{p.sku}</td>
                    <td className="py-3 text-center font-semibold text-[#E5C76B]">
                      {p.unitsSold}
                    </td>
                    <td className="py-3 text-right text-white">{formatINR(p.revenue, true)}</td>
                    <td className="py-3 text-right text-zinc-400">{formatINR(p.cogs, true)}</td>
                    <td className="py-3 text-right font-semibold text-emerald-400">
                      {formatINR(p.grossProfit, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Outstanding Payment Report */}
      <div className="rounded-2xl border border-zinc-800/80 bg-[#12141A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Outstanding Payment Report</h3>
            <p className="text-xs text-zinc-400">Active orders with pending balance</p>
          </div>
          <button
            type="button"
            disabled={financials.outstandingOrders.length === 0}
            onClick={handleExportOutstandingCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        {financials.outstandingOrders.length === 0 ? (
          <EmptyState
            title="Zero outstanding balances"
            description="All active orders are fully paid."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="pb-3 font-medium">Order #</th>
                  <th className="pb-3 font-medium">Date</th>
                  <th className="pb-3 font-medium">Customer</th>
                  <th className="pb-3 text-right font-medium">Order Total</th>
                  <th className="pb-3 text-right font-medium">Paid</th>
                  <th className="pb-3 text-right font-medium">Balance Due</th>
                  <th className="pb-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {financials.outstandingOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 font-semibold text-[#E5C76B]">{o.order_number}</td>
                    <td className="py-3 text-zinc-400">{formatDateIST(o.order_date)}</td>
                    <td className="py-3 text-white">{o.customer_name}</td>
                    <td className="py-3 text-right text-zinc-300">
                      {formatINR(o.total_amount, true)}
                    </td>
                    <td className="py-3 text-right text-emerald-400">
                      {formatINR(o.paid_amount, true)}
                    </td>
                    <td className="py-3 text-right font-bold text-amber-300">
                      {formatINR(Math.max(o.total_amount - o.paid_amount, 0), true)}
                    </td>
                    <td className="py-3 text-right">
                      <PaymentStatusBadge status={o.payment_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
