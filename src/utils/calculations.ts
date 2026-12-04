import type { OrderStatus, PaymentStatus } from '../types/database';
import { formatINR, normalizeIndianDigits } from './formatters';

export interface LineCalculationInput {
  product_id: string;
  product_name?: string;
  quantity: number;
  unit_price: number;
  cost_price?: number;
}

export interface OrderTotalsResult {
  subtotal: number;
  discount: number;
  deliveryCharges: number;
  taxAmount: number;
  totalAmount: number;
  totalCost: number;
  estimatedGrossProfit: number;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateOrderTotals(
  items: LineCalculationInput[],
  discount = 0,
  deliveryCharges = 0,
  taxAmount = 0
): OrderTotalsResult {
  const safeDiscount = Math.max(roundMoney(discount), 0);
  const safeDelivery = Math.max(roundMoney(deliveryCharges), 0);
  const safeTax = Math.max(roundMoney(taxAmount), 0);

  let subtotal = 0;
  let totalCost = 0;

  for (const item of items) {
    const qty = Math.max(Math.floor(item.quantity || 0), 0);
    const price = Math.max(roundMoney(item.unit_price || 0), 0);
    const cost = Math.max(roundMoney(item.cost_price || 0), 0);
    subtotal += roundMoney(qty * price);
    totalCost += roundMoney(qty * cost);
  }

  subtotal = roundMoney(subtotal);
  totalCost = roundMoney(totalCost);

  const totalAmount = Math.max(
    roundMoney(subtotal - safeDiscount + safeDelivery + safeTax),
    0
  );

  // Gross profit compares net product revenue (subtotal - discount) against product COGS.
  const netProductRevenue = Math.max(roundMoney(subtotal - safeDiscount), 0);
  const estimatedGrossProfit = roundMoney(netProductRevenue - totalCost);

  return {
    subtotal,
    discount: safeDiscount,
    deliveryCharges: safeDelivery,
    taxAmount: safeTax,
    totalAmount,
    totalCost,
    estimatedGrossProfit,
  };
}

export function derivePaymentStatus(
  totalAmount: number,
  paidAmount: number,
  currentStatus?: PaymentStatus
): PaymentStatus {
  if (currentStatus === 'Refunded' && paidAmount <= 0) {
    return 'Refunded';
  }
  const safePaid = Math.max(roundMoney(paidAmount), 0);
  const safeTotal = Math.max(roundMoney(totalAmount), 0);

  if (safePaid <= 0) {
    return currentStatus === 'Refunded' ? 'Refunded' : 'Unpaid';
  }
  if (safePaid >= safeTotal) {
    return 'Paid';
  }
  return 'Partially Paid';
}

const COMMITTED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Delivered',
]);

export function isStockCommittedStatus(status: OrderStatus): boolean {
  return COMMITTED_STATUSES.has(status);
}

export interface StockPlanItem {
  productId: string;
  productName: string;
  currentStock: number;
  quantity: number;
}

export interface StockTransitionResult {
  nextStockDeductedFlag: boolean;
  deltas: Array<{ productId: string; delta: number; newStock: number; movementType: 'sale' | 'return' | 'cancellation_restock' }>;
}

/**
 * Pure stock transition planner mirroring the PostgreSQL RPC logic:
 * - Prevents double deduction when transitioning between committed statuses.
 * - Rejects negative stock during order confirmation.
 * - Restores stock once when cancelled or returned.
 */
export function planStockTransition(
  previouslyDeducted: boolean,
  newStatus: OrderStatus,
  items: StockPlanItem[]
): StockTransitionResult {
  const shouldCommit = isStockCommittedStatus(newStatus);
  const deltas: StockTransitionResult['deltas'] = [];

  if (shouldCommit && !previouslyDeducted) {
    for (const item of items) {
      if (item.currentStock < item.quantity) {
        throw new Error(
          `Insufficient stock for ${item.productName} (available: ${item.currentStock}, required: ${item.quantity})`
        );
      }
      deltas.push({
        productId: item.productId,
        delta: -item.quantity,
        newStock: item.currentStock - item.quantity,
        movementType: 'sale',
      });
    }
    return { nextStockDeductedFlag: true, deltas };
  }

  if (!shouldCommit && previouslyDeducted) {
    const movementType = newStatus === 'Returned' ? 'return' : 'cancellation_restock';
    for (const item of items) {
      deltas.push({
        productId: item.productId,
        delta: item.quantity,
        newStock: item.currentStock + item.quantity,
        movementType,
      });
    }
    return { nextStockDeductedFlag: false, deltas };
  }

  return { nextStockDeductedFlag: previouslyDeducted, deltas: [] };
}

export interface WhatsAppMessageParams {
  customerName: string;
  invoiceNumber: string;
  orderNumber?: string;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  businessName?: string;
}

export function buildWhatsAppInvoiceMessage(params: WhatsAppMessageParams): string {
  const brand = params.businessName || 'Vetrio Global';
  const orderRef = params.orderNumber ? ` (Order #${params.orderNumber})` : '';
  return [
    `Hello ${params.customerName},`,
    ``,
    `Thank you for shopping with *${brand}*!`,
    `Here are your invoice details:`,
    `• Invoice Number: *${params.invoiceNumber}*${orderRef}`,
    `• Total Amount: *${formatINR(params.totalAmount, true)}*`,
    `• Payment Status: *${params.paymentStatus}*`,
    ``,
    `Please find your invoice PDF attached separately (download and share the PDF file in this chat).`,
    `Let us know if you have any questions!`,
  ].join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const digits = normalizeIndianDigits(phone);
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
