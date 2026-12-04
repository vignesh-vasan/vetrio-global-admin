import {
  PRODUCT_CATEGORY_LABELS,
  type Business,
  type Product,
  type ProductCategory,
} from '../types/database';
import { exportToCSV, formatINR, getISTDateInputValue, normalizeIndianDigits } from './formatters';

/**
 * Builds the public WhatsApp Business Catalog URL (https://wa.me/c/91XXXXXXXXXX)
 * using either the custom catalog URL saved in Settings or the business phone.
 */
export function buildWhatsAppCatalogBaseUrl(business: Pick<Business, 'phone' | 'wa_catalog_url'>): string | null {
  const custom = (business.wa_catalog_url || '').trim();
  if (custom) {
    return custom.startsWith('http') ? custom : `https://${custom}`;
  }
  const digits = normalizeIndianDigits(business.phone || '');
  if (digits.length >= 10) {
    return `https://wa.me/c/${digits}`;
  }
  return null;
}

/**
 * Generates Meta Commerce Manager / WhatsApp Business Catalog compliant CSV rows.
 * Docs spec: id, title, description, availability, condition, price, link, image_link, brand, inventory
 */
export function buildMetaCatalogCsvRows(
  products: Product[],
  business: Pick<Business, 'name' | 'phone' | 'wa_catalog_url'>
): Array<Record<string, string | number>> {
  const catalogFallbackUrl = buildWhatsAppCatalogBaseUrl(business) || 'https://wa.me';
  const brandName = (business.name || 'Vetrio Global').trim();

  return products
    .filter((p) => p.is_active)
    .map((p) => {
      const availability = p.available_stock > 0 ? 'in stock' : 'out of stock';
      const itemLink = (p.wa_catalog_item_url || '').trim() || catalogFallbackUrl;
      const categoryLabel = PRODUCT_CATEGORY_LABELS[p.category] || 'Jewellery';
      const descParts = [
        p.description?.trim() || `${p.name} (${categoryLabel}) by ${brandName}`,
        p.customisation_available ? 'Customisation available on request.' : '',
      ].filter(Boolean);

      return {
        id: p.sku,
        title: p.name,
        description: descParts.join(' '),
        availability,
        condition: 'new',
        price: `${p.selling_price.toFixed(2)} INR`,
        link: itemLink,
        image_link: (p.image_url || '').trim(),
        brand: brandName,
        google_product_category: 'Apparel & Accessories > Jewelry',
        product_type: categoryLabel,
        inventory: Math.max(0, p.available_stock),
      };
    });
}

export function exportWhatsAppCatalogCsv(
  products: Product[],
  business: Pick<Business, 'name' | 'phone' | 'wa_catalog_url'>
): number {
  const rows = buildMetaCatalogCsvRows(products, business);
  if (rows.length === 0) return 0;
  const today = getISTDateInputValue();
  exportToCSV(`vetrio-whatsapp-catalog-${today}.csv`, rows);
  return rows.length;
}

/**
 * Builds a pre-filled WhatsApp share message URL for a product card.
 */
