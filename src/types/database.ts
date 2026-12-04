export type MemberRole = 'owner' | 'partner';
export type MemberStatus = 'active' | 'disabled';

export type ProductCategory =
  | 'necklaces'
  | 'invisible_chains'
  | 'earrings'
  | 'anklets'
  | 'bracelets'
  | 'other';

export type PaymentMethod =
  | 'UPI'
  | 'Bank Transfer'
  | 'Cash on Delivery'
  | 'Card'
  | 'Cash'
  | 'Other';

export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Refunded';

export type OrderStatus =
  | 'New'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned';

export type ExpenseCategory =
  | 'Shipping'
  | 'Packaging'
  | 'Advertising'
  | 'Purchase'
  | 'Operations'
  | 'Other';

export type StockMovementType =
  | 'purchase'
  | 'sale'
  | 'return'
  | 'correction'
  | 'damaged'
  | 'cancellation_restock';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface Business {
  id: string;
  name: string;
  country: string;
  currency: string;
  timezone: string;
  address: string;
  email: string;
  phone: string;
  gstin: string;
  logo_url: string;
  invoice_footer: string;
  order_prefix: string;
  order_seq: number;
  invoice_prefix: string;
  invoice_seq: number;
  default_tax_rate: number;
  wa_catalog_url?: string;
  meta_catalog_id?: string;
  wa_last_catalog_sync_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessMember {
  id: string;
  business_id: string;
  user_id: string;
  role: MemberRole;
  status: MemberStatus;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
  profile?: Profile;
}

export interface BusinessInvitation {
  id: string;
  business_id: string;
  email: string;
  full_name: string;
  role: MemberRole;
  invited_by: string | null;
  accepted_at: string | null;
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string;
  whatsapp_number: string;
  address: string;
  pin_code: string;
  email: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  business_id: string;
  name: string;
  sku: string;
  category: ProductCategory;
  description: string;
  image_url: string;
  selling_price: number;
  cost_price: number;
  available_stock: number;
  low_stock_threshold: number;
  customisation_available: boolean;
  is_active: boolean;
  wa_catalog_listed?: boolean;
  wa_catalog_item_url?: string;
  wa_catalog_item_id?: string;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  business_id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  line_total: number;
  customisation_notes: string;
  created_at: string;
}

export interface Order {
  id: string;
  business_id: string;
  order_number: string;
  order_date: string;
  customer_id: string | null;
  customer_name: string;
  mobile_number: string;
  whatsapp_number: string;
  delivery_address: string;
  pin_code: string;
  subtotal: number;
  discount: number;
  delivery_charges: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  stock_deducted: boolean;
  courier_partner: string;
  tracking_number: string;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface Invoice {
  id: string;
  business_id: string;
  order_id: string;
  invoice_number: string;
  invoice_date: string;
  customer_name: string;
  customer_phone: string;
  billing_address: string;
  shipping_address: string;
  pin_code: string;
  subtotal: number;
  discount: number;
  delivery_charges: number;
  tax_amount: number;
  grand_total: number;
  payment_status: PaymentStatus;
  gstin_snapshot: string;
  terms_and_notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  order_id: string;
  invoice_id: string | null;
  amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
  reference_number: string;
  notes: string;
  is_refund: boolean;
  recorded_by: string | null;
  created_at: string;
}

export interface Expense {
  id: string;
  business_id: string;
  expense_date: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  receipt_reference: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockMovement {
  id: string;
  business_id: string;
  product_id: string;
  order_id: string | null;
  movement_type: StockMovementType;
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  reason: string;
  performed_by: string | null;
  created_at: string;
  product?: Pick<Product, 'name' | 'sku'>;
}

export interface OrderItemInput {
  product_id: string;
  quantity: number;
  unit_price: number;
  customisation_notes?: string;
}

export interface OrderFormPayload {
  order_date: string;
  customer_name: string;
  mobile_number: string;
  whatsapp_number: string;
  delivery_address: string;
  pin_code: string;
  discount: number;
  delivery_charges: number;
  tax_amount: number;
  payment_method: PaymentMethod;
  paid_amount: number;
  order_status: OrderStatus;
  courier_partner: string;
  tracking_number: string;
  notes: string;
  items: OrderItemInput[];
}

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  invisible_chains: 'Invisible Chains',
  necklaces: 'Necklaces',
  earrings: 'Earrings',
  anklets: 'Anklets',
  bracelets: 'Bracelets',
  other: 'Other',
};

export const ORDER_STATUS_LIST: OrderStatus[] = [
  'New',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Returned',
];

export const PAYMENT_STATUS_LIST: PaymentStatus[] = [
  'Unpaid',
  'Partially Paid',
  'Paid',
  'Refunded',
];

export const PAYMENT_METHOD_LIST: PaymentMethod[] = [
  'UPI',
  'Bank Transfer',
  'Cash on Delivery',
  'Card',
  'Cash',
  'Other',
];

export const EXPENSE_CATEGORY_LIST: ExpenseCategory[] = [
  'Shipping',
  'Packaging',
  'Advertising',
  'Purchase',
  'Operations',
  'Other',
];
