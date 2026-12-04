-- ============================================================================
-- VETRIO GLOBAL – BUSINESS MANAGER
-- Migration 006: Two-Way Meta / WhatsApp Business Catalog Sync Metadata
-- ============================================================================

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS meta_catalog_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS wa_last_catalog_sync_at TIMESTAMPTZ;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS wa_catalog_item_id TEXT NOT NULL DEFAULT '';
