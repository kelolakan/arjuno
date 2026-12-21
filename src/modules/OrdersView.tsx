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
  const [restock, setRestock] = useState(true);
  const [refundReason, setRefundReason] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === 'paid' && !(o.status === 'completed' && o.paymentStatus === 'paid')) return false;
      if (filter === 'due' && !(o.status === 'completed' && o.dueAmount > 0)) return false;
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

  const handleOpenRefund = (order: Order) => {
    setRefundModalOrder(order);
    setRefundAmount(order.grandTotal - order.refundedAmount);
    setRestock(true);
    setRefundReason('Retur kemasan / batal beli');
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

      {/* Refund Modal */}
      {refundModalOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">
                Proses Retur / Refund · {refundModalOrder.code}
              </h3>
              <button type="button" onClick={() => setRefundModalOrder(null)} className="text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-stone-600 mb-1">Nominal Refund (Maks {formatRp(refundModalOrder.grandTotal - refundModalOrder.refundedAmount)})</label>
                <input
                  type="number"
                  min={1}
                  max={refundModalOrder.grandTotal - refundModalOrder.refundedAmount}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={restock}
                  onChange={(e) => setRestock(e.target.checked)}
                  className="rounded border-stone-300"
                />
                Kembalikan stok kopi ke gudang (untuk refund penuh)
              </label>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Alasan Retur</label>
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRefundModalOrder(null)}
                className="px-4 py-2 text-xs font-medium border border-stone-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await refundOrder(refundModalOrder, refundAmount, restock, refundReason);
                  setRefundModalOrder(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Konfirmasi Refund
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
