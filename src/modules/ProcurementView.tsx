import { useState } from 'react';
import { CheckCircle2, CreditCard, Plus, Trash2, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp } from '../utils/format';
import type { Procurement, ProcurementItem } from '../types/pos';

export function ProcurementView() {
  const {
    procurements,
    suppliers,
    products,
    saveSupplier,
    deleteSupplier,
    createProcurement,
    receiveProcurement,
    payProcurement,
    cancelProcurement,
  } = usePos();

  const [tab, setTab] = useState<'po' | 'suppliers'>('po');
  const [showPoModal, setShowPoModal] = useState(false);

  // PO Form State
  const [supplierId, setSupplierId] = useState('');
  const [poStatus, setPoStatus] = useState<'ordered' | 'received'>('received');
  const [poPaidAmount, setPoPaidAmount] = useState<number>(0);
  const [poNote, setPoNote] = useState('');
  const [poItems, setPoItems] = useState<ProcurementItem[]>([]);
  const [addProdId, setAddProdId] = useState('');
  const [addQty, setAddQty] = useState<number>(10);

  // Supplier Form State
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supRegion, setSupRegion] = useState('Prigen, Pasuruan');
  const [supAddress, setSupAddress] = useState('');

  // Pay PO modal
  const [payPo, setPayPo] = useState<Procurement | null>(null);
  const [payVal, setPayVal] = useState<number>(0);

  const poTotal = poItems.reduce((s, it) => s + it.subtotal, 0);

  const addItemToPo = () => {
    const prod = products.find((p) => p.id === addProdId);
    if (!prod || addQty <= 0) return;
    setPoItems((prev) => {
      const idx = prev.findIndex((x) => x.productId === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        const nextQty = copy[idx].quantity + addQty;
        copy[idx] = { ...copy[idx], quantity: nextQty, subtotal: nextQty * copy[idx].unitCost };
        return copy;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: addQty,
          unitCost: prod.purchasePrice,
          subtotal: addQty * prod.purchasePrice,
        },
      ];
    });
    setAddProdId('');
    setAddQty(10);
  };

  const handleSubmitPo = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup || poItems.length === 0) return;
    await createProcurement({
      supplier: sup,
      items: poItems,
      status: poStatus,
      paidAmount: poPaidAmount,
      note: poNote,
    });
    setShowPoModal(false);
    setPoItems([]);
    setPoPaidAmount(0);
    setPoNote('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('po')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'po' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Purchase Order ({procurements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'suppliers' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Supplier / Petani Kopi ({suppliers.length})
          </button>
        </div>

        {tab === 'po' && (
          <button
            type="button"
            disabled={suppliers.length === 0 || products.length === 0}
            onClick={() => {
              setSupplierId(suppliers[0]?.id || '');
              setShowPoModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Purchase Order
          </button>
        )}
      </div>

      {/* Purchase Orders List */}
      {tab === 'po' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {procurements.length === 0 ? (
            <p className="p-10 text-center text-sm text-stone-500">
              Belum ada Purchase Order pembelian stok kopi.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">No. PO & Tanggal</th>
                    <th className="py-3 px-4 font-medium">Supplier</th>
                    <th className="py-3 px-4 font-medium">Status Barang</th>
                    <th className="py-3 px-4 font-medium text-right">Total Nilai PO</th>
                    <th className="py-3 px-4 font-medium text-right">Terbayar / Hutang</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {procurements.map((po) => {
                    const unpaid = Math.max(0, po.totalCost - po.paidAmount);
                    return (
                      <tr key={po.id} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4">
                          <p className="font-mono font-semibold text-stone-900">{po.code}</p>
                          <p className="text-stone-500">{formatDateTimeID(po.createdAt)}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-stone-900 text-sm">{po.supplierName}</p>
                          <p className="text-stone-500">{po.items.length} jenis barang · {po.note || '-'}</p>
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {po.status === 'received' ? (
                            <span className="text-emerald-700">Diterima (Masuk Stok)</span>
                          ) : po.status === 'cancelled' ? (
                            <span className="text-red-700">Dibatalkan</span>
                          ) : (
                            <span className="text-amber-700">Dipesan (Ordered)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-stone-900">
                          {formatRp(po.totalCost)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          <p className="text-emerald-700">{formatRp(po.paidAmount)}</p>
                          {unpaid > 0 && <p className="text-red-700">AP: {formatRp(unpaid)}</p>}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {po.status === 'ordered' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => receiveProcurement(po)}
                                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Terima Stok
                                </button>
                                <button
                                  type="button"
                                  onClick={() => cancelProcurement(po)}
                                  className="text-stone-500 hover:text-red-700"
                                >
                                  Batal
                                </button>
                              </>
                            )}
                            {po.status !== 'cancelled' && unpaid > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayPo(po);
                                  setPayVal(unpaid);
                                }}
                                className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Bayar AP
                              </button>
                            )}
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

      {/* Suppliers Tab */}
      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!supName.trim()) return;
              await saveSupplier({
                name: supName,
                contactPerson: supContact,
                phone: supPhone,
                region: supRegion,
                address: supAddress,
                totalPurchased: 0,
                payableBalance: 0,
              });
              setSupName('');
              setSupContact('');
              setSupPhone('');
              setSupAddress('');
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Tambah Supplier / Petani Kopi</h3>
            <input
              type="text"
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              placeholder="Nama Supplier / Kelompok Tani"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              placeholder="Nama Kontak / PIC"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              placeholder="No. Telepon / WhatsApp"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={supRegion}
              onChange={(e) => setSupRegion(e.target.value)}
              placeholder="Wilayah (mis. Ledug, Prigen / Purwodadi)"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={supAddress}
              onChange={(e) => setSupAddress(e.target.value)}
              placeholder="Alamat Lengkap"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
            >
              Simpan Supplier
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Supplier & Kontak</th>
                    <th className="py-3 px-4 font-medium">Wilayah</th>
                    <th className="py-3 px-4 font-medium text-right">Total Pembelian</th>
                    <th className="py-3 px-4 font-medium text-right">Accounts Payable</th>
                    <th className="py-3 px-4 font-medium text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-stone-900 text-sm">{s.name}</p>
                        <p className="text-stone-500">
                          {s.contactPerson} · {s.phone}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-stone-700">{s.region}</td>
                      <td className="py-3 px-4 text-right font-mono">{formatRp(s.totalPurchased)}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-red-700">
                        {formatRp(s.payableBalance)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={() => deleteSupplier(s.id)} className="text-stone-400 hover:text-red-700 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create PO Modal */}
      {showPoModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSubmitPo} className="bg-white border border-stone-200 rounded-xl max-w-2xl w-full p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="font-display text-base font-bold text-stone-900">Buat Purchase Order (Barang Masuk)</h3>
              <button type="button" onClick={() => setShowPoModal(false)} className="text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-600 mb-1">Supplier</label>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.region})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Status Awal PO</label>
                <select
                  value={poStatus}
                  onChange={(e) => setPoStatus(e.target.value as 'ordered' | 'received')}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  <option value="received">Langsung Terima (Otomatis Tambah Stok)</option>
                  <option value="ordered">Dipesan (Ordered — Belum Masuk Stok)</option>
                </select>
              </div>
            </div>

            {/* Add Line Item */}
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="block text-xs text-stone-600 mb-1">Tambah Item Kopi</label>
                <select
                  value={addProdId}
                  onChange={(e) => setAddProdId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white"
                >
                  <option value="">-- Pilih Produk --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — HPP {formatRp(p.purchasePrice)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label className="block text-xs text-stone-600 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={addQty}
                  onChange={(e) => setAddQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={addItemToPo}
                className="px-4 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800 whitespace-nowrap"
              >
                + Tambah
              </button>
            </div>

            {poItems.length > 0 && (
              <div className="border border-stone-200 rounded-lg divide-y divide-stone-100 text-xs">
                {poItems.map((it, idx) => (
                  <div key={it.productId} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-stone-900 truncate">{it.productName}</p>
                      <p className="font-mono text-[11px] text-stone-500">
                        {it.quantity} × {formatRp(it.unitCost)}
                      </p>
                    </div>
                    <p className="font-mono font-semibold text-stone-900 tabular-nums">{formatRp(it.subtotal)}</p>
                    <button
                      type="button"
                      onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-stone-400 hover:text-red-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="p-3 bg-stone-50 flex justify-between font-mono font-bold text-stone-900">
                  <span>Total Nilai PO</span>
                  <span>{formatRp(poTotal)}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-600 mb-1">Sudah Dibayar / DP (Rp)</label>
                <input
                  type="number"
                  min={0}
                  max={poTotal}
                  value={poPaidAmount}
                  onChange={(e) => setPoPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Catatan</label>
                <input
                  type="text"
                  value={poNote}
                  onChange={(e) => setPoNote(e.target.value)}
                  placeholder="Mis. Panen batch baru Prigen"
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
              <button type="button" onClick={() => setShowPoModal(false)} className="px-4 py-2 text-xs border border-stone-200 rounded-lg">
                Batal
              </button>
              <button
                type="submit"
                disabled={poItems.length === 0}
                className="px-5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-40"
              >
                Simpan Purchase Order
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Accounts Payable Modal */}
      {payPo && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-stone-900">Bayar Hutang PO · {payPo.code}</h3>
            <p className="text-xs text-stone-600">
              Supplier: <strong>{payPo.supplierName}</strong> · Sisa AP:{' '}
              <strong className="font-mono text-red-700">{formatRp(payPo.totalCost - payPo.paidAmount)}</strong>
            </p>
            <input
              type="number"
              min={1}
              max={payPo.totalCost - payPo.paidAmount}
              value={payVal}
              onChange={(e) => setPayVal(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayPo(null)} className="px-3.5 py-2 text-xs border border-stone-200 rounded-lg">
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await payProcurement(payPo, payVal);
                  setPayPo(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
              >
                Catat Pembayaran
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
