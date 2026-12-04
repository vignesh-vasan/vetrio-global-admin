# VETRIO GLOBAL — Business Manager

A private, production-ready internal business management admin panel built for **Vetrio Global** (Indian jewellery & ecommerce manufacturing business) to manage WhatsApp orders, PDF invoices, WhatsApp sharing, product inventory, stock movements, payments, expenses, customers, and profit/loss analytics.

## Tech Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS v4, React Router v6, Lucide React
- **PDF & Charts**: jsPDF + jsPDF-AutoTable (`VG-INV-001` format), Recharts
- **Database & Auth**: Supabase PostgreSQL, Supabase Auth, Row Level Security (RLS), atomic PostgreSQL RPCs
- **Deployment**: Vercel

---

## 1. Supabase Setup Instructions

### Step A: Create Project & Run SQL Migrations
1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the migration scripts in order:
   1. `supabase/migrations/001_initial_schema.sql` — Creates `profiles`, `businesses`, `business_members`, `business_invitations`, `customers`, `products`, `orders`, `order_items`, `invoices`, `payments`, `expenses`, and `stock_movements` with UUID primary keys, indexes, and constraints.
   2. `supabase/migrations/002_rls_policies.sql` — Enables Row Level Security on every table and scopes all data by `business_id` using `is_business_member()` and `is_business_owner()`.
   3. `supabase/migrations/003_atomic_rpcs.sql` — Creates concurrency-safe atomic PostgreSQL functions for order creation (`create_order_atomic`), order status updates without double stock deduction (`update_order_status_atomic`), invoice generation (`generate_invoice_atomic`), payment recording (`record_payment_atomic`), and stock adjustments (`adjust_stock_atomic`).
   4. `supabase/migrations/004_grants_and_profile_backfill.sql` — Grants required `authenticated` role permissions on tables/functions and backfills `profiles`.
   5. `supabase/migrations/005_whatsapp_catalog_fields.sql` — Adds WhatsApp Business Catalog link and per-product listing tracking fields.
   6. `supabase/migrations/006_meta_catalog_sync.sql` — Adds `meta_catalog_id`, `wa_last_catalog_sync_at`, and `wa_catalog_item_id` for two-way Meta/WhatsApp Catalog sync.

### Optional: Live Two-Way WhatsApp / Meta Catalog Sync
To pull products added in Meta/WhatsApp Catalog automatically into the website (and push website products back to Meta):
1. Connect your WhatsApp Business catalog to a **Meta Commerce Catalog** in Meta Business Suite.
2. Deploy the Supabase Edge Function:
   ```bash
   supabase functions deploy whatsapp-catalog-sync
   supabase secrets set META_ACCESS_TOKEN=your_meta_system_user_token META_CATALOG_ID=your_catalog_id
   ```
3. Enter your **Meta / WhatsApp Catalog ID** in **Settings & Team** and click **WhatsApp Catalog → Pull from WhatsApp Catalog** on the **Products & Stock** page.

### Step B: Configure Environment Variables
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your **public** Supabase keys (found in **Project Settings → API**):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   VITE_ENABLE_DEV_DEMO=false
   ```
   > **Security Note:** Never put `SUPABASE_SERVICE_ROLE_KEY` in `.env` or anywhere in frontend code.

### Step C: First Owner Onboarding & Inviting Partners
1. Start the app locally (`npm run dev`), go to `/login`, switch to **Partner / Owner Sign Up**, and create the **Owner** account.
2. Complete the **Initialize Vetrio Global Workspace** form. You are automatically assigned the `owner` role.
3. To invite business partners, go to **Settings & Team → Invite Business Partner**:
   - Enter the partner's name, email, and optionally an initial password (min 8 chars).
   - If an initial password is provided, the app uses an isolated non-persisted Supabase Auth client so your Owner session stays active. Otherwise, the partner simply signs up at `/login` with their invited email and is automatically linked to Vetrio Global via `accept_pending_invitations()`.
4. *(Optional Development Seed Data)*: After completing Owner onboarding, you may run `supabase/seed_dev.sql` manually in the Supabase SQL Editor to populate sample jewellery products and expenses for testing.

---

## 2. Local Development & Testing

```bash
# Install dependencies
npm install

# Run unit tests (order calculations, invoice totals, stock transitions, +91 WhatsApp URLs)
npm test

# Run development server
npm run dev

# Build production bundle
npm run build
```

### Optional Dev-Only Sandbox Mode
If you want to preview the UI locally before connecting Supabase credentials, set `VITE_ENABLE_DEV_DEMO=true` in `.env` (works **only** in `npm run dev`, never in production builds).

---

## 3. Vercel Deployment Instructions

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the repository into [Vercel](https://vercel.com) (Framework Preset: **Vite**).
3. Add the following Environment Variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - *(Do not set `VITE_ENABLE_DEV_DEMO=true` in production.)*
4. `vercel.json` is already included to rewrite SPA routes cleanly to `/index.html`.
5. Deploy! In your Supabase Dashboard under **Authentication → URL Configuration**, add your Vercel deployment URL to **Site URL** and **Redirect URLs**.
