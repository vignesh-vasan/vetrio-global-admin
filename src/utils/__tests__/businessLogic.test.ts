import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppInvoiceMessage,
  buildWhatsAppUrl,
  calculateOrderTotals,
  derivePaymentStatus,
  planStockTransition,
} from '../calculations';
import { formatIndianPhone, isValidIndianMobile, normalizeIndianDigits } from '../formatters';
import { getCodCollectAmount, sanitizeCode39Value } from '../pdfShippingLabel';
import {
  buildMetaCatalogCsvRows,
  buildProductWhatsAppShareUrl,
  buildWhatsAppCatalogBaseUrl,
  parseMetaCatalogCsv,
  parseWhatsAppSharedProductText,
} from '../whatsappCatalog';
import type { Order, Product } from '../../types/database';

describe('Order & Invoice Calculations', () => {
  it('computes multi-item subtotal, discount, delivery, tax, grand total, and gross profit accurately', () => {
    const res = calculateOrderTotals(
      [
        { product_id: 'p1', quantity: 2, unit_price: 499, cost_price: 145 }, // 998 rev, 290 cost
        { product_id: 'p2', quantity: 1, unit_price: 1499, cost_price: 520 }, // 1499 rev, 520 cost
      ],
      100, // discount
      60, // delivery
      43.15 // tax
    );

    expect(res.subtotal).toBe(2497);
    expect(res.discount).toBe(100);
    expect(res.deliveryCharges).toBe(60);
    expect(res.taxAmount).toBe(43.15);
    expect(res.totalAmount).toBe(2500.15);
    expect(res.totalCost).toBe(810);
    // Net product revenue = 2497 - 100 = 2397; gross profit = 2397 - 810 = 1587
    expect(res.estimatedGrossProfit).toBe(1587);
  });

  it('clamps grand total at zero when discount exceeds subtotal', () => {
    const res = calculateOrderTotals(
      [{ product_id: 'p1', quantity: 1, unit_price: 300, cost_price: 100 }],
      500,
      0,
      0
    );
    expect(res.totalAmount).toBe(0);
    expect(res.estimatedGrossProfit).toBe(-100);
  });

  it('derives payment status accurately across unpaid, partial, paid, and refunded states', () => {
    expect(derivePaymentStatus(1500, 0)).toBe('Unpaid');
    expect(derivePaymentStatus(1500, 500)).toBe('Partially Paid');
    expect(derivePaymentStatus(1500, 1500)).toBe('Paid');
    expect(derivePaymentStatus(1500, 1800)).toBe('Paid');
    expect(derivePaymentStatus(1500, 0, 'Refunded')).toBe('Refunded');
  });
});

describe('Stock Transitions & Double Deduction Prevention', () => {
  const sampleItems = [
    { productId: 'p1', productName: 'Invisible Chain', currentStock: 10, quantity: 2 },
    { productId: 'p2', productName: 'Kundan Necklace', currentStock: 5, quantity: 1 },
  ];

  it('does not deduct stock when order is created as New', () => {
    const res = planStockTransition(false, 'New', sampleItems);
    expect(res.nextStockDeductedFlag).toBe(false);
    expect(res.deltas).toHaveLength(0);
  });

  it('deducts stock once when moving from New to Confirmed', () => {
    const res = planStockTransition(false, 'Confirmed', sampleItems);
    expect(res.nextStockDeductedFlag).toBe(true);
    expect(res.deltas).toEqual([
      { productId: 'p1', delta: -2, newStock: 8, movementType: 'sale' },
      { productId: 'p2', delta: -1, newStock: 4, movementType: 'sale' },
    ]);
  });

  it('prevents double stock deduction across Confirmed -> Packed -> Shipped -> Delivered', () => {
    const packed = planStockTransition(true, 'Packed', sampleItems);
    expect(packed.nextStockDeductedFlag).toBe(true);
    expect(packed.deltas).toHaveLength(0);

    const shipped = planStockTransition(true, 'Shipped', sampleItems);
    expect(shipped.nextStockDeductedFlag).toBe(true);
    expect(shipped.deltas).toHaveLength(0);

    const delivered = planStockTransition(true, 'Delivered', sampleItems);
    expect(delivered.nextStockDeductedFlag).toBe(true);
    expect(delivered.deltas).toHaveLength(0);
  });

  it('restores stock once when a committed order is Cancelled or Returned', () => {
    const cancelled = planStockTransition(true, 'Cancelled', sampleItems);
    expect(cancelled.nextStockDeductedFlag).toBe(false);
    expect(cancelled.deltas).toEqual([
      { productId: 'p1', delta: 2, newStock: 12, movementType: 'cancellation_restock' },
      { productId: 'p2', delta: 1, newStock: 6, movementType: 'cancellation_restock' },
    ]);

    const returned = planStockTransition(true, 'Returned', sampleItems);
    expect(returned.nextStockDeductedFlag).toBe(false);
    expect(returned.deltas[0].movementType).toBe('return');
  });

  it('blocks confirming an order when available stock is insufficient', () => {
    expect(() =>
      planStockTransition(false, 'Confirmed', [
        { productId: 'p1', productName: 'Invisible Chain', currentStock: 1, quantity: 3 },
      ])
    ).toThrow(/Insufficient stock/);
  });
});

