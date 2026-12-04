import { createIsolatedAuthClient, getSupabaseClient, isDevDemoEnabled } from '../lib/supabase';
import type {
  Business,
  BusinessInvitation,
  BusinessMember,
  Customer,
  Expense,
  Invoice,
  MemberRole,
  Order,
  OrderFormPayload,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  Product,
  StockMovement,
  StockMovementType,
} from '../types/database';
import { devDemoStore } from './devDemoStore';

function normalizeOrder(raw: Order & { order_items?: OrderItem[] }): Order {
  const items = (raw.order_items ?? raw.items ?? []).map((i) => ({
    ...i,
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
    cost_price: Number(i.cost_price),
    line_total: Number(i.line_total),
  }));
  return {
    ...raw,
    subtotal: Number(raw.subtotal),
    discount: Number(raw.discount),
    delivery_charges: Number(raw.delivery_charges),
    tax_amount: Number(raw.tax_amount),
    total_amount: Number(raw.total_amount),
    paid_amount: Number(raw.paid_amount),
    items,
  };
}

function normalizeProduct(raw: Product): Product {
  return {
    ...raw,
    selling_price: Number(raw.selling_price),
    cost_price: Number(raw.cost_price),
    available_stock: Number(raw.available_stock),
    low_stock_threshold: Number(raw.low_stock_threshold),
  };
}

function normalizeInvoice(raw: Invoice): Invoice {
  return {
    ...raw,
    subtotal: Number(raw.subtotal),
    discount: Number(raw.discount),
    delivery_charges: Number(raw.delivery_charges),
    tax_amount: Number(raw.tax_amount),
    grand_total: Number(raw.grand_total),
  };
}

function normalizeExpense(raw: Expense): Expense {
  return {
    ...raw,
    amount: Number(raw.amount),
  };
}

function normalizePayment(raw: Payment): Payment {
  return {
    ...raw,
    amount: Number(raw.amount),
  };
}

export interface WorkspaceSnapshot {
  business: Business;
  products: Product[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  customers: Customer[];
  stockMovements: StockMovement[];
}

export const dataService = {
  async fetchWorkspaceSnapshot(businessId: string, demoMode = false): Promise<WorkspaceSnapshot> {
    if (demoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      return {
        business: { ...s.business },
        products: s.products.map((p) => ({ ...p })),
        orders: s.orders.map((o) => ({ ...o, items: [...(o.items || [])] })),
        invoices: s.invoices.map((i) => ({ ...i })),
        payments: s.payments.map((p) => ({ ...p })),
        expenses: s.expenses.map((e) => ({ ...e })),
        customers: s.customers.map((c) => ({ ...c })),
        stockMovements: s.stockMovements.map((m) => ({ ...m })),
      };
    }

    const sb = getSupabaseClient();
    const [bizRes, prodRes, ordRes, invRes, payRes, expRes, custRes, movRes] = await Promise.all([
      sb.from('businesses').select('*').eq('id', businessId).single(),
      sb.from('products').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
      sb
        .from('orders')
        .select('*, order_items(*)')
        .eq('business_id', businessId)
        .order('order_date', { ascending: false }),
      sb.from('invoices').select('*').eq('business_id', businessId).order('invoice_date', { ascending: false }),
      sb.from('payments').select('*').eq('business_id', businessId).order('payment_date', { ascending: false }),
      sb.from('expenses').select('*').eq('business_id', businessId).order('expense_date', { ascending: false }),
      sb.from('customers').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
      sb
        .from('stock_movements')
        .select('*, product:products(name, sku)')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(300),
    ]);

    for (const r of [bizRes, prodRes, ordRes, invRes, payRes, expRes, custRes, movRes]) {
      if (r.error) throw new Error(r.error.message);
    }

    return {
      business: {
        ...(bizRes.data as Business),
        order_seq: Number(bizRes.data.order_seq),
        invoice_seq: Number(bizRes.data.invoice_seq),
        default_tax_rate: Number(bizRes.data.default_tax_rate),
      },
      products: (prodRes.data as Product[]).map(normalizeProduct),
      orders: (ordRes.data as Array<Order & { order_items: OrderItem[] }>).map(normalizeOrder),
      invoices: (invRes.data as Invoice[]).map(normalizeInvoice),
      payments: (payRes.data as Payment[]).map(normalizePayment),
      expenses: (expRes.data as Expense[]).map(normalizeExpense),
      customers: custRes.data as Customer[],
      stockMovements: movRes.data as StockMovement[],
    };
  },

  // PRODUCTS
  async createProduct(
    businessId: string,
    payload: Omit<Product, 'id' | 'business_id' | 'created_at' | 'updated_at'>,
    demoMode = false
  ): Promise<Product> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.createProduct(payload);
    }
    const sb = getSupabaseClient();
    let res = await sb
      .from('products')
      .insert({ ...payload, business_id: businessId, available_stock: 0 })
      .select()
      .single();

