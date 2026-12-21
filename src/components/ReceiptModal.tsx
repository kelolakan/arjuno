import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp, groupLabel } from '../utils/format';

export function ReceiptModal() {
  const { receiptOrder, setReceiptOrder, settings } = usePos();
  const [mode, setMode] = useState<'thermal' | 'invoice'>('thermal');

  if (!receiptOrder) return null;

  const storeName = settings?.storeName || 'UD. Kopi Arjuno Prigen';
  const address = settings?.address || 'Jl. Raya Prigen - Pandaan No. 48, Kab. Pasuruan';
  const phone = settings?.phone || '0812-3456-7890';
  const npwp = settings?.npwp || '';
  const footer = settings?.receiptFooter || 'Terima kasih atas kepercayaan Anda.';

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-stone-200 rounded-xl max-w-2xl w-full overflow-hidden my-auto">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-base font-bold text-stone-900">Cetak Dokumen Transaksi</h2>
            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('thermal')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'thermal' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Struk Thermal 80mm
              </button>
              <button
                type="button"
                onClick={() => setMode('invoice')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'invoice' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Faktur Grosir A4
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={() => setReceiptOrder(null)}
              className="p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-200/60 transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 bg-stone-100 max-h-[78vh] overflow-y-auto flex justify-center">
          {mode === 'thermal' ? (
            <div
              id="printable-receipt"
              className="w-[340px] bg-white border border-stone-200 p-5 font-mono text-xs text-stone-900 space-y-3"
            >
              <div className="text-center border-b border-dashed border-stone-300 pb-3 space-y-1">
                <p className="text-sm font-bold tracking-tight">{storeName}</p>
                <p className="text-[11px] text-stone-600 leading-snug">{address}</p>
                <p className="text-[11px] text-stone-600">Telp: {phone}</p>
                {npwp && <p className="text-[10px] text-stone-500">NPWP: {npwp}</p>}
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-stone-300 pb-2.5">
                <div className="flex justify-between">
                  <span className="text-stone-500">No. Nota</span>
                  <span className="font-semibold">{receiptOrder.code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Tanggal</span>
                  <span>{formatDateTimeID(receiptOrder.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Pelanggan</span>
                  <span className="text-right">{receiptOrder.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Kasir</span>
                  <span>{receiptOrder.cashierName}</span>
                </div>
              </div>

              <div className="space-y-2 border-b border-dashed border-stone-300 pb-2.5">
                {receiptOrder.items.map((item, idx) => (
                  <div key={`${item.productId}_${idx}`} className="space-y-0.5">
                    <p className="font-semibold text-[11px]">{item.name}</p>
                    <div className="flex justify-between text-[11px] tabular-nums">
                      <span className="text-stone-600">
                        {item.quantity} {item.unitSymbol} × {formatRp(item.unitPrice)}
                        {item.discount > 0 ? ` (-${formatRp(item.discount)})` : ''}
                      </span>
                      <span>{formatRp(item.subtotal)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px] tabular-nums border-b border-dashed border-stone-300 pb-2.5">
                <div className="flex justify-between">
                  <span className="text-stone-600">Subtotal</span>
                  <span>{formatRp(receiptOrder.subtotal)}</span>
                </div>
                {receiptOrder.orderDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">Diskon Nota</span>
                    <span>-{formatRp(receiptOrder.orderDiscount)}</span>
                  </div>
                )}
                {receiptOrder.couponDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">Kupon ({receiptOrder.couponCode})</span>
                    <span>-{formatRp(receiptOrder.couponDiscount)}</span>
                  </div>
                )}
                {receiptOrder.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">PPN / Pajak</span>
                    <span>{formatRp(receiptOrder.taxAmount)}</span>
                  </div>
                )}
                {receiptOrder.shippingFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">Ongkos Kirim</span>
                    <span>{formatRp(receiptOrder.shippingFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-bold pt-1 border-t border-stone-200">
                  <span>TOTAL</span>
                  <span>{formatRp(receiptOrder.grandTotal)}</span>
                </div>
              </div>

              <div className="space-y-1 text-[11px] tabular-nums border-b border-dashed border-stone-300 pb-2.5">
                {receiptOrder.payments.map((p, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-stone-600">Bayar ({p.method})</span>
                    <span>{formatRp(p.amount)}</span>
                  </div>
                ))}
                {receiptOrder.changeAmount > 0 && (
                  <div className="flex justify-between font-semibold">
                    <span>Kembalian</span>
                    <span>{formatRp(receiptOrder.changeAmount)}</span>
                  </div>
                )}
                {receiptOrder.dueAmount > 0 && (
                  <div className="flex justify-between font-semibold text-red-700">
                    <span>Sisa Piutang / Tempo</span>
                    <span>{formatRp(receiptOrder.dueAmount)}</span>
                  </div>
                )}
              </div>

              <p className="text-center text-[10px] text-stone-500 leading-relaxed pt-1">{footer}</p>
            </div>
          ) : (
            <div id="printable-receipt" className="w-full bg-white border border-stone-200 p-8 text-stone-900 space-y-6">
              <div className="flex justify-between items-start border-b border-stone-200 pb-5">
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-bold text-stone-900">{storeName}</h3>
                  <p className="text-xs text-stone-600 max-w-sm">{address}</p>
                  <p className="text-xs text-stone-600">
                    Telp: {phone} {npwp ? `· NPWP: ${npwp}` : ''}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <p className="font-display text-lg font-bold text-stone-900">FAKTUR PENJUALAN</p>
                  <p className="font-mono text-xs font-semibold text-amber-800">{receiptOrder.code}</p>
                  <p className="text-xs text-stone-500">{formatDateTimeID(receiptOrder.createdAt)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 text-xs">
                <div className="space-y-1">
                  <p className="text-stone-500 font-medium">Kepada Pelanggan</p>
                  <p className="font-semibold text-stone-900">{receiptOrder.customerName}</p>
                  <p className="text-stone-600">{groupLabel(receiptOrder.customerGroup)}</p>
                  {receiptOrder.deliveryAddress && <p className="text-stone-600">{receiptOrder.deliveryAddress}</p>}
                </div>
                <div className="space-y-1 text-right">
                  <p className="text-stone-500 font-medium">Informasi Pesanan</p>
                  <p className="text-stone-900">
                    Tipe: {receiptOrder.orderType === 'wholesale' ? 'Grosir / Kirim' : receiptOrder.orderType === 'delivery' ? 'Antar Kurir' : 'Ambil di Toko'}
                  </p>
                  <p className="text-stone-900">
                    Status Bayar: {receiptOrder.paymentStatus === 'paid' ? 'Lunas' : receiptOrder.paymentStatus === 'partial' ? 'Bayar Sebagian' : 'Belum Lunas'}
                  </p>
                  <p className="text-stone-600">Kasir: {receiptOrder.cashierName}</p>
                </div>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-stone-300 text-stone-600 text-left">
                    <th className="py-2 font-semibold">SKU & Produk</th>
                    <th className="py-2 font-semibold text-right">Qty</th>
                    <th className="py-2 font-semibold text-right">Harga Satuan</th>
                    <th className="py-2 font-semibold text-right">Diskon</th>
                    <th className="py-2 font-semibold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 tabular-nums">
                  {receiptOrder.items.map((item, idx) => (
                    <tr key={`${item.productId}_${idx}`}>
                      <td className="py-2.5">
                        <p className="font-medium text-stone-900">{item.name}</p>
                        <p className="font-mono text-[11px] text-stone-500">{item.sku}</p>
                      </td>
                      <td className="py-2.5 text-right font-mono">
                        {item.quantity} {item.unitSymbol}
                      </td>
                      <td className="py-2.5 text-right font-mono">{formatRp(item.unitPrice)}</td>
                      <td className="py-2.5 text-right font-mono">{item.discount > 0 ? `-${formatRp(item.discount)}` : '-'}</td>
                      <td className="py-2.5 text-right font-mono font-semibold">{formatRp(item.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-64 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal</span>
                    <span className="font-mono">{formatRp(receiptOrder.subtotal)}</span>
                  </div>
                  {receiptOrder.orderDiscount > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Diskon Nota</span>
                      <span className="font-mono">-{formatRp(receiptOrder.orderDiscount)}</span>
                    </div>
                  )}
                  {receiptOrder.couponDiscount > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Kupon ({receiptOrder.couponCode})</span>
                      <span className="font-mono">-{formatRp(receiptOrder.couponDiscount)}</span>
                    </div>
                  )}
                  {receiptOrder.taxAmount > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Pajak / PPN</span>
                      <span className="font-mono">{formatRp(receiptOrder.taxAmount)}</span>
                    </div>
                  )}
                  {receiptOrder.shippingFee > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Ongkos Kirim</span>
                      <span className="font-mono">{formatRp(receiptOrder.shippingFee)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold text-stone-900 pt-2 border-t border-stone-300">
                    <span>Total Tagihan</span>
                    <span className="font-mono">{formatRp(receiptOrder.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Sudah Dibayar</span>
                    <span className="font-mono">{formatRp(receiptOrder.paidAmount)}</span>
                  </div>
                  {receiptOrder.dueAmount > 0 && (
                    <div className="flex justify-between text-red-700 font-semibold">
                      <span>Sisa Piutang</span>
                      <span className="font-mono">{formatRp(receiptOrder.dueAmount)}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-8 pt-6 border-t border-stone-200 text-xs text-stone-500">
                <div>
                  <p>{footer}</p>
                  {receiptOrder.note && <p className="mt-1 text-stone-700">Catatan: {receiptOrder.note}</p>}
                </div>
                <div className="grid grid-cols-2 gap-4 text-center pt-4">
                  <div>
                    <p className="mb-10">Penerima</p>
                    <p className="border-t border-stone-300 pt-1 text-stone-700">{receiptOrder.customerName}</p>
                  </div>
                  <div>
                    <p className="mb-10">Hormat Kami</p>
                    <p className="border-t border-stone-300 pt-1 text-stone-700">{storeName}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