describe('Indian Mobile Formatting & WhatsApp Invoice Sharing', () => {
  it('normalizes and validates Indian mobile numbers with +91', () => {
    expect(normalizeIndianDigits('9876543210')).toBe('919876543210');
    expect(normalizeIndianDigits('09876543210')).toBe('919876543210');
    expect(normalizeIndianDigits('+91 98765-43210')).toBe('919876543210');
    expect(formatIndianPhone('9876543210')).toBe('+91 98765 43210');
    expect(isValidIndianMobile('9876543210')).toBe(true);
    expect(isValidIndianMobile('12345')).toBe(false);
  });

  it('builds a wa.me URL with encoded invoice message', () => {
    const msg = buildWhatsAppInvoiceMessage({
      customerName: 'Ananya Sharma',
      invoiceNumber: 'VG-INV-001',
      orderNumber: 'VG001',
      totalAmount: 1958,
      paymentStatus: 'Paid',
      businessName: 'Vetrio Global',
    });

    expect(msg).toContain('Ananya Sharma');
    expect(msg).toContain('VG-INV-001');
    expect(msg).toContain('Paid');

    const url = buildWhatsAppUrl('9876543210', msg);
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  });
});

describe('Amazon-style Shipping Label Helpers', () => {
  const baseOrder: Order = {
    id: 'o1',
    business_id: 'b1',
    order_number: 'VG001',
    order_date: '2026-12-04T10:00:00Z',
    customer_id: 'c1',
    customer_name: 'Ananya Sharma',
    mobile_number: '+919876543210',
    whatsapp_number: '+919876543210',
    delivery_address: 'Bandra West, Mumbai',
    pin_code: '400050',
    subtotal: 1000,
    discount: 0,
    delivery_charges: 60,
    tax_amount: 0,
    total_amount: 1060,
    paid_amount: 0,
    payment_method: 'Cash on Delivery',
    payment_status: 'Unpaid',
    order_status: 'Packed',
    stock_deducted: true,
    courier_partner: 'Delhivery',
    tracking_number: 'DLV12345IN',
    notes: '',
    created_by: null,
    created_at: '2026-12-04T10:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
  };

  it('computes COD collect amount accurately for COD vs Prepaid orders', () => {
    expect(getCodCollectAmount(baseOrder)).toBe(1060);
    expect(
      getCodCollectAmount({ ...baseOrder, paid_amount: 300, payment_status: 'Partially Paid' })
    ).toBe(760);
    expect(getCodCollectAmount({ ...baseOrder, paid_amount: 1060, payment_status: 'Paid' })).toBe(
      0
    );
    expect(getCodCollectAmount({ ...baseOrder, payment_method: 'UPI' })).toBe(0);
  });

  it('sanitizes AWB / order codes for Code 39 barcodes', () => {
    expect(sanitizeCode39Value('dlv-123_in')).toBe('DLV-123IN');
    expect(sanitizeCode39Value('')).toBe('VG');
  });
});

