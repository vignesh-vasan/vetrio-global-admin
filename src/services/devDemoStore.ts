import type {
  Business,
  BusinessInvitation,
  BusinessMember,
  Customer,
  Expense,
  Invoice,
  Order,
  OrderFormPayload,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  Product,
  Profile,
  StockMovement,
  StockMovementType,
} from '../types/database';
import {
  calculateOrderTotals,
  derivePaymentStatus,
  isStockCommittedStatus,
  planStockTransition,
} from '../utils/calculations';

// Strictly in-memory development-only sandbox store (never persisted to localStorage,
// and never activated in production or when Supabase credentials are configured).
const BIZ_ID = '00000000-0000-0000-0000-000000000001';
const OWNER_ID = '00000000-0000-0000-0000-000000000101';

const nowIso = () => new Date().toISOString();
const daysAgoIso = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const daysAgoDate = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

function makeUuid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `dev-${Math.random().toString(36).slice(2, 11)}`;
}

interface DevDemoState {
  business: Business;
  profile: Profile;
  members: BusinessMember[];
  invitations: BusinessInvitation[];
  customers: Customer[];
  products: Product[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  stockMovements: StockMovement[];
}

function createInitialState(): DevDemoState {
  const prod1: Product = {
    id: '10000000-0000-0000-0000-000000000001',
    business_id: BIZ_ID,
    name: 'Crystal Solitaire Invisible Chain',
    sku: 'VG-IC-001',
    category: 'invisible_chains',
    description: 'Minimalist transparent nylon invisible chain with AAA CZ solitaire pendant.',
    image_url: '',
    selling_price: 499,
    cost_price: 145,
    available_stock: 42,
    low_stock_threshold: 8,
    customisation_available: true,
    is_active: true,
    created_at: daysAgoIso(30),
    updated_at: daysAgoIso(2),
  };
  const prod2: Product = {
    id: '10000000-0000-0000-0000-000000000002',
    business_id: BIZ_ID,
    name: 'Kundan Pearl Layered Necklace',
    sku: 'VG-NK-002',
    category: 'necklaces',
    description: 'Gold-plated Kundan choker set with freshwater pearl drops.',
    image_url: '',
    selling_price: 1499,
    cost_price: 520,
    available_stock: 14,
    low_stock_threshold: 5,
    customisation_available: true,
    is_active: true,
    created_at: daysAgoIso(25),
    updated_at: daysAgoIso(1),
  };
  const prod3: Product = {
    id: '10000000-0000-0000-0000-000000000003',
    business_id: BIZ_ID,
    name: 'Chandbali Jhumka Earrings',
    sku: 'VG-ER-003',
    category: 'earrings',
    description: 'Antique gold finish Chandbali jhumkas with pearl droplets.',
    image_url: '',
    selling_price: 699,
    cost_price: 210,
    available_stock: 4,
    low_stock_threshold: 6,
    customisation_available: false,
    is_active: true,
    created_at: daysAgoIso(20),
    updated_at: daysAgoIso(1),
  };
  const prod4: Product = {
    id: '10000000-0000-0000-0000-000000000004',
    business_id: BIZ_ID,
    name: 'Evil Eye Sterling Anklet Pair',
    sku: 'VG-AK-004',
    category: 'anklets',
    description: 'Delicate chain anklet pair with Turkish evil eye charm.',
    image_url: '',
    selling_price: 549,
    cost_price: 165,
    available_stock: 25,
    low_stock_threshold: 5,
    customisation_available: false,
    is_active: true,
    created_at: daysAgoIso(18),
    updated_at: daysAgoIso(3),
  };
  const prod5: Product = {
    id: '10000000-0000-0000-0000-000000000005',
    business_id: BIZ_ID,
    name: 'Rose Gold Tennis Cuff Bracelet',
    sku: 'VG-BR-005',
    category: 'bracelets',
    description: 'Anti-tarnish rose gold plated bracelet with zircon stones.',
    image_url: '',
    selling_price: 799,
    cost_price: 260,
    available_stock: 19,
    low_stock_threshold: 5,
    customisation_available: true,
    is_active: true,
    created_at: daysAgoIso(15),
    updated_at: daysAgoIso(2),
  };

  const cust1: Customer = {
    id: '20000000-0000-0000-0000-000000000001',
    business_id: BIZ_ID,
    name: 'Ananya Sharma',
    phone: '+919820112233',
    whatsapp_number: '+919820112233',
    address: '402 Sea Breeze Apartments, Bandra West, Mumbai, Maharashtra',
    pin_code: '400050',
    email: '',
    notes: 'Prefers 16-inch invisible chain length',
    created_at: daysAgoIso(12),
    updated_at: daysAgoIso(1),
  };
  const cust2: Customer = {
    id: '20000000-0000-0000-0000-000000000002',
    business_id: BIZ_ID,
    name: 'Priya Nair',
    phone: '+919845098765',
    whatsapp_number: '+919845098765',
    address: '18 Indiranagar 100 Feet Road, Bengaluru, Karnataka',
    pin_code: '560038',
    email: '',
    notes: 'Repeat WhatsApp buyer',
    created_at: daysAgoIso(8),
    updated_at: daysAgoIso(1),
  };

  const order1Id = '30000000-0000-0000-0000-000000000001';
  const order2Id = '30000000-0000-0000-0000-000000000002';

  const order1: Order = {
    id: order1Id,
    business_id: BIZ_ID,
    order_number: 'VG001',
    order_date: daysAgoIso(4),
    customer_id: cust1.id,
    customer_name: cust1.name,
    mobile_number: cust1.phone,
    whatsapp_number: cust1.whatsapp_number,
    delivery_address: cust1.address,
    pin_code: cust1.pin_code,
    subtotal: 1998,
    discount: 100,
    delivery_charges: 60,
    tax_amount: 0,
    total_amount: 1958,
    paid_amount: 1958,
    payment_method: 'UPI',
    payment_status: 'Paid',
    order_status: 'Delivered',
    stock_deducted: true,
    courier_partner: 'Delhivery',
    tracking_number: 'DLV99281741IN',
    notes: 'Gift box requested on WhatsApp',
    created_by: OWNER_ID,
    created_at: daysAgoIso(4),
    updated_at: daysAgoIso(1),
    items: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order1Id,
        product_id: prod1.id,
        product_name: prod1.name,
        sku: prod1.sku,
        quantity: 1,
        unit_price: 499,
        cost_price: 145,
        line_total: 499,
        customisation_notes: '16 inch chain',
        created_at: daysAgoIso(4),
      },
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order1Id,
        product_id: prod2.id,
        product_name: prod2.name,
        sku: prod2.sku,
        quantity: 1,
        unit_price: 1499,
        cost_price: 520,
        line_total: 1499,
        customisation_notes: '',
        created_at: daysAgoIso(4),
      },
    ],
  };

  const order2: Order = {
    id: order2Id,
    business_id: BIZ_ID,
    order_number: 'VG002',
    order_date: nowIso(),
    customer_id: cust2.id,
    customer_name: cust2.name,
    mobile_number: cust2.phone,
    whatsapp_number: cust2.whatsapp_number,
    delivery_address: cust2.address,
    pin_code: cust2.pin_code,
    subtotal: 1248,
    discount: 0,
    delivery_charges: 80,
    tax_amount: 0,
    total_amount: 1328,
    paid_amount: 500,
    payment_method: 'UPI',
    payment_status: 'Partially Paid',
    order_status: 'Packed',
    stock_deducted: true,
    courier_partner: 'BlueDart',
    tracking_number: 'BD44218890',
    notes: 'Advance Rs 500 via GPay, balance before dispatch',
    created_by: OWNER_ID,
    created_at: nowIso(),
    updated_at: nowIso(),
    items: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order2Id,
        product_id: prod3.id,
        product_name: prod3.name,
        sku: prod3.sku,
        quantity: 1,
        unit_price: 699,
        cost_price: 210,
        line_total: 699,
        customisation_notes: '',
        created_at: nowIso(),
      },
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order2Id,
        product_id: prod4.id,
        product_name: prod4.name,
        sku: prod4.sku,
        quantity: 1,
        unit_price: 549,
        cost_price: 165,
        line_total: 549,
        customisation_notes: '',
        created_at: nowIso(),
      },
    ],
  };

  const inv1: Invoice = {
    id: '40000000-0000-0000-0000-000000000001',
    business_id: BIZ_ID,
    order_id: order1Id,
    invoice_number: 'VG-INV-001',
    invoice_date: daysAgoIso(4),
    customer_name: order1.customer_name,
    customer_phone: order1.mobile_number,
    billing_address: order1.delivery_address,
    shipping_address: order1.delivery_address,
    pin_code: order1.pin_code,
    subtotal: order1.subtotal,
    discount: order1.discount,
    delivery_charges: order1.delivery_charges,
    tax_amount: order1.tax_amount,
    grand_total: order1.total_amount,
    payment_status: order1.payment_status,
    gstin_snapshot: '',
    terms_and_notes: 'Thank you for shopping with Vetrio Global! Keep jewellery dry and store in the provided pouch.',
    created_by: OWNER_ID,
    created_at: daysAgoIso(4),
    updated_at: daysAgoIso(4),
  };

  return {
    business: {
      id: BIZ_ID,
      name: 'Vetrio Global',
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      address: '2nd Floor, Zaveri Arcade, Mumbai, Maharashtra 400002',
      email: 'orders@vetrioglobal.in',
      phone: '+919800012345',
      gstin: '',
      logo_url: '',
      invoice_footer: 'Thank you for shopping with Vetrio Global! Keep jewellery dry and store in the provided pouch.',
      order_prefix: 'VG',
      order_seq: 2,
      invoice_prefix: 'VG-INV-',
      invoice_seq: 1,
      default_tax_rate: 0,
      created_at: daysAgoIso(30),
      updated_at: nowIso(),
    },
    profile: {
      id: OWNER_ID,
      full_name: 'Dev Owner (Demo)',
      email: 'owner@vetrioglobal.local',
      phone: '+919800012345',
      created_at: daysAgoIso(30),
      updated_at: nowIso(),
    },
    members: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        user_id: OWNER_ID,
        role: 'owner',
        status: 'active',
        invited_by: null,
        created_at: daysAgoIso(30),
        updated_at: nowIso(),
        profile: {
          id: OWNER_ID,
          full_name: 'Dev Owner (Demo)',
          email: 'owner@vetrioglobal.local',
          phone: '+919800012345',
          created_at: daysAgoIso(30),
          updated_at: nowIso(),
        },
      },
    ],
    invitations: [],
    customers: [cust1, cust2],
    products: [prod1, prod2, prod3, prod4, prod5],
    orders: [order2, order1],
    invoices: [inv1],
    payments: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order1Id,
        invoice_id: inv1.id,
        amount: 1958,
        payment_method: 'UPI',
        payment_date: daysAgoIso(4),
        reference_number: 'UPI41928374',
        notes: 'Full payment received',
        is_refund: false,
        recorded_by: OWNER_ID,
        created_at: daysAgoIso(4),
      },
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order2Id,
        invoice_id: null,
        amount: 500,
        payment_method: 'UPI',
        payment_date: nowIso(),
        reference_number: 'GPAY882190',
        notes: 'Advance token',
        is_refund: false,
        recorded_by: OWNER_ID,
        created_at: nowIso(),
      },
    ],
    expenses: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        expense_date: daysAgoDate(3),
        category: 'Packaging',
        amount: 1850,
        description: 'Velvet boxes & bubble mailers (200 pcs)',
        receipt_reference: 'PKG-101',
        created_by: OWNER_ID,
        created_at: daysAgoIso(3),
        updated_at: daysAgoIso(3),
      },
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        expense_date: daysAgoDate(1),
        category: 'Shipping',
        amount: 420,
        description: 'Delhivery & BlueDart dispatch batch',
        receipt_reference: 'SHP-204',
        created_by: OWNER_ID,
        created_at: daysAgoIso(1),
        updated_at: daysAgoIso(1),
      },
    ],
    stockMovements: [
      {
        id: makeUuid(),
        business_id: BIZ_ID,
        product_id: prod1.id,
        order_id: order1Id,
        movement_type: 'sale',
        quantity_change: -1,
        previous_stock: 43,
        new_stock: 42,
        reason: 'Order VG001 delivered',
        performed_by: OWNER_ID,
        created_at: daysAgoIso(4),
        product: { name: prod1.name, sku: prod1.sku },
      },
    ],
  };
}

