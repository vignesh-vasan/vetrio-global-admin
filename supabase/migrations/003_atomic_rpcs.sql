-- ============================================================================
-- VETRIO GLOBAL – BUSINESS MANAGER
-- Migration 003: Atomic & Concurrency-Safe Database Functions (RPCs)
-- ============================================================================

-- Helper: returns TRUE if order status commits/holds inventory stock
CREATE OR REPLACE FUNCTION public.is_stock_committed_status(p_status TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_status IN ('Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered');
$$;

-- 1. BOOTSTRAP BUSINESS FOR FIRST OWNER OR ACCEPT INVITE
CREATE OR REPLACE FUNCTION public.bootstrap_business(
  p_name TEXT DEFAULT 'Vetrio Global',
  p_phone TEXT DEFAULT '',
  p_email TEXT DEFAULT '',
  p_address TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_business_id UUID;
  v_invite RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Check if user already belongs to a business
  SELECT business_id INTO v_business_id
  FROM public.business_members
  WHERE user_id = v_user_id AND status = 'active'
  LIMIT 1;

  IF v_business_id IS NOT NULL THEN
    RETURN v_business_id;
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  -- Check for a pending invitation matching this user's email
  SELECT * INTO v_invite
  FROM public.business_invitations
  WHERE lower(email) = lower(v_user_email)
    AND accepted_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_invite.id IS NOT NULL THEN
    INSERT INTO public.business_members (business_id, user_id, role, status, invited_by)
    VALUES (v_invite.business_id, v_user_id, v_invite.role, 'active', v_invite.invited_by)
    ON CONFLICT (business_id, user_id) DO UPDATE SET status = 'active', role = EXCLUDED.role;

    UPDATE public.business_invitations
    SET accepted_at = NOW()
    WHERE id = v_invite.id;

    RETURN v_invite.business_id;
  END IF;

  -- Only allow creating a fresh workspace if no business exists yet (first owner setup)
  -- or explicitly bootstrapping their own business
  IF EXISTS (SELECT 1 FROM public.businesses LIMIT 1) THEN
    RAISE EXCEPTION 'Workspace already initialized. Ask the Vetrio Global owner to invite your email (%).', v_user_email;
  END IF;

  INSERT INTO public.businesses (name, phone, email, address)
  VALUES (
    COALESCE(NULLIF(trim(p_name), ''), 'Vetrio Global'),
    COALESCE(p_phone, ''),
    COALESCE(NULLIF(trim(p_email), ''), v_user_email),
    COALESCE(p_address, '')
  )
  RETURNING id INTO v_business_id;

  INSERT INTO public.business_members (business_id, user_id, role, status)
  VALUES (v_business_id, v_user_id, 'owner', 'active');

  RETURN v_business_id;
END;
$$;

-- 2. ACCEPT PENDING INVITATIONS ON LOGIN
CREATE OR REPLACE FUNCTION public.accept_pending_invitations()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_business_id UUID;
  v_invite RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  FOR v_invite IN
    SELECT * FROM public.business_invitations
    WHERE lower(email) = lower(v_user_email) AND accepted_at IS NULL
  LOOP
    INSERT INTO public.business_members (business_id, user_id, role, status, invited_by)
    VALUES (v_invite.business_id, v_user_id, v_invite.role, 'active', v_invite.invited_by)
    ON CONFLICT (business_id, user_id) DO NOTHING;

    UPDATE public.business_invitations SET accepted_at = NOW() WHERE id = v_invite.id;
    v_business_id := v_invite.business_id;
  END LOOP;

  IF v_business_id IS NULL THEN
    SELECT business_id INTO v_business_id
    FROM public.business_members
    WHERE user_id = v_user_id AND status = 'active'
    LIMIT 1;
  END IF;

  RETURN v_business_id;
END;
$$;

-- 3. ATOMIC STOCK ADJUSTMENT
CREATE OR REPLACE FUNCTION public.adjust_stock_atomic(
  p_business_id UUID,
  p_product_id UUID,
  p_movement_type TEXT,
  p_quantity_change INTEGER,
  p_reason TEXT,
  p_allow_negative BOOLEAN DEFAULT FALSE
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products;
  v_new_stock INTEGER;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  IF p_quantity_change = 0 THEN
    RAISE EXCEPTION 'Quantity change cannot be zero';
  END IF;

  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Adjustment reason is required';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND business_id = p_business_id
  FOR UPDATE;

  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  v_new_stock := v_product.available_stock + p_quantity_change;

  IF v_new_stock < 0 THEN
    IF NOT p_allow_negative OR NOT public.is_business_owner(p_business_id) THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested change: %)',
        v_product.name, v_product.available_stock, p_quantity_change;
    END IF;
  END IF;

  UPDATE public.products
  SET available_stock = v_new_stock
  WHERE id = p_product_id
  RETURNING * INTO v_product;

  INSERT INTO public.stock_movements (
    business_id, product_id, movement_type, quantity_change,
    previous_stock, new_stock, reason, performed_by
  )
  VALUES (
    p_business_id, p_product_id, p_movement_type, p_quantity_change,
    v_product.available_stock - p_quantity_change, v_new_stock, p_reason, auth.uid()
  );

  RETURN v_product;
END;
$$;

-- 4. CONCURRENCY-SAFE ATOMIC ORDER CREATION
-- p_items JSONB format: [{"product_id": "uuid", "quantity": 2, "unit_price": 499, "customisation_notes": ""}]
CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_business_id UUID,
  p_order_date TIMESTAMPTZ,
  p_customer_name TEXT,
  p_mobile_number TEXT,
  p_whatsapp_number TEXT,
  p_delivery_address TEXT,
  p_pin_code TEXT,
  p_discount NUMERIC,
  p_delivery_charges NUMERIC,
  p_tax_amount NUMERIC,
  p_payment_method TEXT,
  p_paid_amount NUMERIC,
  p_order_status TEXT,
  p_courier_partner TEXT,
  p_tracking_number TEXT,
  p_notes TEXT,
  p_items JSONB
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business public.businesses;
  v_next_seq BIGINT;
  v_order_number TEXT;
  v_customer_id UUID;
  v_order public.orders;
  v_item JSONB;
  v_product public.products;
  v_qty INTEGER;
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_total_amount NUMERIC(12,2);
  v_paid NUMERIC(12,2) := GREATEST(COALESCE(p_paid_amount, 0), 0);
  v_payment_status TEXT;
  v_deduct_stock BOOLEAN;
  v_clean_phone TEXT;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one product';
  END IF;

  -- Lock business row for concurrency-safe order numbering
  SELECT * INTO v_business
  FROM public.businesses
  WHERE id = p_business_id
  FOR UPDATE;

  IF v_business.id IS NULL THEN
    RAISE EXCEPTION 'Business not found';
  END IF;

  v_next_seq := v_business.order_seq + 1;
  v_order_number := v_business.order_prefix || LPAD(v_next_seq::TEXT, 3, '0');

  UPDATE public.businesses SET order_seq = v_next_seq WHERE id = p_business_id;

  -- Upsert customer by mobile_number
  v_clean_phone := regexp_replace(COALESCE(p_mobile_number, ''), '[^0-9+]', '', 'g');
  IF length(v_clean_phone) < 10 THEN
    RAISE EXCEPTION 'Valid mobile number is required';
  END IF;

  INSERT INTO public.customers (
    business_id, name, phone, whatsapp_number, address, pin_code
  )
  VALUES (
    p_business_id,
    trim(p_customer_name),
    v_clean_phone,
    COALESCE(NULLIF(trim(p_whatsapp_number), ''), v_clean_phone),
    COALESCE(p_delivery_address, ''),
    COALESCE(p_pin_code, '')
  )
  ON CONFLICT (business_id, phone) DO UPDATE SET
    name = EXCLUDED.name,
    whatsapp_number = COALESCE(NULLIF(EXCLUDED.whatsapp_number, ''), public.customers.whatsapp_number),
    address = COALESCE(NULLIF(EXCLUDED.address, ''), public.customers.address),
    pin_code = COALESCE(NULLIF(EXCLUDED.pin_code, ''), public.customers.pin_code)
  RETURNING id INTO v_customer_id;

  -- Pre-compute subtotal from items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::NUMERIC(12,2);
    IF v_qty <= 0 OR v_unit_price < 0 THEN
      RAISE EXCEPTION 'Invalid quantity or unit price in order items';
    END IF;
    v_subtotal := v_subtotal + ROUND(v_qty * v_unit_price, 2);
  END LOOP;

  v_total_amount := GREATEST(
    ROUND(v_subtotal - GREATEST(COALESCE(p_discount, 0), 0)
      + GREATEST(COALESCE(p_delivery_charges, 0), 0)
      + GREATEST(COALESCE(p_tax_amount, 0), 0), 2),
    0
  );

  IF v_paid <= 0 THEN
    v_payment_status := 'Unpaid';
  ELSIF v_paid >= v_total_amount THEN
    v_payment_status := 'Paid';
  ELSE
    v_payment_status := 'Partially Paid';
  END IF;

  v_deduct_stock := public.is_stock_committed_status(p_order_status);

  INSERT INTO public.orders (
    business_id, order_number, order_date, customer_id,
    customer_name, mobile_number, whatsapp_number, delivery_address, pin_code,
    subtotal, discount, delivery_charges, tax_amount, total_amount, paid_amount,
    payment_method, payment_status, order_status, stock_deducted,
    courier_partner, tracking_number, notes, created_by
  )
  VALUES (
    p_business_id, v_order_number, COALESCE(p_order_date, NOW()), v_customer_id,
    trim(p_customer_name), v_clean_phone, COALESCE(NULLIF(trim(p_whatsapp_number), ''), v_clean_phone),
    trim(p_delivery_address), COALESCE(trim(p_pin_code), ''),
    v_subtotal, GREATEST(COALESCE(p_discount, 0), 0),
    GREATEST(COALESCE(p_delivery_charges, 0), 0),
    GREATEST(COALESCE(p_tax_amount, 0), 0),
    v_total_amount, v_paid,
    COALESCE(p_payment_method, 'UPI'), v_payment_status, COALESCE(p_order_status, 'New'),
    v_deduct_stock,
    COALESCE(p_courier_partner, ''), COALESCE(p_tracking_number, ''), COALESCE(p_notes, ''),
    auth.uid()
  )
  RETURNING * INTO v_order;

  -- Insert items and optionally deduct stock atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::NUMERIC(12,2);
    v_line_total := ROUND(v_qty * v_unit_price, 2);

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID
      AND business_id = p_business_id
    FOR UPDATE;

    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'Selected product not found';
    END IF;

    INSERT INTO public.order_items (
      business_id, order_id, product_id, product_name, sku,
      quantity, unit_price, cost_price, line_total, customisation_notes
    )
    VALUES (
      p_business_id, v_order.id, v_product.id, v_product.name, v_product.sku,
      v_qty, v_unit_price, v_product.cost_price, v_line_total,
      COALESCE(v_item->>'customisation_notes', '')
    );

    IF v_deduct_stock THEN
      IF v_product.available_stock < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (available: %, needed: %)',
          v_product.name, v_product.available_stock, v_qty;
      END IF;

      UPDATE public.products
      SET available_stock = available_stock - v_qty
      WHERE id = v_product.id;

      INSERT INTO public.stock_movements (
        business_id, product_id, order_id, movement_type,
        quantity_change, previous_stock, new_stock, reason, performed_by
      )
      VALUES (
        p_business_id, v_product.id, v_order.id, 'sale',
        -v_qty, v_product.available_stock, v_product.available_stock - v_qty,
        'Order ' || v_order_number || ' confirmed', auth.uid()
      );
    END IF;
  END LOOP;

  -- Record initial payment if paid > 0
  IF v_paid > 0 THEN
    INSERT INTO public.payments (
      business_id, order_id, amount, payment_method, payment_date, notes, recorded_by
    )
    VALUES (
      p_business_id, v_order.id, v_paid, COALESCE(p_payment_method, 'UPI'),
      COALESCE(p_order_date, NOW()), 'Initial payment on order creation', auth.uid()
    );
  END IF;

  RETURN v_order;
END;
$$;

-- 5. ATOMIC ORDER STATUS UPDATE (PREVENTS DOUBLE STOCK DEDUCTION & RESTORES ON CANCEL/RETURN)
CREATE OR REPLACE FUNCTION public.update_order_status_atomic(
  p_order_id UUID,
  p_new_status TEXT,
  p_courier_partner TEXT DEFAULT NULL,
  p_tracking_number TEXT DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_should_commit BOOLEAN;
  v_item RECORD;
  v_product public.products;
  v_movement_type TEXT;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.is_business_member(v_order.business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  v_should_commit := public.is_stock_committed_status(p_new_status);

  -- Case A: Moving into committed status and stock not yet deducted
  IF v_should_commit AND NOT v_order.stock_deducted THEN
    FOR v_item IN
      SELECT * FROM public.order_items WHERE order_id = v_order.id AND product_id IS NOT NULL
    LOOP
      SELECT * INTO v_product
      FROM public.products WHERE id = v_item.product_id FOR UPDATE;

      IF v_product.id IS NOT NULL THEN
        IF v_product.available_stock < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock for % (available: %, needed: %)',
            v_product.name, v_product.available_stock, v_item.quantity;
        END IF;

        UPDATE public.products
        SET available_stock = available_stock - v_item.quantity
        WHERE id = v_product.id;

        INSERT INTO public.stock_movements (
          business_id, product_id, order_id, movement_type,
          quantity_change, previous_stock, new_stock, reason, performed_by
        )
        VALUES (
          v_order.business_id, v_product.id, v_order.id, 'sale',
          -v_item.quantity, v_product.available_stock, v_product.available_stock - v_item.quantity,
          'Order ' || v_order.order_number || ' -> ' || p_new_status, auth.uid()
        );
      END IF;
    END LOOP;

    UPDATE public.orders SET stock_deducted = TRUE WHERE id = v_order.id;

  -- Case B: Moving to Cancelled/Returned (or New) when stock WAS deducted -> restock once
  ELSIF NOT v_should_commit AND v_order.stock_deducted THEN
    v_movement_type := CASE WHEN p_new_status = 'Returned' THEN 'return' ELSE 'cancellation_restock' END;

    FOR v_item IN
      SELECT * FROM public.order_items WHERE order_id = v_order.id AND product_id IS NOT NULL
    LOOP
      SELECT * INTO v_product
      FROM public.products WHERE id = v_item.product_id FOR UPDATE;

      IF v_product.id IS NOT NULL THEN
        UPDATE public.products
        SET available_stock = available_stock + v_item.quantity
        WHERE id = v_product.id;

        INSERT INTO public.stock_movements (
          business_id, product_id, order_id, movement_type,
          quantity_change, previous_stock, new_stock, reason, performed_by
        )
        VALUES (
          v_order.business_id, v_product.id, v_order.id, v_movement_type,
          v_item.quantity, v_product.available_stock, v_product.available_stock + v_item.quantity,
          'Order ' || v_order.order_number || ' -> ' || p_new_status, auth.uid()
        );
      END IF;
    END LOOP;

    UPDATE public.orders SET stock_deducted = FALSE WHERE id = v_order.id;
  END IF;

  UPDATE public.orders
  SET
    order_status = p_new_status,
    courier_partner = COALESCE(p_courier_partner, courier_partner),
    tracking_number = COALESCE(p_tracking_number, tracking_number)
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 6. ATOMIC ORDER EDIT (RECONCILES STOCK IF ITEMS CHANGED)
CREATE OR REPLACE FUNCTION public.update_order_atomic(
  p_order_id UUID,
  p_order_date TIMESTAMPTZ,
  p_customer_name TEXT,
  p_mobile_number TEXT,
  p_whatsapp_number TEXT,
  p_delivery_address TEXT,
  p_pin_code TEXT,
  p_discount NUMERIC,
  p_delivery_charges NUMERIC,
  p_tax_amount NUMERIC,
  p_payment_method TEXT,
  p_order_status TEXT,
  p_courier_partner TEXT,
  p_tracking_number TEXT,
  p_notes TEXT,
  p_items JSONB
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_old_item RECORD;
  v_item JSONB;
  v_product public.products;
  v_qty INTEGER;
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_total_amount NUMERIC(12,2);
  v_payment_status TEXT;
  v_should_commit BOOLEAN;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT public.is_business_member(v_order.business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one product';
  END IF;

  -- If stock was previously deducted, restock old items cleanly first
  IF v_order.stock_deducted THEN
    FOR v_old_item IN
      SELECT * FROM public.order_items WHERE order_id = v_order.id AND product_id IS NOT NULL
    LOOP
      SELECT * INTO v_product FROM public.products WHERE id = v_old_item.product_id FOR UPDATE;
      IF v_product.id IS NOT NULL THEN
        UPDATE public.products
        SET available_stock = available_stock + v_old_item.quantity
        WHERE id = v_product.id;

        INSERT INTO public.stock_movements (
          business_id, product_id, order_id, movement_type,
          quantity_change, previous_stock, new_stock, reason, performed_by
        )
        VALUES (
          v_order.business_id, v_product.id, v_order.id, 'correction',
          v_old_item.quantity, v_product.available_stock, v_product.available_stock + v_old_item.quantity,
          'Order ' || v_order.order_number || ' edited (reconcile old items)', auth.uid()
        );
      END IF;
    END LOOP;
  END IF;

  DELETE FROM public.order_items WHERE order_id = v_order.id;

  v_should_commit := public.is_stock_committed_status(p_order_status);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::NUMERIC(12,2);
    IF v_qty <= 0 OR v_unit_price < 0 THEN
      RAISE EXCEPTION 'Invalid quantity or price';
    END IF;
    v_line_total := ROUND(v_qty * v_unit_price, 2);
    v_subtotal := v_subtotal + v_line_total;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = v_order.business_id
    FOR UPDATE;

    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'Product not found';
    END IF;

    INSERT INTO public.order_items (
      business_id, order_id, product_id, product_name, sku,
      quantity, unit_price, cost_price, line_total, customisation_notes
    )
    VALUES (
      v_order.business_id, v_order.id, v_product.id, v_product.name, v_product.sku,
      v_qty, v_unit_price, v_product.cost_price, v_line_total,
      COALESCE(v_item->>'customisation_notes', '')
    );

    IF v_should_commit THEN
      IF v_product.available_stock < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (available: %, needed: %)',
          v_product.name, v_product.available_stock, v_qty;
      END IF;

      UPDATE public.products
      SET available_stock = available_stock - v_qty
      WHERE id = v_product.id;

      INSERT INTO public.stock_movements (
        business_id, product_id, order_id, movement_type,
        quantity_change, previous_stock, new_stock, reason, performed_by
      )
      VALUES (
        v_order.business_id, v_product.id, v_order.id, 'sale',
        -v_qty, v_product.available_stock, v_product.available_stock - v_qty,
        'Order ' || v_order.order_number || ' edited (' || p_order_status || ')', auth.uid()
      );
    END IF;
  END LOOP;

  v_total_amount := GREATEST(
    ROUND(v_subtotal - GREATEST(COALESCE(p_discount, 0), 0)
      + GREATEST(COALESCE(p_delivery_charges, 0), 0)
      + GREATEST(COALESCE(p_tax_amount, 0), 0), 2),
    0
  );

  IF v_order.payment_status = 'Refunded' THEN
    v_payment_status := 'Refunded';
  ELSIF v_order.paid_amount <= 0 THEN
    v_payment_status := 'Unpaid';
  ELSIF v_order.paid_amount >= v_total_amount THEN
    v_payment_status := 'Paid';
  ELSE
    v_payment_status := 'Partially Paid';
  END IF;

  UPDATE public.orders SET
    order_date = COALESCE(p_order_date, order_date),
    customer_name = trim(p_customer_name),
    mobile_number = regexp_replace(COALESCE(p_mobile_number, ''), '[^0-9+]', '', 'g'),
    whatsapp_number = COALESCE(NULLIF(trim(p_whatsapp_number), ''), mobile_number),
    delivery_address = trim(p_delivery_address),
    pin_code = COALESCE(trim(p_pin_code), ''),
    subtotal = v_subtotal,
    discount = GREATEST(COALESCE(p_discount, 0), 0),
    delivery_charges = GREATEST(COALESCE(p_delivery_charges, 0), 0),
    tax_amount = GREATEST(COALESCE(p_tax_amount, 0), 0),
    total_amount = v_total_amount,
    payment_method = COALESCE(p_payment_method, payment_method),
    payment_status = v_payment_status,
    order_status = p_order_status,
    stock_deducted = v_should_commit,
    courier_partner = COALESCE(p_courier_partner, ''),
    tracking_number = COALESCE(p_tracking_number, ''),
    notes = COALESCE(p_notes, '')
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  -- Keep linked invoice totals synced if present
  UPDATE public.invoices SET
    customer_name = v_order.customer_name,
    customer_phone = v_order.mobile_number,
    billing_address = v_order.delivery_address,
    shipping_address = v_order.delivery_address,
    pin_code = v_order.pin_code,
    subtotal = v_order.subtotal,
    discount = v_order.discount,
    delivery_charges = v_order.delivery_charges,
    tax_amount = v_order.tax_amount,
    grand_total = v_order.total_amount,
    payment_status = v_order.payment_status
  WHERE order_id = v_order.id;

  RETURN v_order;
END;
$$;

-- 7. ATOMIC ORDER DELETE (RESTOCKS IF NEEDED BEFORE DELETING)
CREATE OR REPLACE FUNCTION public.delete_order_atomic(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_item RECORD;
  v_product public.products;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT public.is_business_member(v_order.business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  IF v_order.stock_deducted THEN
    FOR v_item IN
      SELECT * FROM public.order_items WHERE order_id = v_order.id AND product_id IS NOT NULL
    LOOP
      SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
      IF v_product.id IS NOT NULL THEN
        UPDATE public.products
        SET available_stock = available_stock + v_item.quantity
        WHERE id = v_product.id;

        INSERT INTO public.stock_movements (
          business_id, product_id, order_id, movement_type,
          quantity_change, previous_stock, new_stock, reason, performed_by
        )
        VALUES (
          v_order.business_id, v_product.id, NULL, 'cancellation_restock',
          v_item.quantity, v_product.available_stock, v_product.available_stock + v_item.quantity,
          'Deleted order ' || v_order.order_number, auth.uid()
        );
      END IF;
    END LOOP;
  END IF;

  DELETE FROM public.orders WHERE id = v_order.id;
END;
$$;

-- 8. CONCURRENCY-SAFE INVOICE GENERATOR
CREATE OR REPLACE FUNCTION public.generate_invoice_atomic(
  p_order_id UUID,
  p_terms_and_notes TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_existing public.invoices;
  v_business public.businesses;
  v_next_seq BIGINT;
  v_invoice_number TEXT;
  v_invoice public.invoices;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT public.is_business_member(v_order.business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  SELECT * INTO v_existing FROM public.invoices WHERE order_id = p_order_id;
  IF v_existing.id IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_business FROM public.businesses WHERE id = v_order.business_id FOR UPDATE;
  v_next_seq := v_business.invoice_seq + 1;
  v_invoice_number := v_business.invoice_prefix || LPAD(v_next_seq::TEXT, 3, '0');

  UPDATE public.businesses SET invoice_seq = v_next_seq WHERE id = v_business.id;

  INSERT INTO public.invoices (
    business_id, order_id, invoice_number, invoice_date,
    customer_name, customer_phone, billing_address, shipping_address, pin_code,
    subtotal, discount, delivery_charges, tax_amount, grand_total,
    payment_status, gstin_snapshot, terms_and_notes, created_by
  )
  VALUES (
    v_order.business_id, v_order.id, v_invoice_number, NOW(),
    v_order.customer_name, v_order.mobile_number, v_order.delivery_address,
    v_order.delivery_address, v_order.pin_code,
    v_order.subtotal, v_order.discount, v_order.delivery_charges,
    v_order.tax_amount, v_order.total_amount,
    v_order.payment_status, v_business.gstin,
    COALESCE(NULLIF(trim(COALESCE(p_terms_and_notes, '')), ''), v_business.invoice_footer),
    auth.uid()
  )
  RETURNING * INTO v_invoice;

  RETURN v_invoice;
END;
$$;

-- 9. ATOMIC PAYMENT RECORDING
CREATE OR REPLACE FUNCTION public.record_payment_atomic(
  p_order_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_reference_number TEXT DEFAULT '',
  p_notes TEXT DEFAULT '',
  p_is_refund BOOLEAN DEFAULT FALSE
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_invoice_id UUID;
  v_new_paid NUMERIC(12,2);
  v_new_status TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT public.is_business_member(v_order.business_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  SELECT id INTO v_invoice_id FROM public.invoices WHERE order_id = v_order.id;

  INSERT INTO public.payments (
    business_id, order_id, invoice_id, amount, payment_method,
    payment_date, reference_number, notes, is_refund, recorded_by
  )
  VALUES (
    v_order.business_id, v_order.id, v_invoice_id, p_amount, p_payment_method,
    NOW(), COALESCE(p_reference_number, ''), COALESCE(p_notes, ''),
    COALESCE(p_is_refund, FALSE), auth.uid()
  );

  IF p_is_refund THEN
    v_new_paid := GREATEST(v_order.paid_amount - p_amount, 0);
    IF v_new_paid = 0 THEN
      v_new_status := 'Refunded';
    ELSIF v_new_paid >= v_order.total_amount THEN
      v_new_status := 'Paid';
    ELSE
      v_new_status := 'Partially Paid';
    END IF;
  ELSE
    v_new_paid := v_order.paid_amount + p_amount;
    IF v_new_paid >= v_order.total_amount THEN
      v_new_status := 'Paid';
    ELSE
      v_new_status := 'Partially Paid';
    END IF;
  END IF;

  UPDATE public.orders
  SET
    paid_amount = v_new_paid,
    payment_status = v_new_status,
    payment_method = COALESCE(p_payment_method, payment_method)
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  IF v_invoice_id IS NOT NULL THEN
    UPDATE public.invoices SET payment_status = v_new_status WHERE id = v_invoice_id;
  END IF;

  RETURN v_order;
END;
$$;