describe('WhatsApp Business Catalog Integration', () => {
  const sampleBiz = {
    name: 'Vetrio Global',
    phone: '+91 81225 44415',
    wa_catalog_url: '',
  };

  const sampleProduct: Product = {
    id: 'prod-1',
    business_id: 'b1',
    name: 'Crystal Solitaire Invisible Chain',
    sku: 'VG-IC-001',
    category: 'invisible_chains',
    description: 'Minimalist nylon chain',
    image_url: 'https://cdn.example.com/chain.jpg',
    selling_price: 499,
    cost_price: 145,
    available_stock: 12,
    low_stock_threshold: 5,
    customisation_available: true,
    is_active: true,
    wa_catalog_listed: true,
    wa_catalog_item_url: 'https://wa.me/p/123456/918122544415',
    created_at: '2026-12-04T10:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
  };

  it('builds wa.me/c catalog base URL from phone or custom URL', () => {
    expect(buildWhatsAppCatalogBaseUrl(sampleBiz)).toBe('https://wa.me/c/918122544415');
    expect(
      buildWhatsAppCatalogBaseUrl({ ...sampleBiz, wa_catalog_url: 'https://wa.me/c/919999988888' })
    ).toBe('https://wa.me/c/919999988888');
  });

  it('builds Meta Commerce Manager CSV rows reflecting real-time stock status', () => {
    const outOfStock: Product = { ...sampleProduct, id: 'prod-2', sku: 'VG-IC-002', available_stock: 0 };
    const archived: Product = { ...sampleProduct, id: 'prod-3', sku: 'VG-IC-003', is_active: false };
    const rows = buildMetaCatalogCsvRows([sampleProduct, outOfStock, archived], sampleBiz);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: 'VG-IC-001',
      availability: 'in stock',
      price: '499.00 INR',
      brand: 'Vetrio Global',
      inventory: 12,
    });
    expect(rows[1].availability).toBe('out of stock');
  });

  it('builds a WhatsApp product share URL with price and catalog item link', () => {
    const shareUrl = buildProductWhatsAppShareUrl(sampleProduct, sampleBiz);
    expect(shareUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const decoded = decodeURIComponent(shareUrl.split('text=')[1]);
    expect(decoded).toContain('Crystal Solitaire Invisible Chain');
    expect(decoded).toContain('VG-IC-001');
    expect(decoded).toContain('https://wa.me/p/123456/918122544415');
  });

  it('parses imported Meta/WhatsApp catalog CSV rows cleanly', () => {
    const csv = [
      'id,title,description,availability,price,image_link,link,inventory',
      'VG-NK-101,"Kundan Choker Necklace","Bridal pearl choker",in stock,1499.00 INR,https://img.test/nk.jpg,https://wa.me/p/999/918122544415,8',
      'VG-ER-102,"Jhumka Studs","Antique gold",out of stock,599.00 INR,,,0',
    ].join('\n');

    const parsed = parseMetaCatalogCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      sku: 'VG-NK-101',
      name: 'Kundan Choker Necklace',
      category: 'necklaces',
      selling_price: 1499,
      available_stock: 8,
    });
    expect(parsed[1]).toMatchObject({
      sku: 'VG-ER-102',
      category: 'earrings',
      selling_price: 599,
      available_stock: 0,
    });
  });

  it('parses copied WhatsApp Business catalog share text', () => {
    const raw = [
      '*Kundan Pearl Layered Necklace*',
      '₹1,499.00',
      'Traditional gold-plated Kundan choker',
      'https://wa.me/p/778899/918122544415',
    ].join('\n');

    const parsed = parseWhatsAppSharedProductText(raw);
    expect(parsed.name).toBe('Kundan Pearl Layered Necklace');
    expect(parsed.selling_price).toBe(1499);
    expect(parsed.description).toBe('Traditional gold-plated Kundan choker');
    expect(parsed.wa_catalog_item_url).toBe('https://wa.me/p/778899/918122544415');
    expect(parsed.category).toBe('necklaces');
  });
});
