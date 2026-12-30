import { useMemo, useState } from 'react';
import { CreditCard, Play, Printer, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp, groupLabel } from '../utils/format';
import type { Order, PaymentMethod } from '../types/pos';

export function OrdersView() {
  const {
    orders,
    setHeldOrderToResume,
    setActiveNav,
    setReceiptOrder,
    recordOrderPayment,
    refundOrder,
    deleteHeldOrder,
  } = usePos();

  const [filter, setFilter] = useState<'all' | 'paid' | 'due' | 'hold' | 'refunded'>('all');
  const [search, setSearch] = useState('');
  const [payModalOrder, setPayModalOrder] = useState<Order | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Transfer BCA');
  const [payNote, setPayNote] = useState('');

  const [refundModalOrder, setRefundModalOrder] = useState<Order | null>(null);
  const [refundAmount, setRefundAmount] = useState<number>(0);
  const [returnCondition, setReturnCondition] = useState<'resellable' | 'damaged'>('damaged');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [refundReason, setRefundReason] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === 'paid' && !(o.status === 'completed' && o.paymentStatus === 'paid')) return false;
      if (filter === 'due' && !((o.status === 'completed' || o.status === 'partial_refund') && o.dueAmount > 0)) return false;
      if (filter === 'hold' && o.status !== 'hold') return false;
      if (filter === 'refunded' && !(o.status === 'refunded' || o.status === 'partial_refund')) return false;
      if (!q) return true;
      return (
        o.code.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.cashierName.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const handleOpenPay = (order: Order) => {
    setPayModalOrder(order);
    setPayAmount(order.dueAmount);
    setPayMethod('Transfer BCA');
    setPayNote('');
  };

  const computeReturnSummary = (order: Order, qtyMap: Record<string, number>) => {
    let itemsRefund = 0;
    let itemsCogs = 0;
    let totalUnits = 0;
    order.items.forEach((it) => {
      const q = Math.max(0, Number(qtyMap[it.productId]) || 0);
      if (q <= 0) return;
      totalUnits += q;
      const unitNet = it.quantity > 0 ? it.subtotal / it.quantity : it.unitPrice;
      const taxMul = 1 + (Number(it.taxRate) || 0) / 100;
      itemsRefund += Math.round(unitNet * q * taxMul);
      itemsCogs += Math.round((Number(it.purchasePrice) || 0) * q);
    });
    const maxRefundable = Math.max(0, order.grandTotal - order.refundedAmount);
    return {
      totalUnits,
      itemsRefund: Math.min(maxRefundable, itemsRefund),
      itemsCogs: Math.min(order.cogsTotal, itemsCogs),
      maxRefundable,
    };
  };

  const handleOpenRefund = (order: Order) => {
    const initMap: Record<string, number> = {};
    order.items.forEach((it) => {
      initMap[it.productId] = 0;
    });
    setRefundModalOrder(order);
    setReturnQtyMap(initMap);
    setRefundAmount(0);
    setReturnCondition('damaged');
    setRefundReason('Retur kemasan rusak / expired');
  };

  return (
    <div className="space-y-5">
      {/* Filter & Search Bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
          {(
            [
              ['all', 'Semua'],
              ['paid', 'Lunas'],
              ['due', 'Piutang / Tempo'],
              ['hold', 'Ditahan (Hold)'],
              ['refunded', 'Refund / Retur'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. faktur atau pelanggan..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-amber-700 focus:bg-white"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-stone-500">
            Tidak ada pesanan pada filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                  <th className="py-3 px-4 font-medium">Faktur & Waktu</th>
                  <th className="py-3 px-4 font-medium">Pelanggan & Tipe</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Terbayar / Sisa</th>
                  <th className="py-3 px-4 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-stone-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-semibold text-stone-900">{o.code}</p>
                      <p className="text-[11px] text-stone-500">{formatDateTimeID(o.createdAt)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-stone-900">{o.customerName}</p>
                      <p className="text-xs text-stone-500">
                        {groupLabel(o.customerGroup)} · {o.items.length} item ·{' '}
                        {o.orderType === 'wholesale' ? 'Grosir' : o.orderType === 'delivery' ? 'Antar' : 'Ambil'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {o.status === 'hold' ? (
                        <span className="font-medium text-amber-700">Ditahan (Hold)</span>
                      ) : o.status === 'refunded' ? (
                        <span className="font-medium text-red-700">Refund Penuh</span>
                      ) : o.status === 'partial_refund' ? (
                        <span className="font-medium text-red-700">Refund Sebagian ({formatRp(o.refundedAmount)})</span>
                      ) : o.paymentStatus === 'paid' ? (
                        <span className="font-medium text-emerald-700">Lunas</span>
                      ) : o.paymentStatus === 'partial' ? (
                        <span className="font-medium text-amber-700">Cicilan / Sebagian</span>
                      ) : (
                        <span className="font-medium text-red-700">Belum Lunas</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-stone-900 tabular-nums">
                      {formatRp(o.grandTotal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      <p className="text-emerald-700">{formatRp(o.paidAmount)}</p>
                      {o.dueAmount > 0 && <p className="text-red-700">Sisa {formatRp(o.dueAmount)}</p>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {o.status === 'hold' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setHeldOrderToResume(o);
                                setActiveNav('pos');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5" />
                              Lanjut POS
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteHeldOrder(o)}
                              className="p-1 text-stone-400 hover:text-red-700"
                              title="Hapus Hold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            {o.dueAmount > 0 && o.status !== 'refunded' && (
                              <button
                                type="button"
                                onClick={() => handleOpenPay(o)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Lunasi
                              </button>
                            )}
                            {o.status !== 'refunded' && (
                              <button
                                type="button"
                                onClick={() => handleOpenRefund(o)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-red-700 whitespace-nowrap"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Refund
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReceiptOrder(o)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 whitespace-nowrap"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Struk
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pay Installment / Receivable Modal */}
      {payModalOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">
                Terima Pembayaran Piutang · {payModalOrder.code}
              </h3>
              <button type="button" onClick={() => setPayModalOrder(null)} className="text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-stone-600">
              Pelanggan: <strong>{payModalOrder.customerName}</strong> · Sisa tagihan:{' '}
              <strong className="font-mono text-red-700">{formatRp(payModalOrder.dueAmount)}</strong>
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-stone-600 mb-1">Metode Pembayaran</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                >
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Transfer BCA">Transfer BCA</option>
                  <option value="Transfer BRI">Transfer BRI</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Nominal Bayar (Rp)</label>
                <input
                  type="number"
                  min={1}
                  max={payModalOrder.dueAmount}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Catatan</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Mis. Pelunasan transfer tahap 2"
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalOrder(null)}
                className="px-4 py-2 text-xs font-medium border border-stone-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await recordOrderPayment(payModalOrder, payMethod, payAmount, payNote);
                  setPayModalOrder(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                Simpan Pembayaran
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Refund / Retur Modal */}
      {refundModalOrder && (() => {
        const summary = computeReturnSummary(refundModalOrder, returnQtyMap);
        const effectiveRefund = Math.min(summary.maxRefundable, Math.max(0, refundAmount));
        const debtCut = Math.min(refundModalOrder.dueAmount, effectiveRefund);
        const cashBack = Math.max(0, effectiveRefund - debtCut);
        const estLossCogs =
          returnCondition === 'damaged'
            ? summary.totalUnits > 0
              ? summary.itemsCogs
              : summary.maxRefundable > 0
                ? Math.round(refundModalOrder.cogsTotal * Math.min(1, effectiveRefund / summary.maxRefundable))
                : 0
            : 0;
        const returnedItemsPayload = refundModalOrder.items
          .map((it) => ({ productId: it.productId, quantity: Math.max(0, Number(returnQtyMap[it.productId]) || 0) }))
          .filter((it) => it.quantity > 0);

        return (
          <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-stone-200 rounded-xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-stone-900">
                    Retur Barang / Refund · {refundModalOrder.code}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {refundModalOrder.customerName}
                    {refundModalOrder.dueAmount > 0 ? ` · Sisa Piutang ${formatRp(refundModalOrder.dueAmount)}` : ' · Lunas'}
                  </p>
                </div>
                <button type="button" onClick={() => setRefundModalOrder(null)} className="text-stone-500 hover:text-stone-900">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Per-item return selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-700">Pilih Barang &amp; Jumlah Retur</label>
                  <button
                    type="button"
                    onClick={() => {
                      const allMap: Record<string, number> = {};
                      refundModalOrder.items.forEach((it) => {
                        allMap[it.productId] = Math.max(0, it.quantity - (Number(it.returnedQty) || 0));
                      });
                      setReturnQtyMap(allMap);
                      const next = computeReturnSummary(refundModalOrder, allMap);
                      setRefundAmount(next.itemsRefund || next.maxRefundable);
                    }}
                    className="text-[11px] font-semibold text-amber-800 hover:underline"
                  >
                    Retur Semua Item
                  </button>
                </div>
                <div className="border border-stone-200 rounded-lg divide-y divide-stone-100">
                  {refundModalOrder.items.map((it) => {
                    const already = Number(it.returnedQty) || 0;
                    const maxQty = Math.max(0, it.quantity - already);
                    const curQty = Number(returnQtyMap[it.productId]) || 0;
                    return (
                      <div key={it.productId} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-stone-900 truncate">{it.name}</p>
                          <p className="text-[11px] text-stone-500">
                            Dibeli {it.quantity} {it.unitSymbol}
                            {already > 0 ? ` · Sudah retur ${already}` : ''} · {formatRp(it.unitPrice)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={curQty <= 0}
                            onClick={() => {
                              const nextMap = { ...returnQtyMap, [it.productId]: Math.max(0, curQty - 1) };
                              setReturnQtyMap(nextMap);
                              setRefundAmount(computeReturnSummary(refundModalOrder, nextMap).itemsRefund);
                            }}
                            className="w-7 h-7 rounded border border-stone-200 text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                          >
                            -
                          </button>
                          <span className="w-8 text-center font-mono font-semibold tabular-nums">{curQty}</span>
                          <button
                            type="button"
                            disabled={curQty >= maxQty}
                            onClick={() => {
                              const nextMap = { ...returnQtyMap, [it.productId]: Math.min(maxQty, curQty + 1) };
                              setReturnQtyMap(nextMap);
                              setRefundAmount(computeReturnSummary(refundModalOrder, nextMap).itemsRefund);
                            }}
                            className="w-7 h-7 rounded border border-stone-200 text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Condition: Damaged/Expired vs Resellable */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700">Kondisi Barang Retur</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setReturnCondition('damaged');
                      if (!refundReason || refundReason === 'Retur barang layak jual') {
                        setRefundReason('Retur kemasan rusak / expired');
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      returnCondition === 'damaged'
                        ? 'bg-red-50 border-red-400 text-red-900'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <p className="font-semibold">Rusak Kemasan / Expired</p>
                    <p className="text-[11px] opacity-80 mt-0.5">Tidak masuk stok jual; HPP otomatis dicatat rugi di Profit &amp; Loss.</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnCondition('resellable');
                      if (!refundReason || refundReason === 'Retur kemasan rusak / expired') {
                        setRefundReason('Retur barang layak jual');
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      returnCondition === 'resellable'
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <p className="font-semibold">Layak Jual (Restok)</p>
                    <p className="text-[11px] opacity-80 mt-0.5">Stok kembali bertambah ke gudang tanpa kerugian HPP.</p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-stone-600 mb-1">
                    Nominal Potong / Refund (Maks {formatRp(summary.maxRefundable)})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={summary.maxRefundable}
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-600 mb-1">Alasan Retur</label>
                  <input
                    type="text"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Mis. Kemasan bocor / expired"
                    className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Impact Preview */}
              {effectiveRefund > 0 && (
                <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Potong Piutang Dagang (1100)</span>
                    <span className="font-mono font-semibold text-emerald-700">-{formatRp(debtCut)}</span>
                  </div>
                  {cashBack > 0 && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Pengembalian Kas (1010)</span>
                      <span className="font-mono font-semibold text-stone-900">-{formatRp(cashBack)}</span>
                    </div>
                  )}
                  {returnCondition === 'damaged' && estLossCogs > 0 && (
                    <div className="flex justify-between pt-1 border-t border-stone-200">
                      <span className="text-red-700 font-medium">Kerugian Rusak/Expired di P&amp;L (6040)</span>
                      <span className="font-mono font-semibold text-red-700">-{formatRp(estLossCogs)}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRefundModalOrder(null)}
                  className="px-4 py-2 text-xs font-medium border border-stone-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={effectiveRefund <= 0}
                  onClick={async () => {
                    await refundOrder(
                      refundModalOrder,
                      effectiveRefund,
                      returnCondition === 'resellable',
                      refundReason,
                      {
                        returnCondition,
                        returnedItems: returnedItemsPayload.length > 0 ? returnedItemsPayload : undefined,
                      }
                    );
                    setRefundModalOrder(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                >
                  Konfirmasi Retur · {formatRp(effectiveRefund)}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
