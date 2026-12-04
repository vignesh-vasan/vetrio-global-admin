-- ============================================================================
-- VETRIO GLOBAL – BUSINESS MANAGER
-- Migration 005: WhatsApp Business Catalog Tracking Fields
-- ============================================================================

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS wa_catalog_url TEXT NOT NULL DEFAULT '';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS wa_catalog_listed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS wa_catalog_item_url TEXT NOT NULL DEFAULT '';
