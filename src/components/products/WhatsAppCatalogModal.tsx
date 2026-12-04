import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Info,
  ListPlus,
  MessageCircle,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { dataService } from '../../services/dataService';
import {
  PRODUCT_CATEGORY_LABELS,
  type Business,
  type Product,
  type ProductCategory,
} from '../../types/database';
import { formatINR } from '../../utils/formatters';
import {
  buildWhatsAppCatalogBaseUrl,
  exportWhatsAppCatalogCsv,
  parseMetaCatalogCsv,
  parseWhatsAppSharedProductText,
} from '../../utils/whatsappCatalog';
import { Modal } from '../ui/Modal';

interface WhatsAppCatalogModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  business: Business;
  onReload: () => Promise<void>;
}

interface QuickCatalogRow {
  key: string;
  name: string;
  sku: string;
  category: ProductCategory;
  selling_price: number;
  cost_price: number;
  available_stock: number;
  description: string;
  wa_catalog_item_url: string;
}

const CATEGORIES = Object.keys(PRODUCT_CATEGORY_LABELS) as ProductCategory[];

function createEmptyQuickRow(index: number): QuickCatalogRow {
  return {
    key: `${Date.now()}-${index}-${Math.random()}`,
    name: '',
    sku: '',
    category: 'invisible_chains',
    selling_price: 0,
    cost_price: 0,
    available_stock: 10,
    description: '',
    wa_catalog_item_url: '',
  };
}

