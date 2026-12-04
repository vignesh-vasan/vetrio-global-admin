-- ============================================================================
-- VETRIO GLOBAL – DEVELOPMENT ONLY SEED DATA
-- Run manually in Supabase SQL Editor AFTER creating at least one business
-- via onboarding/signup. Never run automatically in production.
-- ============================================================================

DO $$
DECLARE
  v_biz_id UUID;
  v_p1 UUID;
  v_p2 UUID;
  v_p3 UUID;
  v_p4 UUID;
  v_p5 UUID;
BEGIN
  SELECT id INTO v_biz_id FROM public.businesses LIMIT 1;
  IF v_biz_id IS NULL THEN
    RAISE EXCEPTION 'No business found. Sign up and create Vetrio Global first.';
  END IF;

  -- Sample Jewellery Products
  INSERT INTO public.products (business_id, name, sku, category, description, selling_price, cost_price, available_stock, low_stock_threshold, customisation_available)
  VALUES
    (v_biz_id, 'Crystal Solitaire Invisible Chain', 'VG-IC-001', 'invisible_chains', 'Minimalist nylon transparent invisible chain with CZ crystal solitaire pendant.', 499, 145, 42, 8, TRUE),
    (v_biz_id, 'Kundan Pearl Layered Necklace', 'VG-NK-002', 'necklaces', 'Traditional gold-plated Kundan choker with freshwater pearl drops.', 1499, 520, 14, 5, TRUE),
    (v_biz_id, 'Chandbali Jhumka Earrings', 'VG-ER-003', 'earrings', 'Antique gold finish Chandbali jhumkas with meenakari accents.', 699, 210, 4, 6, FALSE),
    (v_biz_id, 'Evil Eye Sterling Anklet Pair', 'VG-AK-004', 'anklets', 'Delicate chain anklet pair with Turkish evil eye charm.', 549, 165, 25, 5, FALSE),
    (v_biz_id, 'Rose Gold Tennis Cuff Bracelet', 'VG-BR-005', 'bracelets', 'Anti-tarnish rose gold plated bracelet with AAA zircon stones.', 799, 260, 19, 5, TRUE)
  ON CONFLICT (business_id, sku) DO NOTHING;

  SELECT id INTO v_p1 FROM public.products WHERE business_id = v_biz_id AND sku = 'VG-IC-001';
  SELECT id INTO v_p2 FROM public.products WHERE business_id = v_biz_id AND sku = 'VG-NK-002';
  SELECT id INTO v_p3 FROM public.products WHERE business_id = v_biz_id AND sku = 'VG-ER-003';
  SELECT id INTO v_p4 FROM public.products WHERE business_id = v_biz_id AND sku = 'VG-AK-004';
  SELECT id INTO v_p5 FROM public.products WHERE business_id = v_biz_id AND sku = 'VG-BR-005';

  -- Sample Expenses
  INSERT INTO public.expenses (business_id, expense_date, category, amount, description, receipt_reference)
  VALUES
    (v_biz_id, CURRENT_DATE - INTERVAL '5 days', 'Packaging', 1850, 'Velvet jewellery boxes & bubble mailers (200 pcs)', 'RCP-PKG-101'),
    (v_biz_id, CURRENT_DATE - INTERVAL '3 days', 'Shipping', 1240, 'Delhivery & BlueDart surface dispatch batch', 'DEL-INV-882'),
    (v_biz_id, CURRENT_DATE - INTERVAL '2 days', 'Advertising', 2500, 'Instagram & WhatsApp Click-to-Chat campaign', 'META-AD-441');
END $$;
