import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  ORDER_STATUS_LIST,
  PAYMENT_METHOD_LIST,
  type Order,
  type OrderFormPayload,
  type OrderItemInput,
  type OrderStatus,
  type PaymentMethod,
  type Product,
} from '../../types/database';
import { calculateOrderTotals, isStockCommittedStatus } from '../../utils/calculations';
import { formatINR, getISTDateInputValue, isValidIndianMobile } from '../../utils/formatters';
import { Modal } from '../ui/Modal';

interface OrderFormModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  editingOrder?: Order | null;
  defaultTaxRate?: number;
  onSubmit: (payload: OrderFormPayload) => Promise<void>;
}

interface DraftLine extends OrderItemInput {
  key: string;
}

export function OrderFormModal({
  open,
  onClose,
  products,
  editingOrder,
  defaultTaxRate = 0,
  onSubmit,
}: OrderFormModalProps) {
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products]);

  const [orderDate, setOrderDate] = useState(getISTDateInputValue());
  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [discount, setDiscount] = useState(0);
  const [deliveryCharges, setDeliveryCharges] = useState(0);
  const [taxAmount, setTaxAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paidAmount, setPaidAmount] = useState(0);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('New');
  const [courierPartner, setCourierPartner] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingOrder) {
      setOrderDate(getISTDateInputValue(editingOrder.order_date));
      setCustomerName(editingOrder.customer_name);
      setMobileNumber(editingOrder.mobile_number);
      setWhatsappNumber(editingOrder.whatsapp_number);
      setDeliveryAddress(editingOrder.delivery_address);
      setPinCode(editingOrder.pin_code);
      setDiscount(editingOrder.discount);
      setDeliveryCharges(editingOrder.delivery_charges);
      setTaxAmount(editingOrder.tax_amount);
      setPaymentMethod(editingOrder.payment_method);
      setPaidAmount(editingOrder.paid_amount);
      setOrderStatus(editingOrder.order_status);
      setCourierPartner(editingOrder.courier_partner);
      setTrackingNumber(editingOrder.tracking_number);
      setNotes(editingOrder.notes);
      setLines(
        (editingOrder.items || []).map((item, idx) => ({
          key: `${item.id}-${idx}`,
          product_id: item.product_id || '',
          quantity: item.quantity,
          unit_price: item.unit_price,
          customisation_notes: item.customisation_notes || '',
        }))
      );
    } else {
      const first = activeProducts[0];
      setOrderDate(getISTDateInputValue());
      setCustomerName('');
      setMobileNumber('');
      setWhatsappNumber('');
      setDeliveryAddress('');
      setPinCode('');
      setDiscount(0);
      setDeliveryCharges(0);
      setTaxAmount(0);
      setPaymentMethod('UPI');
      setPaidAmount(0);
      setOrderStatus('New');
      setCourierPartner('');
      setTrackingNumber('');
      setNotes('');
      setLines(
        first
          ? [
              {
                key: `line-${Date.now()}`,
                product_id: first.id,
                quantity: 1,
                unit_price: first.selling_price,
                customisation_notes: '',
              },
            ]
          : []
      );
    }
  }, [open, editingOrder, activeProducts]);

  const totals = useMemo(() => {
    return calculateOrderTotals(
      lines.map((l) => {
        const prod = products.find((p) => p.id === l.product_id);
        return {
          product_id: l.product_id,
          quantity: l.quantity,
          unit_price: l.unit_price,
          cost_price: prod?.cost_price ?? 0,
        };
      }),
      discount,
      deliveryCharges,
      taxAmount
    );
  }, [lines, products, discount, deliveryCharges, taxAmount]);

  const applyDefaultTax = () => {
    if (defaultTaxRate <= 0) return;
    const taxable = Math.max(totals.subtotal - discount, 0);
    setTaxAmount(Math.round(taxable * (defaultTaxRate / 100) * 100) / 100);
  };

  const addLine = () => {
    const first = activeProducts[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${Math.random()}`,
        product_id: first.id,
        quantity: 1,
        unit_price: first.selling_price,
        customisation_notes: '',
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, ...patch };
        if (patch.product_id && patch.product_id !== line.product_id) {
          const prod = products.find((p) => p.id === patch.product_id);
          if (prod) next.unit_price = prod.selling_price;
        }
        return next;
      })
    );
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError('Customer name is required.');
      return;
    }
    if (!isValidIndianMobile(mobileNumber)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!deliveryAddress.trim()) {
      setError('Full delivery address is required.');
      return;
    }
    if (pinCode.trim() && !/^\d{6}$/.test(pinCode.trim())) {
      setError('Indian PIN code must be 6 digits.');
      return;
    }
    if (lines.length === 0 || lines.some((l) => !l.product_id || l.quantity <= 0)) {
      setError('Add at least one valid product with quantity >= 1.');
      return;
    }

    // Check stock locally before submitting when status commits stock
    if (isStockCommittedStatus(orderStatus)) {
      const requestedByProduct = new Map<string, number>();
      for (const l of lines) {
        requestedByProduct.set(
          l.product_id,
          (requestedByProduct.get(l.product_id) ?? 0) + l.quantity
        );
      }
      for (const [pid, reqQty] of requestedByProduct.entries()) {
        const prod = products.find((p) => p.id === pid);
        const alreadyHeld =
          editingOrder?.stock_deducted
            ? (editingOrder.items || [])
                .filter((i) => i.product_id === pid)
                .reduce((s, i) => s + i.quantity, 0)
            : 0;
        const availableWithHeld = (prod?.available_stock ?? 0) + alreadyHeld;
        if (prod && availableWithHeld < reqQty) {
          setError(
            `Insufficient stock for ${prod.name}. Available: ${availableWithHeld}, requested: ${reqQty}.`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      await onSubmit({
        order_date: new Date(`${orderDate}T12:00:00+05:30`).toISOString(),
        customer_name: customerName.trim(),
        mobile_number: mobileNumber.trim(),
        whatsapp_number: (whatsappNumber || mobileNumber).trim(),
        delivery_address: deliveryAddress.trim(),
        pin_code: pinCode.trim(),
        discount,
        delivery_charges: deliveryCharges,
        tax_amount: taxAmount,
        payment_method: paymentMethod,
        paid_amount: paidAmount,
        order_status: orderStatus,
        courier_partner: courierPartner.trim(),
        tracking_number: trackingNumber.trim(),
        notes: notes.trim(),
        items: lines.map((l) => ({
          product_id: l.product_id,
          quantity: l.quantity,
          unit_price: l.unit_price,
          customisation_notes: l.customisation_notes || '',
        })),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingOrder ? `Edit Order ${editingOrder.order_number}` : 'New WhatsApp / Direct Order'}
      subtitle="Totals and stock allocation are calculated automatically"
      size="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Customer & Delivery Section */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-zinc-300">Customer Name *</label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Ananya Sharma"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Mobile Number (+91) *
            </label>
            <input
              type="text"
              required
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="9876543210"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">WhatsApp Number</label>
            <input
              type="text"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="Same as mobile if blank"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Full Delivery Address *
            </label>
            <input
              type="text"
              required
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Flat/House No, Street, Landmark, City, State"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">PIN Code</label>
            <input
              type="text"
              maxLength={6}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
              placeholder="400001"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Multi-Product Lines */}
        <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#151821] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-[#E5C76B] uppercase">
              Order Items
            </h3>
            <button
              type="button"
              onClick={addLine}
              disabled={activeProducts.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-semibold text-[#F5E7B2] hover:bg-[#D4AF37]/25 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add Product
            </button>
          </div>

          {activeProducts.length === 0 ? (
            <p className="text-xs text-amber-300">
              No active products available. Add a product in Products &amp; Stock first.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lines.map((line) => {
                const selectedProd = products.find((p) => p.id === line.product_id);
                return (
                  <div
                    key={line.key}
                    className="grid gap-2.5 rounded-xl border border-zinc-800 bg-[#0F1117] p-3 md:grid-cols-12 md:items-center"
                  >
                    <div className="md:col-span-5">
                      <label className="mb-1 block text-[11px] text-zinc-400">Product</label>
                      <select
                        value={line.product_id}
                        onChange={(e) => updateLine(line.key, { product_id: e.target.value })}
                        className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku}) — Stock: {p.available_stock}
                          </option>
                        ))}
                      </select>
                      {selectedProd?.customisation_available && (
                        <input
                          type="text"
                          value={line.customisation_notes || ''}
                          onChange={(e) =>
                            updateLine(line.key, { customisation_notes: e.target.value })
                          }
                          placeholder="Customisation note (e.g. chain length, engraving)"
                          className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0B0C0F] px-2.5 py-1.5 text-[11px] text-zinc-200 focus:border-[#D4AF37] focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1 block text-[11px] text-zinc-400">Qty</label>
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, { quantity: Math.max(1, Number(e.target.value)) })
                        }
                        className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1 block text-[11px] text-zinc-400">Unit Price (₹)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unit_price}
                        onChange={(e) =>
                          updateLine(line.key, { unit_price: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-2 md:text-right">
                      <div className="text-[11px] text-zinc-400">Line Total</div>
                      <div className="mt-1 text-sm font-semibold text-white">
                        {formatINR(line.quantity * line.unit_price, true)}
                      </div>
                    </div>

                    <div className="flex justify-end md:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeLine(line.key)}
                        disabled={lines.length === 1}
                        className="rounded-lg p-2 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pricing, Payment, Status & Courier */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid grid-cols-2 gap-3 lg:col-span-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Order Date</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Order Status</label>
              <select
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {ORDER_STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Discount (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Delivery Charges (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={deliveryCharges}
                onChange={(e) => setDeliveryCharges(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">Tax Amount (₹)</label>
                {defaultTaxRate > 0 && (
                  <button
                    type="button"
                    onClick={applyDefaultTax}
                    className="text-[11px] text-[#D4AF37] hover:underline"
                  >
                    Apply {defaultTaxRate}%
                  </button>
                )}
              </div>
              <input
                type="number"
                min={0}
                step="0.01"
                value={taxAmount}
                onChange={(e) => setTaxAmount(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {PAYMENT_METHOD_LIST.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {!editingOrder && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-300">Amount Received (₹)</label>
                  <button
                    type="button"
                    onClick={() => setPaidAmount(totals.totalAmount)}
                    className="text-[11px] text-[#D4AF37] hover:underline"
                  >
                    Full Paid
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Courier Partner
              </label>
              <input
                type="text"
                value={courierPartner}
                onChange={(e) => setCourierPartner(e.target.value)}
                placeholder="Delhivery / BlueDart / DTDC"
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Tracking Number
              </label>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="AWB / Tracking ID"
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">Order Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="WhatsApp instructions, gift wrap, dispatch notes..."
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {/* Summary Box */}
          <div className="flex flex-col justify-between rounded-xl border border-[#D4AF37]/30 bg-[#151821] p-4">
            <div className="space-y-2 text-xs">
              <div className="font-semibold tracking-wider text-[#E5C76B] uppercase">
                Order Summary
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Subtotal</span>
                <span>{formatINR(totals.subtotal, true)}</span>
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Discount</span>
                <span>- {formatINR(totals.discount, true)}</span>
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Delivery</span>
                <span>{formatINR(totals.deliveryCharges, true)}</span>
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Tax</span>
                <span>{formatINR(totals.taxAmount, true)}</span>
              </div>
              <div className="flex justify-between border-t border-zinc-700 pt-2 text-base font-bold text-white">
                <span>Grand Total</span>
                <span className="text-[#E5C76B]">{formatINR(totals.totalAmount, true)}</span>
              </div>
              <div className="flex justify-between pt-1 text-[11px] text-zinc-400">
                <span>Est. Gross Profit (excl. delivery/tax)</span>
                <span className="text-emerald-400">
                  {formatINR(totals.estimatedGrossProfit, true)}
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-zinc-800 bg-[#0B0C0F] p-2.5 text-[11px] text-zinc-400">
              {isStockCommittedStatus(orderStatus)
                ? 'Stock will be reserved/deducted upon saving this status.'
                : 'Stock is not deducted while order is New, Cancelled, or Returned.'}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || activeProducts.length === 0}
            className="rounded-lg bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
          >
            {saving ? 'Saving...' : editingOrder ? 'Save Changes' : 'Create Order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