    if (res.error && res.error.message.includes('wa_catalog_')) {
      const { wa_catalog_listed: _l, wa_catalog_item_url: _u, ...basePayload } = payload;
      res = await sb
        .from('products')
        .insert({ ...basePayload, business_id: businessId, available_stock: 0 })
        .select()
        .single();
    }

    if (res.error) throw new Error(res.error.message);
    let created = normalizeProduct(res.data as Product);

    if (payload.available_stock > 0) {
      created = await this.adjustStock(
        businessId,
        created.id,
        'purchase',
        payload.available_stock,
        'Initial opening stock',
        false,
        false
      );
    }
    return created;
  },

  async updateProduct(
    productId: string,
    patch: Partial<Omit<Product, 'id' | 'business_id' | 'available_stock'>>,
    demoMode = false
  ): Promise<Product> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateProduct(productId, patch);
    }
    const sb = getSupabaseClient();
    let res = await sb.from('products').update(patch).eq('id', productId).select().single();
    if (res.error && res.error.message.includes('wa_catalog_')) {
      const { wa_catalog_listed: _l, wa_catalog_item_url: _u, ...basePatch } = patch;
      if (Object.keys(basePatch).length === 0) {
        throw new Error(
          'Run supabase/migrations/005_whatsapp_catalog_fields.sql in Supabase SQL Editor to store WhatsApp Catalog flags.'
        );
      }
      res = await sb.from('products').update(basePatch).eq('id', productId).select().single();
    }
    if (res.error) throw new Error(res.error.message);
    return normalizeProduct(res.data as Product);
  },

  async adjustStock(
    businessId: string,
    productId: string,
    movementType: StockMovementType,
    quantityChange: number,
    reason: string,
    allowNegative: boolean,
    demoMode = false
  ): Promise<Product> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.adjustStock(productId, movementType, quantityChange, reason, allowNegative);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.rpc('adjust_stock_atomic', {
      p_business_id: businessId,
      p_product_id: productId,
      p_movement_type: movementType,
      p_quantity_change: quantityChange,
      p_reason: reason,
      p_allow_negative: allowNegative,
    });
    if (error) throw new Error(error.message);
    return normalizeProduct(data as Product);
  },

  // ORDERS
  async createOrder(businessId: string, payload: OrderFormPayload, demoMode = false): Promise<Order> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.createOrder(payload);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.rpc('create_order_atomic', {
      p_business_id: businessId,
      p_order_date: payload.order_date,
      p_customer_name: payload.customer_name,
      p_mobile_number: payload.mobile_number,
      p_whatsapp_number: payload.whatsapp_number,
      p_delivery_address: payload.delivery_address,
      p_pin_code: payload.pin_code,
      p_discount: payload.discount,
      p_delivery_charges: payload.delivery_charges,
      p_tax_amount: payload.tax_amount,
      p_payment_method: payload.payment_method,
      p_paid_amount: payload.paid_amount,
      p_order_status: payload.order_status,
      p_courier_partner: payload.courier_partner,
      p_tracking_number: payload.tracking_number,
      p_notes: payload.notes,
      p_items: payload.items,
    });
    if (error) throw new Error(error.message);
    const order = data as Order;
    const { data: fullOrder, error: fetchErr } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', order.id)
      .single();
    if (fetchErr) throw new Error(fetchErr.message);
    return normalizeOrder(fullOrder as Order & { order_items: OrderItem[] });
  },

  async updateOrder(orderId: string, payload: OrderFormPayload, demoMode = false): Promise<Order> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateOrder(orderId, payload);
    }
    const sb = getSupabaseClient();
    const { error } = await sb.rpc('update_order_atomic', {
      p_order_id: orderId,
      p_order_date: payload.order_date,
      p_customer_name: payload.customer_name,
      p_mobile_number: payload.mobile_number,
      p_whatsapp_number: payload.whatsapp_number,
      p_delivery_address: payload.delivery_address,
      p_pin_code: payload.pin_code,
      p_discount: payload.discount,
      p_delivery_charges: payload.delivery_charges,
      p_tax_amount: payload.tax_amount,
      p_payment_method: payload.payment_method,
      p_order_status: payload.order_status,
      p_courier_partner: payload.courier_partner,
      p_tracking_number: payload.tracking_number,
      p_notes: payload.notes,
      p_items: payload.items,
    });
    if (error) throw new Error(error.message);
    const { data: fullOrder, error: fetchErr } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .single();
    if (fetchErr) throw new Error(fetchErr.message);
    return normalizeOrder(fullOrder as Order & { order_items: OrderItem[] });
  },

  async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    courierPartner?: string,
    trackingNumber?: string,
    demoMode = false
  ): Promise<Order> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateOrderStatus(orderId, newStatus, courierPartner, trackingNumber);
    }
    const sb = getSupabaseClient();
    const { error } = await sb.rpc('update_order_status_atomic', {
      p_order_id: orderId,
      p_new_status: newStatus,
      p_courier_partner: courierPartner ?? null,
      p_tracking_number: trackingNumber ?? null,
    });
    if (error) throw new Error(error.message);
    const { data: fullOrder, error: fetchErr } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .single();
    if (fetchErr) throw new Error(fetchErr.message);
    return normalizeOrder(fullOrder as Order & { order_items: OrderItem[] });
  },

  async deleteOrder(orderId: string, demoMode = false): Promise<void> {
    if (demoMode && isDevDemoEnabled) {
      devDemoStore.deleteOrder(orderId);
      return;
    }
    const sb = getSupabaseClient();
    const { error } = await sb.rpc('delete_order_atomic', { p_order_id: orderId });
    if (error) throw new Error(error.message);
  },

  // INVOICES & PAYMENTS
  async generateInvoice(orderId: string, termsAndNotes?: string, demoMode = false): Promise<Invoice> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.generateInvoice(orderId, termsAndNotes);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.rpc('generate_invoice_atomic', {
      p_order_id: orderId,
      p_terms_and_notes: termsAndNotes ?? null,
    });
    if (error) throw new Error(error.message);
    return normalizeInvoice(data as Invoice);
  },

  async recordPayment(
    orderId: string,
    amount: number,
    method: PaymentMethod,
    referenceNumber: string,
    notes: string,
    isRefund: boolean,
    demoMode = false
  ): Promise<Order> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.recordPayment(orderId, amount, method, referenceNumber, notes, isRefund);
    }
    const sb = getSupabaseClient();
    const { error } = await sb.rpc('record_payment_atomic', {
      p_order_id: orderId,
      p_amount: amount,
      p_payment_method: method,
      p_reference_number: referenceNumber,
      p_notes: notes,
      p_is_refund: isRefund,
    });
    if (error) throw new Error(error.message);
    const { data: fullOrder, error: fetchErr } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .single();
    if (fetchErr) throw new Error(fetchErr.message);
    return normalizeOrder(fullOrder as Order & { order_items: OrderItem[] });
  },

  // EXPENSES
  async createExpense(
    businessId: string,
    payload: Omit<Expense, 'id' | 'business_id' | 'created_at' | 'updated_at' | 'created_by'>,
    demoMode = false
  ): Promise<Expense> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.createExpense(payload);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('expenses')
      .insert({ ...payload, business_id: businessId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return normalizeExpense(data as Expense);
  },

  async updateExpense(id: string, patch: Partial<Expense>, demoMode = false): Promise<Expense> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateExpense(id, patch);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.from('expenses').update(patch).eq('id', id).select().single();
    if (error) throw new Error(error.message);
    return normalizeExpense(data as Expense);
  },

  async deleteExpense(id: string, demoMode = false): Promise<void> {
    if (demoMode && isDevDemoEnabled) {
      devDemoStore.deleteExpense(id);
      return;
    }
    const sb = getSupabaseClient();
    const { error } = await sb.from('expenses').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // CUSTOMERS
  async updateCustomer(id: string, patch: Partial<Customer>, demoMode = false): Promise<Customer> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateCustomer(id, patch);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.from('customers').update(patch).eq('id', id).select().single();
    if (error) throw new Error(error.message);
    return data as Customer;
  },

  // BUSINESS SETTINGS (OWNER ONLY via RLS)
  async updateBusinessSettings(
    businessId: string,
    patch: Partial<Business>,
    demoMode = false
  ): Promise<Business> {
    if (demoMode && isDevDemoEnabled) {
      return devDemoStore.updateBusiness(patch);
    }
    const sb = getSupabaseClient();
    let res = await sb
      .from('businesses')
      .update(patch)
      .eq('id', businessId)
      .select()
      .single();
    if (res.error && (res.error.message.includes('wa_catalog_url') || res.error.message.includes('meta_catalog_id'))) {
      const { wa_catalog_url: _w, meta_catalog_id: _m, ...basePatch } = patch;
      res = await sb
        .from('businesses')
        .update(basePatch)
        .eq('id', businessId)
        .select()
        .single();
    }
    if (res.error) throw new Error(res.error.message);
    return res.data as Business;
  },

  // TEAM MANAGEMENT (OWNER ONLY via RLS)
  async fetchTeam(
    businessId: string,
    demoMode = false
  ): Promise<{ members: BusinessMember[]; invitations: BusinessInvitation[] }> {
    if (demoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      return { members: [...s.members], invitations: [...s.invitations] };
    }
    const sb = getSupabaseClient();
    const [memRes, invRes] = await Promise.all([
      sb
        .from('business_members')
        .select('*, profile:profiles(*)')
        .eq('business_id', businessId)
        .order('created_at', { ascending: true }),
      sb
        .from('business_invitations')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
    ]);
    if (memRes.error) throw new Error(memRes.error.message);
    if (invRes.error) throw new Error(invRes.error.message);
    return {
      members: memRes.data as BusinessMember[],
      invitations: invRes.data as BusinessInvitation[],
    };
  },

  async invitePartner(
    businessId: string,
    email: string,
    fullName: string,
    role: MemberRole,
    temporaryPassword?: string,
    demoMode = false
  ): Promise<{ accountCreated: boolean; emailConfirmationRequired: boolean }> {
    if (demoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      s.invitations.unshift({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        business_id: businessId,
        email: email.trim().toLowerCase(),
        full_name: fullName.trim(),
        role,
        invited_by: s.profile.id,
        accepted_at: null,
        created_at: new Date().toISOString(),
      });
      return { accountCreated: false, emailConfirmationRequired: false };
    }

    const sb = getSupabaseClient();
    const cleanEmail = email.trim().toLowerCase();

    const { error: invError } = await sb.from('business_invitations').upsert(
      {
        business_id: businessId,
        email: cleanEmail,
        full_name: fullName.trim(),
        role,
        accepted_at: null,
      },
      { onConflict: 'business_id,email' }
    );
    if (invError) throw new Error(invError.message);

    // If owner specified an initial password, register the partner via isolated client
    // (never exposes service role key and never replaces owner's active session).
    if (temporaryPassword && temporaryPassword.trim().length >= 8) {
      const isolated = createIsolatedAuthClient();
      const { data: signUpData, error: signUpErr } = await isolated.auth.signUp({
        email: cleanEmail,
        password: temporaryPassword.trim(),
        options: {
          data: { full_name: fullName.trim() },
        },
      });
      if (signUpErr) {
        throw new Error(
          `Invitation saved, but account creation returned: ${signUpErr.message}. The partner can sign up manually with ${cleanEmail}.`
        );
      }
      return {
        accountCreated: Boolean(signUpData.user),
        emailConfirmationRequired: !signUpData.session,
      };
    }

    return { accountCreated: false, emailConfirmationRequired: false };
  },

  async updateMemberRoleOrStatus(
    memberId: string,
    patch: { role?: MemberRole; status?: 'active' | 'disabled' },
    demoMode = false
  ): Promise<void> {
    if (demoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      const m = s.members.find((x) => x.id === memberId);
      if (m) Object.assign(m, patch);
      return;
    }
    const sb = getSupabaseClient();
    const { error } = await sb.from('business_members').update(patch).eq('id', memberId);
    if (error) throw new Error(error.message);
  },

  async revokeInvitation(invitationId: string, demoMode = false): Promise<void> {
    if (demoMode && isDevDemoEnabled) {
      const s = devDemoStore.getState();
      s.invitations = s.invitations.filter((i) => i.id !== invitationId);
      return;
    }
    const sb = getSupabaseClient();
    const { error } = await sb.from('business_invitations').delete().eq('id', invitationId);
    if (error) throw new Error(error.message);
  },

  // TWO-WAY WHATSAPP / META CATALOG SYNC
  async syncWhatsAppCatalog(
    businessId: string,
    action: 'pull' | 'push',
    demoMode = false
  ): Promise<{
    ok: boolean;
    action: 'pull' | 'push';
    totalFetched?: number;
    createdCount?: number;
    updatedCount?: number;
    pushedCount?: number;
  }> {
    if (demoMode && isDevDemoEnabled) {
      return { ok: true, action, totalFetched: 0, createdCount: 0, updatedCount: 0, pushedCount: 0 };
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb.functions.invoke('whatsapp-catalog-sync', {
      body: { businessId, action },
    });
    if (error) {
      throw new Error(error.message || 'Catalog sync Edge Function is not deployed yet.');
    }
    if (data?.error) {
      throw new Error(data.error);
    }
    return data;
  },

  async importCatalogItems(
    businessId: string,
    existingProducts: Product[],
    items: Array<{
      sku: string;
      name: string;
      description: string;
      category: Product['category'];
      selling_price: number;
      available_stock: number;
      image_url: string;
      wa_catalog_item_url: string;
    }>,
    demoMode = false
  ): Promise<{ created: number; updated: number }> {
    let created = 0;
    let updated = 0;
    for (const item of items) {
      const existing = existingProducts.find(
        (p) => p.sku.toUpperCase() === item.sku.toUpperCase()
      );
      if (existing) {
        await this.updateProduct(
          existing.id,
          {
            name: item.name,
            description: item.description,
            selling_price: item.selling_price > 0 ? item.selling_price : existing.selling_price,
            image_url: item.image_url || existing.image_url,
            wa_catalog_listed: true,
            wa_catalog_item_url: item.wa_catalog_item_url || existing.wa_catalog_item_url,
            is_active: true,
          },
          demoMode
        );
        updated += 1;
      } else {
        await this.createProduct(
          businessId,
          {
            name: item.name,
            sku: item.sku,
            category: item.category,
            description: item.description,
            image_url: item.image_url,
            selling_price: item.selling_price,
            cost_price: 0,
            available_stock: item.available_stock,
            low_stock_threshold: 5,
            customisation_available: false,
            is_active: true,
            wa_catalog_listed: true,
            wa_catalog_item_url: item.wa_catalog_item_url,
          },
          demoMode
        );
        created += 1;
      }
    }
    return { created, updated };
  },
};