export function buildProductWhatsAppShareUrl(
  product: Product,
  business: Pick<Business, 'name' | 'phone' | 'wa_catalog_url'>
): string {
  const brand = business.name || 'Vetrio Global';
  const stockNote =
    product.available_stock > 0 ? 'In Stock (Ready to Dispatch)' : 'Currently Out of Stock';
  const catalogLink =
    (product.wa_catalog_item_url || '').trim() || buildWhatsAppCatalogBaseUrl(business);

  const lines = [
    `*${product.name}*`,
    `Brand: ${brand} • SKU: ${product.sku}`,
    `Price: *${formatINR(product.selling_price)}*`,
    `Availability: ${stockNote}`,
    product.customisation_available ? 'Customisation: Available on request' : '',
    product.description ? `\n${product.description}` : '',
    catalogLink ? `\nView in WhatsApp Catalog: ${catalogLink}` : '',
  ].filter(Boolean);

  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export interface ImportedCatalogItem {
  sku: string;
  name: string;
  description: string;
  category: ProductCategory;
  selling_price: number;
  available_stock: number;
  image_url: string;
  wa_catalog_item_url: string;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function inferProductCategory(name: string, description = '', productType = ''): ProductCategory {
  const hay = `${name} ${description} ${productType}`.toLowerCase();
  if (hay.includes('invisible')) return 'invisible_chains';
  if (hay.includes('necklace') || hay.includes('choker') || hay.includes('haram')) return 'necklaces';
  if (hay.includes('earring') || hay.includes('jhumka') || hay.includes('stud')) return 'earrings';
  if (hay.includes('anklet') || hay.includes('payal')) return 'anklets';
  if (hay.includes('bracelet') || hay.includes('bangle') || hay.includes('cuff')) return 'bracelets';
  return 'other';
}

export function parseMetaCatalogCsv(csvText: string): ImportedCatalogItem[] {
  const clean = csvText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const idIdx = idx(['id', 'retailer_id', 'sku']);
  const titleIdx = idx(['title', 'name']);
  const descIdx = idx(['description']);
  const priceIdx = idx(['price']);
  const availIdx = idx(['availability']);
  const invIdx = idx(['inventory', 'quantity', 'stock']);
  const imgIdx = idx(['image_link', 'image_url', 'image']);
  const linkIdx = idx(['link', 'url']);
  const typeIdx = idx(['product_type', 'category']);

  if (titleIdx === -1) {
    throw new Error('CSV must include a "title" or "name" column.');
  }

  const items: ImportedCatalogItem[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const name = (cols[titleIdx] || '').trim();
    if (!name) continue;
    const rawId = idIdx >= 0 ? cols[idIdx] : '';
    const sku = (rawId || `WA-${i}`).trim().toUpperCase();
    const desc = descIdx >= 0 ? cols[descIdx] || '' : '';
    const priceRaw = priceIdx >= 0 ? cols[priceIdx] || '0' : '0';
    const priceNum = Number(priceRaw.replace(/[^0-9.]/g, '')) || 0;
    const availRaw = availIdx >= 0 ? (cols[availIdx] || '').toLowerCase() : 'in stock';
    const invRaw = invIdx >= 0 ? Number(cols[invIdx]) : NaN;
    const stock = Number.isFinite(invRaw)
      ? Math.max(0, Math.floor(invRaw))
      : availRaw.includes('out')
      ? 0
      : 10;
    const imageUrl = imgIdx >= 0 ? cols[imgIdx] || '' : '';
    const itemUrl = linkIdx >= 0 ? cols[linkIdx] || '' : '';
    const productType = typeIdx >= 0 ? cols[typeIdx] || '' : '';

    items.push({
      sku,
      name,
      description: desc,
      category: inferProductCategory(name, desc, productType),
      selling_price: Math.round(priceNum * 100) / 100,
      available_stock: stock,
      image_url: imageUrl,
      wa_catalog_item_url: itemUrl,
    });
  }
  return items;
}

export interface ParsedWhatsAppShareText {
  name: string;
  selling_price: number;
  description: string;
  wa_catalog_item_url: string;
  category: ProductCategory;
}

/**
 * Parses text copied or shared directly from a WhatsApp Business catalog product
 * (e.g. product title, ₹/Rs price, description, and https://wa.me/p/... link).
 */
export function parseWhatsAppSharedProductText(rawText: string): ParsedWhatsAppShareText {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let waUrl = '';
  let price = 0;
  const nonMetaLines: string[] = [];

  for (const line of lines) {
    const urlMatch = line.match(/https?:\/\/wa\.me\/p\/[^\s]+/i);
    if (urlMatch && !waUrl) {
      waUrl = urlMatch[0];
      const stripped = line.replace(urlMatch[0], '').trim();
      if (!stripped) continue;
    }

    // Match lines like "₹499", "₹1,499.00", "INR 599", "Rs. 699"
    const priceMatch = line.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (priceMatch && price === 0) {
      const parsedPrice = Number(priceMatch[1].replace(/,/g, ''));
      if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
        price = Math.round(parsedPrice * 100) / 100;
      }
      // If line is purely price, skip adding it to name/description
      if (line.replace(priceMatch[0], '').replace(/[:\-–|]/g, '').trim() === '') {
        continue;
      }
    }

    nonMetaLines.push(line.replace(/^\*|\*$/g, '').trim());
  }

  const name = nonMetaLines[0] || '';
  const description = nonMetaLines.slice(1).join(' ');

  return {
    name,
    selling_price: price,
    description,
    wa_catalog_item_url: waUrl,
    category: inferProductCategory(name, description),
  };
}