export function WhatsAppCatalogModal({
  open,
  onClose,
  products,
  business,
  onReload,
}: WhatsAppCatalogModalProps) {
  const { isDemoMode } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<'paste' | 'quick' | 'csv'>('paste');
  const [copied, setCopied] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Smart Paste state
  const [pasteText, setPasteText] = useState('');
  const [pasteName, setPasteName] = useState('');
  const [pasteSku, setPasteSku] = useState('');
  const [pasteCategory, setPasteCategory] = useState<ProductCategory>('invisible_chains');
  const [pastePrice, setPastePrice] = useState(0);
  const [pasteCost, setPasteCost] = useState(0);
  const [pasteStock, setPasteStock] = useState(10);
  const [pasteDesc, setPasteDesc] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [savingPaste, setSavingPaste] = useState(false);

  // Quick Add rows
  const [quickRows, setQuickRows] = useState<QuickCatalogRow[]>(() => [createEmptyQuickRow(1)]);
  const [savingQuick, setSavingQuick] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);

  const catalogUrl = useMemo(() => buildWhatsAppCatalogBaseUrl(business), [business]);
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products]);
  const listedCount = useMemo(
    () => activeProducts.filter((p) => p.wa_catalog_listed).length,
    [activeProducts]
  );

  const handleCopyUrl = async () => {
    if (!catalogUrl) return;
    await navigator.clipboard.writeText(catalogUrl);
    setCopied(true);
    showToast('Catalog link copied', 'success');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleParsePaste = (raw: string) => {
    setPasteText(raw);
    if (!raw.trim()) return;
    const parsed = parseWhatsAppSharedProductText(raw);
    if (parsed.name) setPasteName(parsed.name);
    if (parsed.selling_price > 0) setPastePrice(parsed.selling_price);
    if (parsed.description) setPasteDesc(parsed.description);
    if (parsed.wa_catalog_item_url) setPasteUrl(parsed.wa_catalog_item_url);
    setPasteCategory(parsed.category);
  };

  const handleSavePastedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteName.trim()) {
      showToast('Product name is required', 'error');
      return;
    }
    setSavingPaste(true);
    try {
      const sku =
        pasteSku.trim().toUpperCase() ||
        `VG-WA-${String(products.length + 1).padStart(3, '0')}`;
      await dataService.createProduct(
        business.id,
        {
          name: pasteName.trim(),
          sku,
          category: pasteCategory,
          description: pasteDesc.trim(),
          image_url: '',
          selling_price: Math.max(0, Number(pastePrice) || 0),
          cost_price: Math.max(0, Number(pasteCost) || 0),
          available_stock: Math.max(0, Math.floor(Number(pasteStock) || 0)),
          low_stock_threshold: 5,
          customisation_available: false,
          is_active: true,
          wa_catalog_listed: true,
          wa_catalog_item_url: pasteUrl.trim(),
        },
        isDemoMode
      );
      await onReload();
      setPasteText('');
      setPasteName('');
      setPasteSku('');
      setPastePrice(0);
      setPasteCost(0);
      setPasteStock(10);
      setPasteDesc('');
      setPasteUrl('');
      showToast('Added from WhatsApp Catalog', 'success', `${pasteName.trim()} (${sku})`);
    } catch (err) {
      showToast('Failed to add product', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPaste(false);
    }
  };

  const handleSaveQuickRows = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = quickRows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      showToast('Enter at least one product name', 'error');
      return;
    }

    setSavingQuick(true);
    try {
      const itemsToImport = validRows.map((r, idx) => ({
        sku:
          r.sku.trim().toUpperCase() ||
          `VG-WA-${String(products.length + idx + 1).padStart(3, '0')}`,
        name: r.name.trim(),
        description: r.description.trim(),
        category: r.category,
        selling_price: Math.max(0, Number(r.selling_price) || 0),
        available_stock: Math.max(0, Math.floor(Number(r.available_stock) || 0)),
        image_url: '',
        wa_catalog_item_url: r.wa_catalog_item_url.trim(),
      }));

      const res = await dataService.importCatalogItems(
        business.id,
        products,
        itemsToImport,
        isDemoMode
      );
      await onReload();
      setQuickRows([createEmptyQuickRow(1)]);
      showToast(
        'Catalog items saved',
        'success',
        `${res.created} added, ${res.updated} updated.`
      );
    } catch (err) {
      showToast('Failed to save items', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingQuick(false);
    }
  };

  const handleExportCsv = () => {
    const count = exportWhatsAppCatalogCsv(products, business);
    if (count === 0) {
      showToast('No active products to export', 'error');
      return;
    }
    showToast(`Exported ${count} product(s) to CSV`, 'success');
  };

  const handleCsvFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const parsed = parseMetaCatalogCsv(text);
      if (parsed.length === 0) {
        throw new Error('No valid products found in the selected CSV file.');
      }
      const res = await dataService.importCatalogItems(business.id, products, parsed, isDemoMode);
      await onReload();
      showToast(
        'CSV imported into Products',
        'success',
        `${res.created} added, ${res.updated} updated.`
      );
    } catch (err) {
      showToast('CSV import failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setImportingCsv(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleToggleListed = async (prod: Product) => {
    setTogglingId(prod.id);
    try {
      await dataService.updateProduct(
        prod.id,
        { wa_catalog_listed: !prod.wa_catalog_listed },
        isDemoMode
      );
      await onReload();
    } catch (err) {
      showToast(
        'Could not update catalog flag',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="WhatsApp Business Catalog"
      subtitle="Bring products from your WhatsApp Business app catalog into Vetrio Global"
      size="xl"
    >
      <div className="space-y-5">
        {/* Honest note + Catalog URL */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <MessageCircle className="h-4 w-4 shrink-0" />
                Your WhatsApp Business Catalog Link
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-zinc-200">
                {catalogUrl || 'Add Business Phone in Settings & Team to generate wa.me/c link'}
              </div>
            </div>
            {catalogUrl && (
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-black/40 px-3 py-1.5 font-medium text-white hover:bg-zinc-800"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={catalogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                >
                  Open Catalog <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-[#151821] px-3.5 py-2.5 text-[11px] text-zinc-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
            <span>
              WhatsApp Business mobile app catalogs do not offer an automatic external API without a
              Meta Business Account. To copy an item here in 5 seconds, forward/copy the item from
              your WhatsApp Catalog and paste it below, or use the Quick Add grid.
            </span>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-800 bg-[#0B0C0F] p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('paste')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${
              tab === 'paste' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" /> Smart Paste from WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setTab('quick')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${
              tab === 'quick' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ListPlus className="h-3.5 w-3.5" /> Quick Add Multiple
          </button>
          <button
            type="button"
            onClick={() => setTab('csv')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold ${
              tab === 'csv' ? 'bg-[#D4AF37] text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Upload className="h-3.5 w-3.5" /> CSV Import / Export
          </button>
        </div>

        {tab === 'paste' && (
          <form
            onSubmit={handleSavePastedProduct}
            className="grid gap-4 rounded-xl border border-zinc-800 bg-[#151821] p-4 md:grid-cols-2"
          >
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#E5C76B] uppercase">
                1. Paste Copied WhatsApp Product Text / Link
              </label>
              <textarea
                rows={7}
                value={pasteText}
                onChange={(e) => handleParsePaste(e.target.value)}
                placeholder={`Example: Copy/share a catalog item from WhatsApp:\n\nCrystal Solitaire Invisible Chain\n₹499\nAnti-tarnish transparent chain\nhttps://wa.me/p/123456/918122544415`}
                className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] p-3 text-xs leading-relaxed text-white focus:border-[#D4AF37] focus:outline-none"
              />
              <p className="text-[11px] text-zinc-400">
                Automatically detects product name, ₹ price, description, category, and{' '}
                <code>wa.me/p/...</code> link.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="font-semibold text-white uppercase">2. Review &amp; Save</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] text-zinc-400">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={pasteName}
                    onChange={(e) => setPasteName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">SKU (auto if blank)</label>
                  <input
                    type="text"
                    value={pasteSku}
                    onChange={(e) => setPasteSku(e.target.value)}
                    placeholder={`VG-WA-${String(products.length + 1).padStart(3, '0')}`}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white uppercase focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Category</label>
                  <select
                    value={pasteCategory}
                    onChange={(e) => setPasteCategory(e.target.value as ProductCategory)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PRODUCT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Selling Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={pastePrice}
                    onChange={(e) => setPastePrice(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Cost Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={pasteCost}
                    onChange={(e) => setPasteCost(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Opening Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={pasteStock}
                    onChange={(e) => setPasteStock(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">WA Item Link</label>
                  <input
                    type="url"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                    placeholder="https://wa.me/p/..."
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] text-zinc-400">Description</label>
                  <input
                    type="text"
                    value={pasteDesc}
                    onChange={(e) => setPasteDesc(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPaste}
                className="mt-1 w-full rounded-lg bg-[#D4AF37] py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
              >
                {savingPaste ? 'Adding...' : 'Add Product to Website & Mark WA Listed'}
              </button>
            </div>
          </form>
        )}

        {tab === 'quick' && (
          <form
            onSubmit={handleSaveQuickRows}
            className="space-y-3 rounded-xl border border-zinc-800 bg-[#151821] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#E5C76B] uppercase">
                  Quick-Add Multiple WhatsApp Catalog Items
                </div>
                <p className="text-[11px] text-zinc-400">
                  Enter multiple items from your phone&apos;s WhatsApp Catalog at once.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setQuickRows((prev) => [...prev, createEmptyQuickRow(prev.length + 1)])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-semibold text-[#F5E7B2] hover:bg-[#D4AF37]/25"
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </button>
            </div>

            <div className="space-y-2">
              {quickRows.map((row, idx) => (
                <div
                  key={row.key}
                  className="grid gap-2 rounded-xl border border-zinc-800 bg-[#0F1117] p-2.5 sm:grid-cols-12 sm:items-center"
                >
                  <input
                    type="text"
                    placeholder={`Product Name * (#${idx + 1})`}
                    value={row.name}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r))
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none sm:col-span-3"
                  />
                  <input
                    type="text"
                    placeholder="SKU (auto)"
                    value={row.sku}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, sku: e.target.value } : r))
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-xs text-white uppercase focus:border-[#D4AF37] focus:outline-none sm:col-span-2"
                  />
                  <select
                    value={row.category}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, category: e.target.value as ProductCategory }
                            : r
                        )
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2 py-1.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none sm:col-span-2"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PRODUCT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Price ₹"
                    value={row.selling_price || ''}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, selling_price: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2 py-1.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none sm:col-span-1"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Stock"
                    value={row.available_stock}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, available_stock: Math.max(0, Number(e.target.value)) }
                            : r
                        )
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2 py-1.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none sm:col-span-1"
                  />
                  <input
                    type="url"
                    placeholder="wa.me/p/... (optional)"
                    value={row.wa_catalog_item_url}
                    onChange={(e) =>
                      setQuickRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key ? { ...r, wa_catalog_item_url: e.target.value } : r
                        )
                      )
                    }
                    className="rounded-lg border border-zinc-700 bg-[#0B0C0F] px-2.5 py-1.5 text-xs text-white focus:border-[#D4AF37] focus:outline-none sm:col-span-2"
                  />
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={quickRows.length === 1}
                      onClick={() =>
                        setQuickRows((prev) => prev.filter((r) => r.key !== row.key))
                      }
                      className="rounded p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingQuick}
                className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
              >
                {savingQuick ? 'Saving...' : 'Save All to Products'}
              </button>
            </div>
          </form>
        )}

        {tab === 'csv' && (
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#151821] p-4 text-xs">
            <div className="font-semibold text-[#E5C76B] uppercase">Bulk CSV Import / Export</div>
            <p className="text-zinc-300">
              Upload a CSV spreadsheet (with columns <code>title</code> or <code>name</code>,{' '}
              <code>sku</code>, <code>price</code>, <code>inventory</code>) or export your current
              active catalog.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileImport}
                className="hidden"
              />
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5 text-[#D4AF37]" />
                {importingCsv ? 'Importing...' : 'Import CSV'}
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 font-semibold text-black hover:bg-[#E5C76B]"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV ({activeProducts.length})
              </button>
            </div>
          </div>
        )}

        {/* Product Sync Table */}
        <div className="max-h-60 overflow-y-auto rounded-xl border border-zinc-800">
          <div className="flex items-center justify-between border-b border-zinc-800 bg-[#161922] px-4 py-2 text-[11px] text-zinc-400">
            <span>Website Products Linked to WhatsApp Catalog</span>
            <span>
              {listedCount} of {activeProducts.length} marked Listed
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#161922] text-zinc-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Product (SKU)</th>
                <th className="px-4 py-2.5 font-medium">Price</th>
                <th className="px-4 py-2.5 font-medium">Stock</th>
                <th className="px-4 py-2.5 text-right font-medium">WA Catalog Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800 bg-[#111319]">
              {activeProducts.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-white">{p.name}</div>
                    <div className="font-mono text-[11px] text-zinc-400">{p.sku}</div>
                  </td>
                  <td className="px-4 py-2.5 text-white">{formatINR(p.selling_price)}</td>
                  <td className="px-4 py-2.5">
                    {p.available_stock > 0 ? (
                      <span className="text-emerald-400">In Stock ({p.available_stock})</span>
                    ) : (
                      <span className="text-rose-400">Out of Stock</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={togglingId === p.id}
                      onClick={() => handleToggleListed(p)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        p.wa_catalog_listed
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-800/70 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {p.wa_catalog_listed && <CheckCircle2 className="h-3 w-3" />}
                      {p.wa_catalog_listed ? 'Listed' : 'Mark Listed'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
