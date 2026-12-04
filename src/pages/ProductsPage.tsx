import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownUp,
  History,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Store,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import {
  PRODUCT_CATEGORY_LABELS,
  type Product,
  type ProductCategory,
  type StockMovementType,
} from '../types/database';
import { formatDateIST, formatINR } from '../utils/formatters';
import { buildProductWhatsAppShareUrl } from '../utils/whatsappCatalog';
import { StockBadge } from '../components/ui/Badges';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { WhatsAppCatalogModal } from '../components/products/WhatsAppCatalogModal';

const CATEGORIES = Object.keys(PRODUCT_CATEGORY_LABELS) as ProductCategory[];

export function ProductsPage() {
  const { isOwner, isDemoMode } = useAuth();
  const { showToast } = useToast();
  const { business, products, stockMovements, isLoading, error, reloadWorkspace } = useWorkspace();

  const [activeTab, setActiveTab] = useState<'catalog' | 'movements'>('catalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ProductCategory>('ALL');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'wa_catalog' | 'archived'>('all');

  // Product Form Modal State
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ProductCategory>('invisible_chains');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [sellingPrice, setSellingPrice] = useState(0);
  const [costPrice, setCostPrice] = useState(0);
  const [openingStock, setOpeningStock] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [customisationAvailable, setCustomisationAvailable] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [waCatalogListed, setWaCatalogListed] = useState(false);
  const [waCatalogItemUrl, setWaCatalogItemUrl] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [waCatalogModalOpen, setWaCatalogModalOpen] = useState(false);

  // Stock Adjustment Modal State
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState<StockMovementType>('purchase');
  const [quantityDelta, setQuantityDelta] = useState<number>(10);
  const [reason, setReason] = useState('');
  const [allowNegative, setAllowNegative] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Archive Confirmation
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.is_active && p.available_stock <= p.low_stock_threshold).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'archived') {
        if (p.is_active) return false;
      } else {
        if (!p.is_active) return false;
        if (stockFilter === 'low' && p.available_stock > p.low_stock_threshold) return false;
        if (stockFilter === 'wa_catalog' && !p.wa_catalog_listed) return false;
      }
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setSku('');
    setCategory('invisible_chains');
    setDescription('');
    setImageUrl('');
    setSellingPrice(0);
    setCostPrice(0);
    setOpeningStock(0);
    setLowStockThreshold(5);
    setCustomisationAvailable(false);
    setIsActive(true);
    setWaCatalogListed(false);
    setWaCatalogItemUrl('');
    setFormError(null);
    setProductModalOpen(true);
  };

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setName(prod.name);
    setSku(prod.sku);
    setCategory(prod.category);
    setDescription(prod.description);
    setImageUrl(prod.image_url);
    setSellingPrice(prod.selling_price);
    setCostPrice(prod.cost_price);
    setOpeningStock(prod.available_stock);
    setLowStockThreshold(prod.low_stock_threshold);
    setCustomisationAvailable(prod.customisation_available);
    setIsActive(prod.is_active);
    setWaCatalogListed(Boolean(prod.wa_catalog_listed));
    setWaCatalogItemUrl(prod.wa_catalog_item_url || '');
    setFormError(null);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !sku.trim()) {
      setFormError('Product name and SKU are required.');
      return;
    }
    if (sellingPrice < 0 || costPrice < 0) {
      setFormError('Prices cannot be negative.');
      return;
    }

    setSavingProduct(true);
    try {
      if (editingProduct) {
        await dataService.updateProduct(
          editingProduct.id,
          {
            name: name.trim(),
            sku: sku.trim().toUpperCase(),
            category,
            description: description.trim(),
            image_url: imageUrl.trim(),
            selling_price: sellingPrice,
            cost_price: costPrice,
            low_stock_threshold: lowStockThreshold,
            customisation_available: customisationAvailable,
            is_active: isActive,
            wa_catalog_listed: waCatalogListed,
            wa_catalog_item_url: waCatalogItemUrl.trim(),
          },
          isDemoMode
        );
        showToast('Product updated', 'success');
      } else {
        await dataService.createProduct(
          business.id,
          {
            name: name.trim(),
            sku: sku.trim().toUpperCase(),
            category,
            description: description.trim(),
            image_url: imageUrl.trim(),
            selling_price: sellingPrice,
            cost_price: costPrice,
            available_stock: Math.max(0, Math.floor(openingStock)),
            low_stock_threshold: Math.max(0, Math.floor(lowStockThreshold)),
            customisation_available: customisationAvailable,
            is_active: isActive,
            wa_catalog_listed: waCatalogListed,
            wa_catalog_item_url: waCatalogItemUrl.trim(),
          },
          isDemoMode
        );
        showToast('Product added to catalog', 'success');
      }
      await reloadWorkspace();
      setProductModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const openAdjustModal = (prod: Product) => {
    setAdjustTarget(prod);
    setMovementType('purchase');
    setQuantityDelta(10);
    setReason('');
    setAllowNegative(false);
    setAdjustError(null);
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);

    if (quantityDelta === 0) {
      setAdjustError('Quantity change cannot be zero.');
      return;
    }
    if (!reason.trim()) {
      setAdjustError('Please enter a reason for this stock adjustment.');
      return;
    }

    const signedDelta =
      movementType === 'damaged' && quantityDelta > 0
        ? -quantityDelta
        : movementType === 'purchase' && quantityDelta < 0
        ? Math.abs(quantityDelta)
        : quantityDelta;

    setAdjusting(true);
    try {
      await dataService.adjustStock(
        business.id,
        adjustTarget.id,
        movementType,
        signedDelta,
        reason.trim(),
        allowNegative,
        isDemoMode
      );
      await reloadWorkspace();
      showToast('Stock updated', 'success');
      setAdjustTarget(null);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await dataService.updateProduct(
        archiveTarget.id,
        { is_active: !archiveTarget.is_active },
        isDemoMode
      );
      await reloadWorkspace();
      showToast(
        archiveTarget.is_active ? 'Product archived' : 'Product restored',
        'success'
      );
      setArchiveTarget(null);
    } catch (err) {
      showToast('Failed to update status', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-5">
      {lowStockCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>
              <strong>{lowStockCount}</strong> active product(s) are at or below their low-stock
              threshold.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('catalog');
              setStockFilter('low');
            }}
            className="rounded-lg border border-amber-400/40 px-3 py-1 font-semibold text-amber-200 hover:bg-amber-400/15"
          >
            View Low Stock
          </button>
        </div>
      )}

      {/* Tabs + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div className="flex gap-1.5 rounded-xl border border-zinc-800 bg-[#0B0C0F] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              activeTab === 'catalog'
                ? 'bg-[#D4AF37] text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Package className="h-3.5 w-3.5" /> Catalog &amp; Stock ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('movements')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              activeTab === 'movements'
                ? 'bg-[#D4AF37] text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" /> Stock Movements ({stockMovements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWaCatalogModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <Store className="h-4 w-4" /> WhatsApp Catalog
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
          >
            <Plus className="h-4 w-4" /> Add Product
          </button>
        </div>
      </div>

      {activeTab === 'catalog' ? (
        <>
          {/* Filters */}
          <div className="grid gap-3 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name or SKU..."
                className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2 pr-3 pl-9 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ProductCategory)}
              className="rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="ALL">All Jewellery Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {PRODUCT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <select
              value={stockFilter}
              onChange={(e) =>
                setStockFilter(e.target.value as 'all' | 'low' | 'wa_catalog' | 'archived')
              }
              className="rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="all">Active Products</option>
              <option value="wa_catalog">WhatsApp Catalog Listed</option>
              <option value="low">Low Stock Only</option>
              <option value="archived">Archived Products</option>
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              title="No products match your filter"
              description="Add a new jewellery item or clear your search filters."
              action={
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
                >
                  Add First Product
                </button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">SKU</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Selling Price</th>
                      <th className="px-4 py-3 font-medium">Cost Price</th>
                      <th className="px-4 py-3 font-medium">Stock</th>
                      <th className="px-4 py-3 font-medium">WA Catalog</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {filteredProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            {p.image_url ? (
                              <img
                                src={p.image_url}
                                alt={p.name}
                                className="h-9 w-9 rounded-lg border border-zinc-700 object-cover"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-[#181B24] text-[#D4AF37]">
                                <Package className="h-4 w-4" />
                              </div>
                            )}
                            <div>
                              <div className="font-semibold text-white">{p.name}</div>
                              <div className="text-[11px] text-zinc-400">
                                {p.customisation_available ? 'Customisable' : 'Standard'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-300">{p.sku}</td>
                        <td className="px-4 py-3.5 text-zinc-300">
                          {PRODUCT_CATEGORY_LABELS[p.category]}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-white">
                          {formatINR(p.selling_price)}
                        </td>
                        <td className="px-4 py-3.5 text-zinc-400">{formatINR(p.cost_price)}</td>
                        <td className="px-4 py-3.5">
                          <StockBadge stock={p.available_stock} threshold={p.low_stock_threshold} />
                        </td>
                        <td className="px-4 py-3.5">
                          {p.wa_catalog_listed ? (
                            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                              Listed
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-500">Not listed</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={buildProductWhatsAppShareUrl(p, business)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Share product details on WhatsApp"
                              className="rounded-lg border border-zinc-800 p-1.5 text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/10"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => openAdjustModal(p)}
                              title="Adjust stock"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-medium text-[#F5E7B2] hover:bg-[#D4AF37]/20"
                            >
                              <ArrowDownUp className="h-3 w-3" /> Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              title="Edit product"
                              className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(p)}
                              title={p.is_active ? 'Archive product' : 'Restore product'}
                              className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                            >
                              {p.is_active ? (
                                <Archive className="h-3.5 w-3.5" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Stock Movements History */
        <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
          {stockMovements.length === 0 ? (
            <EmptyState
              title="No stock movements recorded"
              description="Purchases, order deductions, returns, and manual adjustments are logged here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Change</th>
                    <th className="px-4 py-3 font-medium">Prev → New</th>
                    <th className="px-4 py-3 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {stockMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 text-zinc-400">{formatDateIST(m.created_at, true)}</td>
                      <td className="px-4 py-3 font-medium text-white">
                        {m.product?.name || 'Product'}{' '}
                        {m.product?.sku && (
                          <span className="text-zinc-500">({m.product.sku})</span>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize text-zinc-300">
                        {m.movement_type.replace('_', ' ')}
                      </td>
                      <td
                        className={`px-4 py-3 font-semibold ${
                          m.quantity_change >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {m.quantity_change >= 0 ? `+${m.quantity_change}` : m.quantity_change}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {m.previous_stock} → <strong className="text-white">{m.new_stock}</strong>
                      </td>
                      <td className="px-4 py-3 text-zinc-400">{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? `Edit ${editingProduct.name}` : 'Add New Product'}
        size="lg"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">Product Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Crystal Solitaire Invisible Chain"
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">SKU *</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="VG-IC-001"
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white uppercase focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {PRODUCT_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Cost Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={costPrice}
                onChange={(e) => setCostPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {!editingProduct && (
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Opening Stock
                </label>
                <input
                  type="number"
                  min={0}
                  value={openingStock}
                  onChange={(e) => setOpeningStock(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Low Stock Threshold
              </label>
              <input
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Product Image URL (optional)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                WhatsApp Catalog Item Link (optional, e.g. https://wa.me/p/...)
              </label>
              <input
                type="url"
                value={waCatalogItemUrl}
                onChange={(e) => setWaCatalogItemUrl(e.target.value)}
                placeholder="https://wa.me/p/..."
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={customisationAvailable}
                onChange={(e) => setCustomisationAvailable(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Customisation available (length/engraving)
            </label>

            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Active in order catalog
            </label>

            <label className="flex items-center gap-2 text-xs text-emerald-300 sm:col-span-2">
              <input
                type="checkbox"
                checked={waCatalogListed}
                onChange={(e) => setWaCatalogListed(e.target.checked)}
                className="accent-emerald-500"
              />
              Listed in WhatsApp Business Catalog
            </label>
          </div>

          <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProduct}
              className="rounded-lg bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
            >
              {savingProduct ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Adjust Stock — ${adjustTarget?.name ?? ''}`}
        subtitle={`Current stock: ${adjustTarget?.available_stock ?? 0}`}
        size="md"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          {adjustError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {adjustError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Movement Type</label>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as StockMovementType)}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="purchase">Purchase / Restock (+)</option>
              <option value="return">Customer Return (+)</option>
              <option value="correction">Inventory Correction (+/-)</option>
              <option value="damaged">Damaged / Write-off (-)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Quantity {movementType === 'correction' ? '(use negative to deduct)' : ''}
            </label>
            <input
              type="number"
              required
              value={quantityDelta}
              onChange={(e) => setQuantityDelta(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Reason (Required for audit trail) *
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Supplier batch #42 received / physical count"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          {isOwner && (
            <label className="flex items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={allowNegative}
                onChange={(e) => setAllowNegative(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Owner override: allow stock below 0 (emergency backorder only)
            </label>
          )}

          <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjusting}
              className="rounded-lg bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
            >
              {adjusting ? 'Updating...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.is_active ? 'Archive Product?' : 'Restore Product?'}
        message={
          archiveTarget?.is_active
            ? `Archiving "${archiveTarget.name}" hides it from new order selection while preserving past orders and stock history.`
            : `Restore "${archiveTarget?.name}" back to the active product catalog?`
        }
        confirmLabel={archiveTarget?.is_active ? 'Archive' : 'Restore'}
        destructive={Boolean(archiveTarget?.is_active)}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleToggleArchive}
      />

      <WhatsAppCatalogModal
        open={waCatalogModalOpen}
        onClose={() => setWaCatalogModalOpen(false)}
        products={products}
        business={business}
        onReload={reloadWorkspace}
      />
    </div>
  );
}
