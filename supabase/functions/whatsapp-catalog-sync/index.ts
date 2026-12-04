// Supabase Edge Function: Two-way sync between Vetrio Global products and Meta/WhatsApp Business Catalog.
// Deploy with:
//   supabase functions deploy whatsapp-catalog-sync
//   supabase secrets set META_ACCESS_TOKEN=your_meta_system_user_token META_CATALOG_ID=your_catalog_id

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface MetaProductNode {
  id: string;
  retailer_id?: string;
  name?: string;
  description?: string;
  price?: string;
  currency?: string;
  availability?: string;
  image_url?: string;
  url?: string;
  inventory?: number;
}

function parseMetaPrice(priceRaw?: string): number {
  if (!priceRaw) return 0;
  // Meta Graph API returns either "499.00 INR" or "₹499.00"
  const numeric = priceRaw.replace(/[^0-9.]/g, '');
  const parsed = Number(numeric);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function inferCategory(name: string, description: string): string {
  const hay = `${name} ${description}`.toLowerCase();
  if (hay.includes('invisible')) return 'invisible_chains';
  if (hay.includes('necklace') || hay.includes('choker') || hay.includes('haram')) return 'necklaces';
  if (hay.includes('earring') || hay.includes('jhumka') || hay.includes('stud')) return 'earrings';
  if (hay.includes('anklet') || hay.includes('payal')) return 'anklets';
  if (hay.includes('bracelet') || hay.includes('bangle') || hay.includes('cuff')) return 'bracelets';
  return 'other';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const metaAccessToken = Deno.env.get('META_ACCESS_TOKEN');
    const envCatalogId = Deno.env.get('META_CATALOG_ID');

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify caller identity using their JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized user session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const businessId = body?.businessId as string | undefined;
    const action = (body?.action as 'pull' | 'push') || 'pull';

    if (!businessId) {
      return new Response(JSON.stringify({ error: 'businessId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Check caller is an active member of this business
    const { data: member } = await adminClient
      .from('business_members')
      .select('id, role')
      .eq('business_id', businessId)
      .eq('user_id', userData.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!member) {
      return new Response(JSON.stringify({ error: 'Access denied for this business' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: business, error: bizErr } = await adminClient
      .from('businesses')
      .select('*')
      .eq('id', businessId)
      .single();

    if (bizErr || !business) {
      return new Response(JSON.stringify({ error: 'Business not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const catalogId = (business.meta_catalog_id || envCatalogId || '').trim();

    if (!metaAccessToken || !catalogId) {
      return new Response(
        JSON.stringify({
          error:
            'Meta Catalog API credentials are not configured. Set META_ACCESS_TOKEN and META_CATALOG_ID in Supabase Edge Function secrets (and Meta Catalog ID in Settings).',
          code: 'META_NOT_CONFIGURED',
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (action === 'pull') {
      const fields = 'id,retailer_id,name,description,price,currency,availability,image_url,url,inventory';
      let nextUrl: string | null =
        `https://graph.facebook.com/v21.0/${encodeURIComponent(catalogId)}/products?fields=${fields}&limit=100`;

      const fetched: MetaProductNode[] = [];
      while (nextUrl) {
        const metaRes = await fetch(nextUrl, {
          headers: { Authorization: `Bearer ${metaAccessToken}` },
        });
        const metaJson = await metaRes.json();
        if (!metaRes.ok) {
          throw new Error(metaJson?.error?.message || 'Meta Graph API pull failed');
        }
        if (Array.isArray(metaJson.data)) {
          fetched.push(...metaJson.data);
        }
        nextUrl = metaJson?.paging?.next || null;
      }

      let createdCount = 0;
      let updatedCount = 0;

      for (const item of fetched) {
        const sku = (item.retailer_id || `WA-${item.id}`).trim().toUpperCase();
        const title = (item.name || sku).trim();
        const desc = (item.description || '').trim();
        const sellingPrice = parseMetaPrice(item.price);
        const stockFromMeta =
          typeof item.inventory === 'number'
            ? Math.max(0, Math.floor(item.inventory))
            : item.availability === 'in stock'
            ? 10
            : 0;

        // Match existing product by wa_catalog_item_id or SKU
        const { data: existing } = await adminClient
          .from('products')
          .select('id, available_stock')
          .eq('business_id', businessId)
          .or(`wa_catalog_item_id.eq.${item.id},sku.eq.${sku}`)
          .maybeSingle();

        if (existing) {
          await adminClient
            .from('products')
            .update({
              name: title,
              description: desc,
              image_url: item.image_url || '',
              selling_price: sellingPrice > 0 ? sellingPrice : undefined,
              wa_catalog_listed: true,
              wa_catalog_item_id: item.id,
              wa_catalog_item_url: item.url || '',
              is_active: true,
            })
            .eq('id', existing.id);
          updatedCount += 1;
        } else {
          const { data: inserted, error: insErr } = await adminClient
            .from('products')
            .insert({
              business_id: businessId,
              name: title,
              sku,
              category: inferCategory(title, desc),
              description: desc,
              image_url: item.image_url || '',
              selling_price: sellingPrice,
              cost_price: 0,
              available_stock: stockFromMeta,
              low_stock_threshold: 5,
              customisation_available: false,
              is_active: true,
              wa_catalog_listed: true,
              wa_catalog_item_id: item.id,
              wa_catalog_item_url: item.url || '',
            })
            .select('id')
            .single();

          if (insErr) throw new Error(insErr.message);

          if (stockFromMeta > 0 && inserted) {
            await adminClient.from('stock_movements').insert({
              business_id: businessId,
              product_id: inserted.id,
              movement_type: 'purchase',
              quantity_change: stockFromMeta,
              previous_stock: 0,
              new_stock: stockFromMeta,
              reason: 'Imported from WhatsApp Business Catalog',
              performed_by: userData.user.id,
            });
          }
          createdCount += 1;
        }
      }

      await adminClient
        .from('businesses')
        .update({ wa_last_catalog_sync_at: new Date().toISOString() })
        .eq('id', businessId);

      return new Response(
        JSON.stringify({
          ok: true,
          action: 'pull',
          totalFetched: fetched.length,
          createdCount,
          updatedCount,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // PUSH active products to Meta Commerce / WhatsApp Catalog
    const { data: activeProducts, error: prodErr } = await adminClient
      .from('products')
      .select('*')
      .eq('business_id', businessId)
      .eq('is_active', true);

    if (prodErr) throw new Error(prodErr.message);

    const requests = (activeProducts || [])
      .filter((p) => Boolean(p.image_url))
      .map((p) => ({
        method: 'UPSERT',
        retailer_id: p.sku,
        data: {
          name: p.name,
          description: p.description || p.name,
          availability: p.available_stock > 0 ? 'in stock' : 'out of stock',
          condition: 'new',
          price: Math.round(Number(p.selling_price) * 100), // minor units (paise) for items_batch
          currency: 'INR',
          image_url: p.image_url,
          url: p.wa_catalog_item_url || business.wa_catalog_url || 'https://wa.me',
          brand: business.name || 'Vetrio Global',
          inventory: Math.max(0, Number(p.available_stock)),
        },
      }));

    if (requests.length === 0) {
      return new Response(
        JSON.stringify({
          error: 'No active products with valid Image URLs to push to Meta Catalog.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const batchRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(catalogId)}/items_batch`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${metaAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ item_type: 'PRODUCT_ITEM', requests }),
      }
    );
    const batchJson = await batchRes.json();
    if (!batchRes.ok) {
      throw new Error(batchJson?.error?.message || 'Meta Graph API push failed');
    }

    await adminClient
      .from('products')
      .update({ wa_catalog_listed: true })
      .eq('business_id', businessId)
      .eq('is_active', true)
      .neq('image_url', '');

    await adminClient
      .from('businesses')
      .update({ wa_last_catalog_sync_at: new Date().toISOString() })
      .eq('id', businessId);

    return new Response(
      JSON.stringify({
        ok: true,
        action: 'push',
        pushedCount: requests.length,
        handles: batchJson.handles || [],
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Catalog sync error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
