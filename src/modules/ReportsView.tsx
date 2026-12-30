import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { downloadCSV, formatDateTimeID, formatRp, formatRpCompact } from '../utils/format';

export function ReportsView() {
  const { orders, products, expenses } = usePos();
  const [tab, setTab] = useState<'pnl' | 'products' | 'inventory' | 'tax'>('pnl');

  const analytics = useMemo(() => {
    const valid = orders.filter((o) => o.status === 'completed' || o.status === 'partial_refund');
    const grossSales = valid.reduce((s, o) => s + o.subtotal + o.itemDiscountTotal, 0);
    const totalDiscounts = valid.reduce((s, o) => s + o.itemDiscountTotal + o.orderDiscount + o.couponDiscount, 0);
    const totalRefunds = orders.reduce((s, o) => s + o.refundedAmount, 0);
    const netRevenue = valid.reduce((s, o) => s + (o.grandTotal - o.taxAmount - o.refundedAmount), 0);
    const cogs = valid.reduce((s, o) => s + o.cogsTotal, 0);
    const grossProfit = netRevenue - cogs;
    const grossMarginPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;

    const opExpenseEntries = expenses.filter((e) => e.entryType === 'expense');
    const opExpenses = opExpenseEntries.reduce((s, e) => s + e.amount, 0);
    const shrinkageEntries = expenses.filter((e) => e.entryType === 'shrinkage');
    const shrinkageLoss = shrinkageEntries.reduce((s, e) => s + e.amount, 0);
    const netProfit = grossProfit - opExpenses - shrinkageLoss;
    const totalTaxCollected = valid.reduce((s, o) => s + o.taxAmount, 0);

    const sumByCategory = (rows: typeof expenses) => {
      const map = new Map<string, { category: string; count: number; total: number }>();
      rows.forEach((r) => {
        const key = r.category || 'Lainnya';
        const curr = map.get(key) || { category: key, count: 0, total: 0 };
        curr.count += 1;
        curr.total += r.amount;
        map.set(key, curr);
      });
      return [...map.values()].sort((a, b) => b.total - a.total);
    };
    const shrinkageByCategory = sumByCategory(shrinkageEntries);
    const opExpensesByCategory = sumByCategory(opExpenseEntries);

    // Product performance
    const byProd = new Map<string, { sku: string; name: string; qty: number; revenue: number; cogs: number; profit: number }>();
    valid.forEach((o) => {
      o.items.forEach((it) => {
        const curr = byProd.get(it.productId) || {
          sku: it.sku,
          name: it.name,
          qty: 0,
          revenue: 0,
          cogs: 0,
          profit: 0,
        };
        curr.qty += it.quantity;
        curr.revenue += it.subtotal;
        curr.cogs += it.purchasePrice * it.quantity;
        curr.profit += it.subtotal - it.purchasePrice * it.quantity;
        byProd.set(it.productId, curr);
      });
    });
    const productRows = [...byProd.values()].sort((a, b) => b.revenue - a.revenue);

    // Inventory valuation
    const totalStockUnits = products.reduce((s, p) => s + p.stock, 0);
    const inventoryCostValue = products.reduce((s, p) => s + p.stock * p.purchasePrice, 0);
    const inventoryRetailValue = products.reduce((s, p) => s + p.stock * p.retailPrice, 0);
    const inventoryWholesaleValue = products.reduce((s, p) => s + p.stock * p.wholesalePrice, 0);

    return {
      validCount: valid.length,
      grossSales,
      totalDiscounts,
      totalRefunds,
      netRevenue,
      cogs,
      grossProfit,
      grossMarginPct,
      opExpenses,
      opExpenseEntries,
      opExpensesByCategory,
      shrinkageLoss,
      shrinkageCount: shrinkageEntries.length,
      shrinkageEntries,
      shrinkageByCategory,
      netProfit,
      totalTaxCollected,
      productRows,
      totalStockUnits,
      inventoryCostValue,
      inventoryRetailValue,
      inventoryWholesaleValue,
    };
  }, [orders, products, expenses]);

  const exportCsv = () => {
    if (tab === 'products') {
      downloadCSV(
        'laporan-penjualan-produk-kopi.csv',
        ['SKU', 'Nama Produk', 'Qty Terjual', 'Sales Revenue', 'COGS', 'Gross Profit'],
        analytics.productRows.map((r) => [r.sku, r.name, r.qty, r.revenue, r.cogs, r.profit])
      );
    } else if (tab === 'inventory') {
      downloadCSV(
        'valuasi-inventori-kopi.csv',
        ['SKU', 'Nama Produk', 'Stok', 'HPP', 'Nilai Aset (Cost)', 'Potensi Grosir', 'Potensi Eceran'],
        products.map((p) => [
          p.sku,
          p.name,
          p.stock,
          p.purchasePrice,
          p.stock * p.purchasePrice,
          p.stock * p.wholesalePrice,
          p.stock * p.retailPrice,
        ])
      );
    } else {
      downloadCSV(
        'laporan-profit-and-loss.csv',
        ['Komponen', 'Nilai (IDR)'],
        [
          ['Gross Sales', analytics.grossSales],
          ['Discounts & Coupons', -analytics.totalDiscounts],
          ['Refunds / Returns', -analytics.totalRefunds],
          ['Net Sales Revenue', analytics.netRevenue],
          ['COGS (Cost of Goods Sold)', -analytics.cogs],
          ['Gross Profit', analytics.grossProfit],
          ['Operating Expenses', -analytics.opExpenses],
          ['Kerugian Barang Rusak / Expired (Shrinkage)', -analytics.shrinkageLoss],
          ['Net Profit', analytics.netProfit],
        ]
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
          {(
            [
              ['pnl', 'Profit & Loss (Laba Rugi)'],
              ['products', 'Penjualan per Produk'],
              ['inventory', 'Inventory Valuation'],
              ['tax', 'Laporan Pajak (PPN)'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === k ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Ekspor CSV
        </button>
      </div>

      {/* Tab 1: Profit & Loss */}
      {tab === 'pnl' && (
        <div className="space-y-5">
          <div className="bg-white border border-stone-200 rounded-xl p-6 max-w-3xl space-y-4">
            <div className="border-b border-stone-200 pb-3">
              <h2 className="font-display text-lg font-bold text-stone-900">Profit & Loss Statement (Laporan Laba Rugi)</h2>
              <p className="text-xs text-stone-500">Rekapitulasi berdasarkan {analytics.validCount} transaksi selesai, beban operasional, dan kerugian barang rusak/expired</p>
            </div>
            <div className="divide-y divide-stone-100 text-sm tabular-nums">
              <div className="py-2.5 flex justify-between">
                <span className="text-stone-700">Gross Sales</span>
                <span className="font-mono font-medium">{formatRp(analytics.grossSales)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-stone-600">
                <span>Discounts & Promo Coupons</span>
                <span className="font-mono">-{formatRp(analytics.totalDiscounts)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-stone-600">
                <span>Sales Returns / Refunds</span>
                <span className="font-mono">-{formatRp(analytics.totalRefunds)}</span>
              </div>
              <div className="py-3 flex justify-between font-semibold text-stone-900 bg-stone-50/70 px-3 -mx-3">
                <span>Net Sales Revenue</span>
                <span className="font-mono">{formatRp(analytics.netRevenue)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-stone-600">
                <span>COGS (Cost of Goods Sold)</span>
                <span className="font-mono">-{formatRp(analytics.cogs)}</span>
              </div>
              <div className="py-3 flex justify-between font-semibold text-emerald-700">
                <span>Gross Profit ({analytics.grossMarginPct.toFixed(1)}% Margin)</span>
                <span className="font-mono">{formatRp(analytics.grossProfit)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-stone-600">
                <span>Operating Expenses ({analytics.opExpenseEntries.length} catatan)</span>
                <span className="font-mono">-{formatRp(analytics.opExpenses)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-red-700">
                <span>
                  Kerugian Barang Rusak / Expired (Shrinkage)
                  {analytics.shrinkageCount > 0 ? ` · ${analytics.shrinkageCount} kejadian` : ''}
                </span>
                <span className="font-mono">-{formatRp(analytics.shrinkageLoss)}</span>
              </div>
              <div className="py-3.5 flex justify-between text-base font-bold text-stone-900 border-t-2 border-stone-300">
                <span>Net Profit (Laba Bersih)</span>
                <span className={`font-mono ${analytics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {formatRp(analytics.netProfit)}
                </span>
              </div>
            </div>
          </div>

          {/* Rincian Kerugian Barang Rusak / Expired */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">
                  Rincian Kerugian Barang Rusak / Expired (Akun 6040)
                </h3>
                <p className="text-xs text-stone-500">
                  Detail sumber kerugian dari retur barang rusak/expired (dibuang) maupun write-off stok gudang
                </p>
              </div>
              {analytics.shrinkageByCategory.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {analytics.shrinkageByCategory.map((c) => (
                    <span
                      key={c.category}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-red-50 text-red-800 border border-red-200 rounded-md tabular-nums"
                    >
                      <span>{c.category} ({c.count})</span>
                      <strong className="font-mono">{formatRp(c.total)}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
            {analytics.shrinkageEntries.length === 0 ? (
              <div className="p-6 text-xs text-stone-500">
                Belum ada catatan kerugian barang rusak atau expired.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                      <th className="py-2.5 px-4 font-medium">Tanggal</th>
                      <th className="py-2.5 px-4 font-medium">Ref</th>
                      <th className="py-2.5 px-4 font-medium">Sumber / Kategori</th>
                      <th className="py-2.5 px-4 font-medium">Keterangan &amp; Alasan</th>
                      <th className="py-2.5 px-4 font-medium">Dicatat Oleh</th>
                      <th className="py-2.5 px-4 font-medium text-right">Nilai Rugi (HPP)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                    {analytics.shrinkageEntries.map((e) => (
                      <tr key={e.id} className="hover:bg-stone-50/60">
                        <td className="py-2.5 px-4 text-stone-500 whitespace-nowrap">{formatDateTimeID(e.createdAt)}</td>
                        <td className="py-2.5 px-4 font-mono text-stone-700 whitespace-nowrap">{e.referenceCode || '-'}</td>
                        <td className="py-2.5 px-4 font-medium text-red-800 whitespace-nowrap">{e.category}</td>
                        <td className="py-2.5 px-4 text-stone-700">{e.description}</td>
                        <td className="py-2.5 px-4 text-stone-500 whitespace-nowrap">{e.recordedBy || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-red-700 whitespace-nowrap">
                          -{formatRp(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Rincian Beban Operasional (termasuk biaya perbaikan kemasan / repackaging, listrik, logistik) */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">
                  Rincian Beban Operasional (Operating Expenses)
                </h3>
                <p className="text-xs text-stone-500">
                  Termasuk biaya listrik/roastery, pengiriman, gaji/komisi, maupun biaya perbaikan kemasan (repackaging)
                </p>
              </div>
              {analytics.opExpensesByCategory.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {analytics.opExpensesByCategory.map((c) => (
                    <span
                      key={c.category}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-200 rounded-md tabular-nums"
                    >
                      <span>{c.category} ({c.count})</span>
                      <strong className="font-mono">{formatRp(c.total)}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
            {analytics.opExpenseEntries.length === 0 ? (
              <div className="p-6 text-xs text-stone-500">
                Belum ada catatan beban operasional. Catat biaya baru (mis. perbaikan kemasan, listrik, logistik) di menu Akuntansi &amp; Pajak.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                      <th className="py-2.5 px-4 font-medium">Tanggal</th>
                      <th className="py-2.5 px-4 font-medium">Kategori Biaya</th>
                      <th className="py-2.5 px-4 font-medium">Keterangan</th>
                      <th className="py-2.5 px-4 font-medium">Metode</th>
                      <th className="py-2.5 px-4 font-medium text-right">Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                    {analytics.opExpenseEntries.map((e) => (
                      <tr key={e.id} className="hover:bg-stone-50/60">
                        <td className="py-2.5 px-4 text-stone-500 whitespace-nowrap">{formatDateTimeID(e.createdAt)}</td>
                        <td className="py-2.5 px-4 font-medium text-stone-900 whitespace-nowrap">{e.category}</td>
                        <td className="py-2.5 px-4 text-stone-700">{e.description}</td>
                        <td className="py-2.5 px-4 text-stone-500 whitespace-nowrap">{e.paymentMethod || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-800 whitespace-nowrap">
                          -{formatRp(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Sales by Product */}
      {tab === 'products' && (
        <div className="space-y-5">
          {analytics.productRows.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <h3 className="font-display text-base font-bold text-stone-900 mb-3">Grafik Revenue & Gross Profit per Produk</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.productRows.slice(0, 8)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                    <XAxis dataKey="sku" tick={{ fontSize: 11, fill: '#78716C' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#78716C' }} axisLine={false} tickLine={false} tickFormatter={(v) => formatRpCompact(Number(v))} width={76} />
                    <Tooltip formatter={(val) => formatRp(Number(val) || 0)} />
                    <Bar dataKey="revenue" name="Sales Revenue" fill="#B45309" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" name="Gross Profit" fill="#15803D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">SKU & Produk</th>
                    <th className="py-3 px-4 font-medium text-right">Qty Terjual</th>
                    <th className="py-3 px-4 font-medium text-right">Sales Revenue</th>
                    <th className="py-3 px-4 font-medium text-right">COGS</th>
                    <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {analytics.productRows.map((r) => (
                    <tr key={r.sku}>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-stone-900">{r.name}</p>
                        <p className="font-mono text-stone-500">{r.sku}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">{r.qty}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatRp(r.revenue)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-stone-600">{formatRp(r.cogs)}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700">{formatRp(r.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Inventory Valuation */}
      {tab === 'inventory' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Total Inventory Asset Value (HPP)</p>
              <p className="font-mono text-xl font-bold text-stone-900 mt-1">{formatRp(analytics.inventoryCostValue)}</p>
              <p className="text-xs text-stone-500 mt-1">{analytics.totalStockUnits.toLocaleString('id-ID')} unit di gudang</p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Potensi Nilai Grosir (Warkop/Kafe)</p>
              <p className="font-mono text-xl font-bold text-amber-800 mt-1">{formatRp(analytics.inventoryWholesaleValue)}</p>
              <p className="text-xs text-emerald-700 mt-1">
                Est. Margin: {formatRp(analytics.inventoryWholesaleValue - analytics.inventoryCostValue)}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <p className="text-xs text-stone-500">Potensi Nilai Eceran (Retail)</p>
              <p className="font-mono text-xl font-bold text-emerald-700 mt-1">{formatRp(analytics.inventoryRetailValue)}</p>
              <p className="text-xs text-emerald-700 mt-1">
                Est. Margin: {formatRp(analytics.inventoryRetailValue - analytics.inventoryCostValue)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Produk</th>
                    <th className="py-3 px-4 font-medium text-right">Stok</th>
                    <th className="py-3 px-4 font-medium text-right">HPP / Unit</th>
                    <th className="py-3 px-4 font-medium text-right">Nilai Aset (Cost)</th>
                    <th className="py-3 px-4 font-medium text-right">Nilai Grosir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-stone-900">{p.name}</p>
                        <p className="font-mono text-stone-500">{p.sku}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">
                        {p.stock} {p.unitSymbol}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatRp(p.purchasePrice)}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatRp(p.stock * p.purchasePrice)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatRp(p.stock * p.wholesalePrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Tax Report */}
      {tab === 'tax' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 max-w-2xl space-y-4">
          <h3 className="font-display text-lg font-bold text-stone-900">Ringkasan Tax Payable (PPN Keluaran)</h3>
          <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums">{formatRp(analytics.totalTaxCollected)}</p>
          <p className="text-xs text-stone-500">
            Total PPN yang dipungut dari seluruh faktur penjualan aktif. Gunakan data ini untuk rekonsiliasi SPT Masa PPN.
          </p>
          <div className="divide-y divide-stone-100 text-xs tabular-nums pt-2">
            {orders
              .filter((o) => o.taxAmount > 0 && o.status !== 'refunded')
              .map((o) => (
                <div key={o.id} className="py-2.5 flex justify-between">
                  <div>
                    <p className="font-mono font-semibold text-stone-900">{o.code}</p>
                    <p className="text-stone-500">{o.customerName}</p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="font-semibold text-stone-900">{formatRp(o.taxAmount)}</p>
                    <p className="text-stone-500">DPP: {formatRp(o.grandTotal - o.taxAmount)}</p>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