let state: DevDemoState = createInitialState();

export const devDemoStore = {
  getState: () => state,

  reset: () => {
    state = createInitialState();
  },

  updateBusiness: (patch: Partial<Business>): Business => {
    state.business = { ...state.business, ...patch, updated_at: nowIso() };
    return state.business;
  },

  createProduct: (input: Omit<Product, 'id' | 'business_id' | 'created_at' | 'updated_at'>): Product => {
    const product: Product = {
      ...input,
      id: makeUuid(),
      business_id: BIZ_ID,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    state.products = [product, ...state.products];
    if (product.available_stock > 0) {
      state.stockMovements.unshift({
        id: makeUuid(),
        business_id: BIZ_ID,
        product_id: product.id,
        order_id: null,
        movement_type: 'purchase',
        quantity_change: product.available_stock,
        previous_stock: 0,
        new_stock: product.available_stock,
        reason: 'Initial opening stock',
        performed_by: OWNER_ID,
        created_at: nowIso(),
        product: { name: product.name, sku: product.sku },
      });
    }
    return product;
  },

  updateProduct: (id: string, patch: Partial<Product>): Product => {
    const idx = state.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found');
    state.products[idx] = { ...state.products[idx], ...patch, updated_at: nowIso() };
    return state.products[idx];
  },

  adjustStock: (
    productId: string,
    movementType: StockMovementType,
    quantityChange: number,
    reason: string,
    allowNegative: boolean
  ): Product => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Product not found');
    if (quantityChange === 0) throw new Error('Quantity change cannot be zero');
    if (!reason.trim()) throw new Error('Reason is required');
    const nextStock = prod.available_stock + quantityChange;
    if (nextStock < 0 && !allowNegative) {
      throw new Error(`Insufficient stock for ${prod.name} (available: ${prod.available_stock})`);
    }
    const prev = prod.available_stock;
    prod.available_stock = nextStock;
    prod.updated_at = nowIso();
    state.stockMovements.unshift({
      id: makeUuid(),
      business_id: BIZ_ID,
      product_id: prod.id,
      order_id: null,
      movement_type: movementType,
      quantity_change: quantityChange,
      previous_stock: prev,
      new_stock: nextStock,
      reason,
      performed_by: OWNER_ID,
      created_at: nowIso(),
      product: { name: prod.name, sku: prod.sku },
    });
    return { ...prod };
  },

  createOrder: (payload: OrderFormPayload): Order => {
    const orderId = makeUuid();
    state.business.order_seq += 1;
    const orderNumber = `${state.business.order_prefix}${String(state.business.order_seq).padStart(3, '0')}`;

    const itemModels: OrderItem[] = payload.items.map((item) => {
      const prod = state.products.find((p) => p.id === item.product_id);
      if (!prod) throw new Error('Selected product not found');
      return {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: orderId,
        product_id: prod.id,
        product_name: prod.name,
        sku: prod.sku,
        quantity: item.quantity,
        unit_price: item.unit_price,
        cost_price: prod.cost_price,
        line_total: Math.round(item.quantity * item.unit_price * 100) / 100,
        customisation_notes: item.customisation_notes || '',
        created_at: nowIso(),
      };
    });

    const totals = calculateOrderTotals(
      itemModels.map((i) => ({
        product_id: i.product_id || '',
        quantity: i.quantity,
        unit_price: i.unit_price,
        cost_price: i.cost_price,
      })),
      payload.discount,
      payload.delivery_charges,
      payload.tax_amount
    );

    const shouldDeduct = isStockCommittedStatus(payload.order_status);
    if (shouldDeduct) {
      for (const item of itemModels) {
        const prod = state.products.find((p) => p.id === item.product_id)!;
        if (prod.available_stock < item.quantity) {
          throw new Error(`Insufficient stock for ${prod.name} (available: ${prod.available_stock})`);
        }
      }
      for (const item of itemModels) {
        const prod = state.products.find((p) => p.id === item.product_id)!;
        const prev = prod.available_stock;
        prod.available_stock -= item.quantity;
        state.stockMovements.unshift({
          id: makeUuid(),
          business_id: BIZ_ID,
          product_id: prod.id,
          order_id: orderId,
          movement_type: 'sale',
          quantity_change: -item.quantity,
          previous_stock: prev,
          new_stock: prod.available_stock,
          reason: `Order ${orderNumber} ${payload.order_status}`,
          performed_by: OWNER_ID,
          created_at: nowIso(),
          product: { name: prod.name, sku: prod.sku },
        });
      }
    }

    let customer = state.customers.find((c) => c.phone === payload.mobile_number);
    if (!customer) {
      customer = {
        id: makeUuid(),
        business_id: BIZ_ID,
        name: payload.customer_name,
        phone: payload.mobile_number,
        whatsapp_number: payload.whatsapp_number || payload.mobile_number,
        address: payload.delivery_address,
        pin_code: payload.pin_code,
        email: '',
        notes: '',
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      state.customers.unshift(customer);
    }

    const paid = Math.max(payload.paid_amount || 0, 0);
    const paymentStatus = derivePaymentStatus(totals.totalAmount, paid);

    const order: Order = {
      id: orderId,
      business_id: BIZ_ID,
      order_number: orderNumber,
      order_date: payload.order_date || nowIso(),
      customer_id: customer.id,
      customer_name: payload.customer_name,
      mobile_number: payload.mobile_number,
      whatsapp_number: payload.whatsapp_number || payload.mobile_number,
      delivery_address: payload.delivery_address,
      pin_code: payload.pin_code,
      subtotal: totals.subtotal,
      discount: totals.discount,
      delivery_charges: totals.deliveryCharges,
      tax_amount: totals.taxAmount,
      total_amount: totals.totalAmount,
      paid_amount: paid,
      payment_method: payload.payment_method,
      payment_status: paymentStatus,
      order_status: payload.order_status,
      stock_deducted: shouldDeduct,
      courier_partner: payload.courier_partner,
      tracking_number: payload.tracking_number,
      notes: payload.notes,
      created_by: OWNER_ID,
      created_at: nowIso(),
      updated_at: nowIso(),
      items: itemModels,
    };

    state.orders.unshift(order);

    if (paid > 0) {
      state.payments.unshift({
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: orderId,
        invoice_id: null,
        amount: paid,
        payment_method: payload.payment_method,
        payment_date: order.order_date,
        reference_number: '',
        notes: 'Initial payment on order creation',
        is_refund: false,
        recorded_by: OWNER_ID,
        created_at: nowIso(),
      });
    }

    return order;
  },

  updateOrderStatus: (
    orderId: string,
    newStatus: OrderStatus,
    courierPartner?: string,
    trackingNumber?: string
  ): Order => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');
    const items = order.items || [];
    const plan = planStockTransition(
      order.stock_deducted,
      newStatus,
      items
        .filter((i) => i.product_id)
        .map((i) => {
          const prod = state.products.find((p) => p.id === i.product_id);
          return {
            productId: i.product_id!,
            productName: i.product_name,
            currentStock: prod ? prod.available_stock : 0,
            quantity: i.quantity,
          };
        })
    );

    for (const d of plan.deltas) {
      const prod = state.products.find((p) => p.id === d.productId);
      if (prod) {
        const prev = prod.available_stock;
        prod.available_stock = d.newStock;
        state.stockMovements.unshift({
          id: makeUuid(),
          business_id: BIZ_ID,
          product_id: prod.id,
          order_id: order.id,
          movement_type: d.movementType,
          quantity_change: d.delta,
          previous_stock: prev,
          new_stock: d.newStock,
          reason: `Order ${order.order_number} -> ${newStatus}`,
          performed_by: OWNER_ID,
          created_at: nowIso(),
          product: { name: prod.name, sku: prod.sku },
        });
      }
    }

    order.stock_deducted = plan.nextStockDeductedFlag;
    order.order_status = newStatus;
    if (courierPartner !== undefined) order.courier_partner = courierPartner;
    if (trackingNumber !== undefined) order.tracking_number = trackingNumber;
    order.updated_at = nowIso();
    return { ...order };
  },

  updateOrder: (orderId: string, payload: OrderFormPayload): Order => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');

    // Reconcile old stock if previously deducted
    if (order.stock_deducted && order.items) {
      for (const oldItem of order.items) {
        if (!oldItem.product_id) continue;
        const prod = state.products.find((p) => p.id === oldItem.product_id);
        if (prod) {
          prod.available_stock += oldItem.quantity;
        }
      }
    }

    const itemModels: OrderItem[] = payload.items.map((item) => {
      const prod = state.products.find((p) => p.id === item.product_id);
      if (!prod) throw new Error('Product not found');
      return {
        id: makeUuid(),
        business_id: BIZ_ID,
        order_id: order.id,
        product_id: prod.id,
        product_name: prod.name,
        sku: prod.sku,
        quantity: item.quantity,
        unit_price: item.unit_price,
        cost_price: prod.cost_price,
        line_total: Math.round(item.quantity * item.unit_price * 100) / 100,
        customisation_notes: item.customisation_notes || '',
        created_at: nowIso(),
      };
    });

    const shouldCommit = isStockCommittedStatus(payload.order_status);
    if (shouldCommit) {
      for (const item of itemModels) {
        const prod = state.products.find((p) => p.id === item.product_id)!;
        if (prod.available_stock < item.quantity) {
          // rollback old restock
          if (order.stock_deducted && order.items) {
            for (const oldItem of order.items) {
              const op = state.products.find((p) => p.id === oldItem.product_id);
              if (op) op.available_stock -= oldItem.quantity;
            }
          }
          throw new Error(`Insufficient stock for ${prod.name}`);
        }
      }
      for (const item of itemModels) {
        const prod = state.products.find((p) => p.id === item.product_id)!;
        prod.available_stock -= item.quantity;
      }
    }

    const totals = calculateOrderTotals(
      itemModels.map((i) => ({
        product_id: i.product_id || '',
        quantity: i.quantity,
        unit_price: i.unit_price,
        cost_price: i.cost_price,
      })),
      payload.discount,
      payload.delivery_charges,
      payload.tax_amount
    );

    Object.assign(order, {
      order_date: payload.order_date,
      customer_name: payload.customer_name,
      mobile_number: payload.mobile_number,
      whatsapp_number: payload.whatsapp_number,
      delivery_address: payload.delivery_address,
      pin_code: payload.pin_code,
      subtotal: totals.subtotal,
      discount: totals.discount,
      delivery_charges: totals.deliveryCharges,
      tax_amount: totals.taxAmount,
      total_amount: totals.totalAmount,
      payment_method: payload.payment_method,
      payment_status: derivePaymentStatus(totals.totalAmount, order.paid_amount, order.payment_status),
      order_status: payload.order_status,
      stock_deducted: shouldCommit,
      courier_partner: payload.courier_partner,
      tracking_number: payload.tracking_number,
      notes: payload.notes,
      items: itemModels,
      updated_at: nowIso(),
    });

    return { ...order };
  },

  deleteOrder: (orderId: string): void => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    if (order.stock_deducted && order.items) {
      for (const item of order.items) {
        const prod = state.products.find((p) => p.id === item.product_id);
        if (prod) prod.available_stock += item.quantity;
      }
    }
    state.orders = state.orders.filter((o) => o.id !== orderId);
    state.invoices = state.invoices.filter((inv) => inv.order_id !== orderId);
  },

  generateInvoice: (orderId: string, termsAndNotes?: string): Invoice => {
    const existing = state.invoices.find((i) => i.order_id === orderId);
    if (existing) return existing;
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');

    state.business.invoice_seq += 1;
    const invoiceNumber = `${state.business.invoice_prefix}${String(state.business.invoice_seq).padStart(3, '0')}`;
    const invoice: Invoice = {
      id: makeUuid(),
      business_id: BIZ_ID,
      order_id: order.id,
      invoice_number: invoiceNumber,
      invoice_date: nowIso(),
      customer_name: order.customer_name,
      customer_phone: order.mobile_number,
      billing_address: order.delivery_address,
      shipping_address: order.delivery_address,
      pin_code: order.pin_code,
      subtotal: order.subtotal,
      discount: order.discount,
      delivery_charges: order.delivery_charges,
      tax_amount: order.tax_amount,
      grand_total: order.total_amount,
      payment_status: order.payment_status,
      gstin_snapshot: state.business.gstin,
      terms_and_notes: termsAndNotes?.trim() || state.business.invoice_footer,
      created_by: OWNER_ID,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    state.invoices.unshift(invoice);
    return invoice;
  },

  recordPayment: (
    orderId: string,
    amount: number,
    method: PaymentMethod,
    referenceNumber: string,
    notes: string,
    isRefund: boolean
  ): Order => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');
    const invoice = state.invoices.find((i) => i.order_id === orderId);

    state.payments.unshift({
      id: makeUuid(),
      business_id: BIZ_ID,
      order_id: orderId,
      invoice_id: invoice?.id ?? null,
      amount,
      payment_method: method,
      payment_date: nowIso(),
      reference_number: referenceNumber,
      notes,
      is_refund: isRefund,
      recorded_by: OWNER_ID,
      created_at: nowIso(),
    });

    const nextPaid = isRefund ? Math.max(order.paid_amount - amount, 0) : order.paid_amount + amount;
    order.paid_amount = nextPaid;
    order.payment_status = derivePaymentStatus(
      order.total_amount,
      nextPaid,
      isRefund ? 'Refunded' : order.payment_status
    );
    order.payment_method = method;
    if (invoice) invoice.payment_status = order.payment_status;
    return { ...order };
  },

  createExpense: (input: Omit<Expense, 'id' | 'business_id' | 'created_at' | 'updated_at' | 'created_by'>): Expense => {
    const exp: Expense = {
      ...input,
      id: makeUuid(),
      business_id: BIZ_ID,
      created_by: OWNER_ID,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    state.expenses.unshift(exp);
    return exp;
  },

  updateExpense: (id: string, patch: Partial<Expense>): Expense => {
    const idx = state.expenses.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Expense not found');
    state.expenses[idx] = { ...state.expenses[idx], ...patch, updated_at: nowIso() };
    return state.expenses[idx];
  },

  deleteExpense: (id: string): void => {
    state.expenses = state.expenses.filter((e) => e.id !== id);
  },

  updateCustomer: (id: string, patch: Partial<Customer>): Customer => {
    const idx = state.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found');
    state.customers[idx] = { ...state.customers[idx], ...patch, updated_at: nowIso() };
    return state.customers[idx];
  },
};
