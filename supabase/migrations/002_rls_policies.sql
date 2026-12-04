-- ============================================================================
-- VETRIO GLOBAL – BUSINESS MANAGER
-- Migration 002: Row Level Security (RLS) & Access Helper Functions
-- ============================================================================

-- Helper: Check if current authenticated user is an active member of business
CREATE OR REPLACE FUNCTION public.is_business_member(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = p_business_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
  );
$$;

-- Helper: Check if current authenticated user is an active OWNER of business
CREATE OR REPLACE FUNCTION public.is_business_owner(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = p_business_id
      AND bm.user_id = auth.uid()
      AND bm.role = 'owner'
      AND bm.status = 'active'
  );
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- PROFILES policies
CREATE POLICY "profiles_select_self_or_teammate"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.business_members bm1
      JOIN public.business_members bm2 ON bm1.business_id = bm2.business_id
      WHERE bm1.user_id = auth.uid()
        AND bm1.status = 'active'
        AND bm2.user_id = profiles.id
    )
  );

CREATE POLICY "profiles_update_self"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- BUSINESSES policies
CREATE POLICY "businesses_select_member"
  ON public.businesses FOR SELECT
  TO authenticated
  USING (public.is_business_member(id));

-- Only owners can update critical business settings
CREATE POLICY "businesses_update_owner"
  ON public.businesses FOR UPDATE
  TO authenticated
  USING (public.is_business_owner(id))
  WITH CHECK (public.is_business_owner(id));

-- BUSINESS_MEMBERS policies
CREATE POLICY "business_members_select_member"
  ON public.business_members FOR SELECT
  TO authenticated
  USING (public.is_business_member(business_id));

-- Only owners can manage team members
CREATE POLICY "business_members_insert_owner"
  ON public.business_members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_business_owner(business_id));

CREATE POLICY "business_members_update_owner"
  ON public.business_members FOR UPDATE
  TO authenticated
  USING (public.is_business_owner(business_id))
  WITH CHECK (public.is_business_owner(business_id));

CREATE POLICY "business_members_delete_owner"
  ON public.business_members FOR DELETE
  TO authenticated
  USING (public.is_business_owner(business_id) AND user_id <> auth.uid());

-- BUSINESS_INVITATIONS policies (Owner only, plus invitee can see own invite by email)
CREATE POLICY "business_invitations_select"
  ON public.business_invitations FOR SELECT
  TO authenticated
  USING (
    public.is_business_owner(business_id)
    OR lower(email) = lower(coalesce(auth.jwt()->>'email', ''))
  );

CREATE POLICY "business_invitations_manage_owner"
  ON public.business_invitations FOR ALL
  TO authenticated
  USING (public.is_business_owner(business_id))
  WITH CHECK (public.is_business_owner(business_id));

-- CUSTOMERS policies (Both Owner & Partner)
CREATE POLICY "customers_member_all"
  ON public.customers FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- PRODUCTS policies (Both Owner & Partner)
CREATE POLICY "products_member_all"
  ON public.products FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- ORDERS policies (Both Owner & Partner)
CREATE POLICY "orders_member_all"
  ON public.orders FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- ORDER_ITEMS policies (Both Owner & Partner)
CREATE POLICY "order_items_member_all"
  ON public.order_items FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- INVOICES policies (Both Owner & Partner)
CREATE POLICY "invoices_member_all"
  ON public.invoices FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- PAYMENTS policies (Both Owner & Partner)
CREATE POLICY "payments_member_all"
  ON public.payments FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- EXPENSES policies (Both Owner & Partner)
CREATE POLICY "expenses_member_all"
  ON public.expenses FOR ALL
  TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- STOCK_MOVEMENTS policies (Read + Insert by members; immutable audit trail)
CREATE POLICY "stock_movements_member_select"
  ON public.stock_movements FOR SELECT
  TO authenticated
  USING (public.is_business_member(business_id));

CREATE POLICY "stock_movements_member_insert"
  ON public.stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (public.is_business_member(business_id));
