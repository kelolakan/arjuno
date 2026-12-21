import { useMemo, useState } from 'react';
import { Coffee, Edit2, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { COFFEE_IMAGES } from '../data/seedPrigenData';
import { formatDateTimeID, formatRp } from '../utils/format';
import type { MovementType, Product } from '../types/pos';

const IMAGE_PRESETS = [
  { label: 'Robusta Arjuno Pouch', url: COFFEE_IMAGES.robusta },
  { label: 'Arabika Welirang Valve', url: COFFEE_IMAGES.arabika },
  { label: 'House Blend Kraft 1 Kg', url: COFFEE_IMAGES.houseBlend },
  { label: 'Excelsa Kaleng & Pouch', url: COFFEE_IMAGES.excelsa },
  { label: 'Paket Grosir Bal / Dus', url: COFFEE_IMAGES.grosirDus },
];

export function InventoryView() {
  const {
    products,
    categories,
    units,
    stockMovements,
    saveProduct,
    deleteProduct,
    adjustStock,
    saveCategory,
    deleteCategory,
    saveUnit,
    deleteUnit,
  } = usePos();

  const [tab, setTab] = useState<'products' | 'adjust' | 'history' | 'meta'>('products');
  const [search, setSearch] = useState('');

  // Product Modal
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [pForm, setPForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    categoryId: '',
    unitId: '',
    productType: 'single' as 'single' | 'bundle',
    roastLevel: 'Dark Roast',
    origin: 'Prigen, Pasuruan',
    purchasePrice: 0,
    retailPrice: 0,
    wholesalePrice: 0,
    resellerPrice: 0,
    stock: 0,
    minStock: 10,
    taxRate: 0,
    imageUrl: COFFEE_IMAGES.robusta,
    isQuickProduct: true,
    bundleNote: '',
    active: true,
  });

  // Stock adjustment form
  const [adjProdId, setAdjProdId] = useState('');
  const [adjType, setAdjType] = useState<MovementType>('adjustment_add');
  const [adjQty, setAdjQty] = useState<number>(1);
  const [adjNote, setAdjNote] = useState('');

  // Category & Unit forms
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitSymbol, setUnitSymbol] = useState('');
  const [unitGroup, setUnitGroup] = useState('Berat Kopi');
  const [unitGrams, setUnitGrams] = useState<number>(250);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openNewProduct = () => {
    setEditingProd(null);
    setPForm({
      sku: `KPA-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: `8997012${Math.floor(10000 + Math.random() * 89999)}`,
      name: '',
      categoryId: categories[0]?.id || '',
      unitId: units[0]?.id || '',
      productType: 'single',
      roastLevel: 'Dark Roast',
      origin: 'Prigen, Pasuruan',
      purchasePrice: 25000,
      retailPrice: 38000,
      wholesalePrice: 33000,
      resellerPrice: 30000,
      stock: 0,
      minStock: 15,
      taxRate: 0,
      imageUrl: COFFEE_IMAGES.robusta,
      isQuickProduct: true,
      bundleNote: '',
      active: true,
    });
    setShowProdModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProd(p);
    setPForm({
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      categoryId: p.categoryId,
      unitId: p.unitId,
      productType: p.productType,
      roastLevel: p.roastLevel,
      origin: p.origin,
      purchasePrice: p.purchasePrice,
      retailPrice: p.retailPrice,
      wholesalePrice: p.wholesalePrice,
      resellerPrice: p.resellerPrice,
      stock: p.stock,
      minStock: p.minStock,
      taxRate: p.taxRate,
      imageUrl: p.imageUrl,
      isQuickProduct: p.isQuickProduct,
      bundleNote: p.bundleNote,
      active: p.active,
    });
    setShowProdModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find((c) => c.id === pForm.categoryId);
    const unit = units.find((u) => u.id === pForm.unitId);
    if (!cat || !unit) return;
    await saveProduct({
      id: editingProd?.id,
      ...pForm,
      categoryName: cat.name,
      unitSymbol: unit.symbol,
    });
    setShowProdModal(false);
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === adjProdId);
    if (!prod || adjQty <= 0) return;
    await adjustStock({ product: prod, movementType: adjType, quantity: adjQty, note: adjNote });
    setAdjQty(1);
    setAdjNote('');
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
          {(
            [
              ['products', `Katalog Produk (${products.length})`],
              ['adjust', 'Stock Adjustment'],
              ['history', `Riwayat Mutasi (${stockMovements.length})`],
              ['meta', 'Kategori & Satuan'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === k ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'products' && (
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 md:w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari SKU, barcode, produk..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={openNewProduct}
              disabled={categories.length === 0 || units.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Produk
            </button>
          </div>
        )}
      </div>

      {/* Tab 1: Products Table */}
      {tab === 'products' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {filteredProducts.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-sm text-stone-500">
              <p>Belum ada produk kopi di katalog.</p>
              {(categories.length === 0 || units.length === 0) && (
                <p className="text-xs">Tambahkan Kategori & Satuan terlebih dahulu (atau muat data contoh di Dashboard).</p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Produk & SKU</th>
                    <th className="py-3 px-4 font-medium">Kategori & Asal</th>
                    <th className="py-3 px-4 font-medium text-right">HPP (COGS)</th>
                    <th className="py-3 px-4 font-medium text-right">Eceran / Warkop / Agen</th>
                    <th className="py-3 px-4 font-medium text-right">Stok</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {filteredProducts.map((p) => {
                    const isLow = p.stock <= p.minStock;
                    return (
                      <tr key={p.id} className="hover:bg-stone-50/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-lg bg-stone-100 overflow-hidden shrink-0 border border-stone-200">
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-stone-400">
                                  <Coffee className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-stone-900 truncate max-w-[240px]">{p.name}</p>
                              <p className="font-mono text-[11px] text-stone-500">
                                {p.sku} · {p.barcode || 'No Barcode'} · {p.productType === 'bundle' ? 'Paket Grosir' : 'Satuan'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium text-stone-800">{p.categoryName}</p>
                          <p className="text-stone-500">
                            {p.origin} · {p.roastLevel}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-stone-700 tabular-nums">
                          {formatRp(p.purchasePrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          <p className="font-semibold text-stone-900">{formatRp(p.retailPrice)}</p>
                          <p className="text-[11px] text-stone-500">
                            {formatRp(p.wholesalePrice)} / {formatRp(p.resellerPrice)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <p className={`text-sm font-semibold ${isLow ? 'text-red-700' : 'text-stone-900'}`}>
                            {p.stock} {p.unitSymbol}
                          </p>
                          <p className="text-[11px] text-stone-500">Min {p.minStock}</p>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="p-1.5 text-stone-500 hover:text-stone-900"
                              title="Edit Produk"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteProduct(p.id)}
                              className="p-1.5 text-stone-400 hover:text-red-700"
                              title="Hapus Produk"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Stock Adjustment */}
      {tab === 'adjust' && (
        <form onSubmit={handleAdjust} className="bg-white border border-stone-200 rounded-xl p-6 max-w-xl space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="font-display text-base font-bold text-stone-900">Stock Adjustment & Stok Opname</h3>
              <p className="text-xs text-stone-500">Tambah stok produksi giling, kurangi susut, atau catat kemasan rusak</p>
            </div>
          </div>

          <div>
            <label className="block text-xs text-stone-600 mb-1">Pilih Produk Kopi</label>
            <select
              required
              value={adjProdId}
              onChange={(e) => setAdjProdId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
            >
              <option value="">-- Pilih Produk --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Stok saat ini: {p.stock} {p.unitSymbol}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-stone-600 mb-1">Jenis Penyesuaian</label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as MovementType)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
              >
                <option value="adjustment_add">Penambahan Stok (Hasil Giling / Opname +)</option>
                <option value="adjustment_sub">Pengurangan Stok (Opname − / Sampel)</option>
                <option value="damaged">Barang Rusak / Kemasan Bocor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Jumlah Unit</label>
              <input
                type="number"
                required
                min={1}
                value={adjQty}
                onChange={(e) => setAdjQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-stone-600 mb-1">Catatan / Alasan</label>
            <input
              type="text"
              required
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              placeholder="Mis. Hasil sangrai & giling batch pagi Prigen / 2 pouch sobek"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
          >
            Terapkan Penyesuaian Stok
          </button>
        </form>
      )}

      {/* Tab 3: Stock Movement History */}
      {tab === 'history' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {stockMovements.length === 0 ? (
            <p className="p-10 text-center text-xs text-stone-500">Belum ada riwayat mutasi stok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-2.5 px-4 font-medium">Waktu & Referensi</th>
                    <th className="py-2.5 px-4 font-medium">Produk</th>
                    <th className="py-2.5 px-4 font-medium">Jenis Mutasi</th>
                    <th className="py-2.5 px-4 font-medium text-right">Perubahan</th>
                    <th className="py-2.5 px-4 font-medium text-right">Stok Akhir</th>
                    <th className="py-2.5 px-4 font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {stockMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-4">
                        <p className="font-mono font-semibold text-stone-900">{m.referenceCode}</p>
                        <p className="text-stone-500">{formatDateTimeID(m.createdAt)}</p>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-stone-900">{m.productName}</td>
                      <td className="py-2.5 px-4 text-stone-600">{m.movementType}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold ${
                          m.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-stone-800">
                        {m.previousStock} → <strong>{m.newStock}</strong>
                      </td>
                      <td className="py-2.5 px-4 text-stone-600 max-w-xs truncate">{m.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Categories & Units */}
      {tab === 'meta' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Categories */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-stone-900">Kategori Kopi</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!catName.trim()) return;
                await saveCategory({ name: catName, description: catDesc });
                setCatName('');
                setCatDesc('');
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Nama kategori baru"
                className="sm:col-span-5 px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Deskripsi singkat"
                className="sm:col-span-5 px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
              <button
                type="submit"
                className="sm:col-span-2 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800"
              >
                Tambah
              </button>
            </form>
            <div className="divide-y divide-stone-100">
              {categories.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-stone-900">{c.name}</p>
                    <p className="text-xs text-stone-500">{c.description}</p>
                  </div>
                  <button type="button" onClick={() => deleteCategory(c.id)} className="text-stone-400 hover:text-red-700 p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Units & Conversions */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-stone-900">Satuan Kemasan & Konversi Gram</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!unitName.trim() || !unitSymbol.trim()) return;
                await saveUnit({ name: unitName, symbol: unitSymbol, groupName: unitGroup, baseGrams: unitGrams });
                setUnitName('');
                setUnitSymbol('');
                setUnitGrams(250);
              }}
              className="grid grid-cols-2 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                required
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="Nama (Pouch 100g)"
                className="sm:col-span-4 px-2.5 py-2 text-xs border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                required
                value={unitSymbol}
                onChange={(e) => setUnitSymbol(e.target.value)}
                placeholder="Simbol (100g)"
                className="sm:col-span-3 px-2.5 py-2 text-xs border border-stone-200 rounded-lg"
              />
              <input
                type="number"
                required
                min={1}
                value={unitGrams}
                onChange={(e) => setUnitGrams(Number(e.target.value) || 1)}
                placeholder="Gram"
                className="sm:col-span-3 px-2.5 py-2 text-xs font-mono border border-stone-200 rounded-lg tabular-nums"
              />
              <button
                type="submit"
                className="sm:col-span-2 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800"
              >
                Tambah
              </button>
            </form>
            <div className="divide-y divide-stone-100">
              {units.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-stone-900">
                      {u.name} <span className="font-mono text-xs text-stone-500">({u.symbol})</span>
                    </p>
                    <p className="text-xs text-stone-500 font-mono tabular-nums">
                      {u.groupName} · 1 {u.symbol} = {u.baseGrams.toLocaleString('id-ID')} gram
                    </p>
                  </div>
                  <button type="button" onClick={() => deleteUnit(u.id)} className="text-stone-400 hover:text-red-700 p-1">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      {showProdModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-stone-200 rounded-xl max-w-2xl w-full p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="font-display text-base font-bold text-stone-900">
                {editingProd ? 'Edit Produk Kopi' : 'Tambah Produk Kopi Baru'}
              </h3>
              <button type="button" onClick={() => setShowProdModal(false)} className="text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-stone-600 mb-1">Nama Produk</label>
                <input
                  type="text"
                  required
                  value={pForm.name}
                  onChange={(e) => setPForm({ ...pForm, name: e.target.value })}
                  placeholder="Mis. Kopi Bubuk Robusta Arjuno 500g"
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">SKU</label>
                <input
                  type="text"
                  required
                  value={pForm.sku}
                  onChange={(e) => setPForm({ ...pForm, sku: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Barcode</label>
                <input
                  type="text"
                  value={pForm.barcode}
                  onChange={(e) => setPForm({ ...pForm, barcode: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Kategori</label>
                <select
                  required
                  value={pForm.categoryId}
                  onChange={(e) => setPForm({ ...pForm, categoryId: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Satuan Kemasan</label>
                <select
                  required
                  value={pForm.unitId}
                  onChange={(e) => setPForm({ ...pForm, unitId: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.symbol})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Tipe Produk</label>
                <select
                  value={pForm.productType}
                  onChange={(e) => setPForm({ ...pForm, productType: e.target.value as 'single' | 'bundle' })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  <option value="single">Produk Satuan (Single)</option>
                  <option value="bundle">Paket Grosir / Bal (Bundle)</option>
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Foto Kemasan</label>
                <select
                  value={pForm.imageUrl}
                  onChange={(e) => setPForm({ ...pForm, imageUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  {IMAGE_PRESETS.map((img) => (
                    <option key={img.url} value={img.url}>
                      {img.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Asal Kebun / Origin</label>
                <input
                  type="text"
                  value={pForm.origin}
                  onChange={(e) => setPForm({ ...pForm, origin: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Roast Level</label>
                <input
                  type="text"
                  value={pForm.roastLevel}
                  onChange={(e) => setPForm({ ...pForm, roastLevel: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Harga Beli / HPP (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.purchasePrice}
                  onChange={(e) => setPForm({ ...pForm, purchasePrice: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Harga Eceran / Umum (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.retailPrice}
                  onChange={(e) => setPForm({ ...pForm, retailPrice: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Harga Warkop / Kafe (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.wholesalePrice}
                  onChange={(e) => setPForm({ ...pForm, wholesalePrice: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Harga Reseller / Agen (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.resellerPrice}
                  onChange={(e) => setPForm({ ...pForm, resellerPrice: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Stok Awal</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.stock}
                  onChange={(e) => setPForm({ ...pForm, stock: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Stok Minimum (Alert)</label>
                <input
                  type="number"
                  min={0}
                  value={pForm.minStock}
                  onChange={(e) => setPForm({ ...pForm, minStock: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Tarif Pajak PPN (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={pForm.taxRate}
                  onChange={(e) => setPForm({ ...pForm, taxRate: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="flex items-center gap-4 pt-4">
                <label className="inline-flex items-center gap-1.5 text-stone-700">
                  <input
                    type="checkbox"
                    checked={pForm.isQuickProduct}
                    onChange={(e) => setPForm({ ...pForm, isQuickProduct: e.target.checked })}
                  />
                  Produk Cepat POS
                </label>
                <label className="inline-flex items-center gap-1.5 text-stone-700">
                  <input
                    type="checkbox"
                    checked={pForm.active}
                    onChange={(e) => setPForm({ ...pForm, active: e.target.checked })}
                  />
                  Aktif Dijual
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
                className="px-4 py-2 text-xs font-medium border border-stone-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
              >
                Simpan Produk
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
