import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Database, Printer, ShoppingCart } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp, formatRpCompact, toJsDate } from '../utils/format';

export function DashboardView() {
  const {
    settings,
    products,
    orders,
    customers,
    expenses,
    openRegisterDoc,
    setActiveNav,
    setReceiptOrder,
    loadDemoData,
    allowDemoSeed,
    seeding,
  } = usePos();

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status === 'completed' || o.status === 'partial_refund');
    const grossRevenue = validOrders.reduce((s, o) => s + (o.grandTotal - o.refundedAmount), 0);
    const totalCogs = validOrders.reduce((s, o) => s + o.cogsTotal, 0);
    const grossProfit = grossRevenue - totalCogs;
    const totalExpenses = expenses
      .filter((e) => e.entryType === 'expense')
      .reduce((s, e) => s + e.amount, 0);
    const totalReceivables = customers.reduce((s, c) => s + c.debtBalance, 0);
    const heldCount = orders.filter((o) => o.status === 'hold').length;
    const lowStockProducts = products.filter((p) => p.active && p.stock <= p.minStock);

    // Top products
    const prodMap = new Map<string, { name: string; sku: string; qty: number; revenue: number }>();
    validOrders.forEach((o) => {
      o.items.forEach((it) => {
        const curr = prodMap.get(it.productId) || { name: it.name, sku: it.sku, qty: 0, revenue: 0 };
        curr.qty += it.quantity;
        curr.revenue += it.subtotal;
        prodMap.set(it.productId, curr);
      });
    });
    const topProducts = [...prodMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // 7-day trend chart
    const days: { label: string; key: string; revenue: number; cogs: number; profit: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' }).format(d);
      days.push({ label, key, revenue: 0, cogs: 0, profit: 0 });
    }
    validOrders.forEach((o) => {
      const key = toJsDate(o.createdAt).toISOString().slice(0, 10);
      const bucket = days.find((d) => d.key === key);
      if (bucket) {
        const net = o.grandTotal - o.refundedAmount;
        bucket.revenue += net;
        bucket.cogs += o.cogsTotal;
        bucket.profit += net - o.cogsTotal;
      }
    });

    return {
      grossRevenue,
      totalCogs,
      grossProfit,
      totalExpenses,
      totalReceivables,
      validCount: validOrders.length,
      heldCount,
      lowStockProducts,
      topProducts,
      chartData: days,
    };
  }, [orders, customers, expenses, products]);

  const showEmptySeedBanner = allowDemoSeed && products.length === 0 && !settings?.demoSeeded;

  return (
    <div className="space-y-6">
      {showEmptySeedBanner && (
        <div className="bg-white border border-amber-300 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-stone-900">
              Mulai Cepat: Muat Data Contoh Distributor Kopi Prigen & Pandaan
            </h2>
            <p className="text-sm text-stone-600 max-w-2xl">
              Isi katalog awal (Robusta Arjuno, Arabika Welirang, Excelsa Prigen, House Blend Warkop, Paket Bal/Dus),
              supplier petani, pelanggan warkop/kafe Pasuruan, shift kasir, kupon, dan Chart of Accounts dalam satu klik.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={loadDemoData}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Memuat Data...' : 'Muat Data Contoh Prigen'}
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-stone-500">Total Sales Revenue</p>
          <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">
            {formatRp(metrics.grossRevenue)}
          </p>
          <p className="text-xs text-stone-500">
            {metrics.validCount} transaksi selesai · {metrics.heldCount} ditahan (hold)
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-stone-500">Gross Profit (Penjualan − COGS)</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatRp(metrics.grossProfit)}
          </p>
          <p className="text-xs text-stone-500 tabular-nums">
            COGS: {formatRpCompact(metrics.totalCogs)} · Expenses: {formatRpCompact(metrics.totalExpenses)}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-stone-500">Accounts Receivable (Piutang)</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {formatRp(metrics.totalReceivables)}
          </p>
          <p className="text-xs text-stone-500">
            {customers.filter((c) => c.debtBalance > 0).length} mitra pelanggan bertempo
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-stone-500">Status Kasir & Stok Gudang</p>
          <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">
            {openRegisterDoc ? formatRp(openRegisterDoc.expectedBalance) : 'Shift Tutup'}
          </p>
          <p className="text-xs text-stone-500">
            {openRegisterDoc ? `${openRegisterDoc.name}` : 'Belum ada shift terbuka'} ·{' '}
            <span className={metrics.lowStockProducts.length > 0 ? 'text-red-700 font-medium' : 'text-emerald-700'}>
              {metrics.lowStockProducts.length} produk stok menipis
            </span>
          </p>
        </div>
      </div>

      {/* Main Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-bold text-stone-900">Tren Revenue vs COGS (7 Hari Terakhir)</h3>
              <p className="text-xs text-stone-500">Ringkasan pergerakan omzet harian dan beban pokok penjualan kopi bubuk</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('reports')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap"
            >
              Lihat Laporan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#B45309" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#B45309" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="cogsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#57534E" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#57534E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716C' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#78716C' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatRpCompact(Number(v))}
                  width={76}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatRp(Number(value) || 0),
                    name === 'revenue' ? 'Sales Revenue' : 'COGS',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E7E5E4',
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                  }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#B45309" strokeWidth={2} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="cogs" stroke="#57534E" strokeWidth={1.5} fill="url(#cogsGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-base font-bold text-stone-900">Peringatan Stok Minimum</h3>
              <p className="text-xs text-stone-500">Produk yang perlu segera di-restok (PO)</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('procurement')}
              className="text-xs font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap"
            >
              Buat PO
            </button>
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-stone-500 text-xs">
              <p>Semua stok kopi bubuk berada di atas batas minimum.</p>
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {metrics.lowStockProducts.slice(0, 6).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-stone-900 truncate">{p.name}</p>
                    <p className="text-xs text-stone-500 font-mono">
                      {p.sku} · Min {p.minStock} {p.unitSymbol}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-red-700 tabular-nums">
                      {p.stock} {p.unitSymbol}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Grid: Recent Orders & Best Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-stone-900">Transaksi Terbaru</h3>
              <p className="text-xs text-stone-500">Penjualan ritel, warkop, kafe, dan pengiriman grosir terakhir</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('pos')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Transaksi Baru
            </button>
          </div>
          {orders.length === 0 ? (
            <div className="p-8 text-center text-sm text-stone-500">
              Belum ada transaksi penjualan. Buka Kasir POS untuk mencatat pesanan pertama.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-xs text-stone-500 bg-stone-50/70">
                    <th className="py-2.5 px-4 font-medium">No. Faktur</th>
                    <th className="py-2.5 px-4 font-medium">Pelanggan</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total</th>
                    <th className="py-2.5 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-2.5 px-4">
                        <p className="font-mono text-xs font-semibold text-stone-900">{o.code}</p>
                        <p className="text-[11px] text-stone-500">{formatDateTimeID(o.createdAt)}</p>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-stone-900">{o.customerName}</p>
                        <p className="text-xs text-stone-500">{o.items.length} item · {o.cashierName}</p>
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        {o.status === 'hold' ? (
                          <span className="font-medium text-amber-700">Ditahan (Hold)</span>
                        ) : o.status === 'refunded' ? (
                          <span className="font-medium text-red-700">Refund</span>
                        ) : o.paymentStatus === 'paid' ? (
                          <span className="font-medium text-emerald-700">Lunas</span>
                        ) : (
                          <span className="font-medium text-amber-700">Tempo · Sisa {formatRpCompact(o.dueAmount)}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-stone-900 tabular-nums">
                        {formatRp(o.grandTotal)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(o)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
                          title="Cetak Struk / Faktur"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Cetak
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Products */}
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <h3 className="font-display text-base font-bold text-stone-900">Produk Kopi Terlaris</h3>
          <p className="text-xs text-stone-500 mb-4">Berdasarkan total nilai penjualan</p>
          {metrics.topProducts.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">Belum ada data penjualan produk.</p>
          ) : (
            <div className="divide-y divide-stone-100">
              {metrics.topProducts.map((tp, idx) => (
                <div key={tp.sku} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-stone-900 truncate">
                      {idx + 1}. {tp.name}
                    </p>
                    <p className="text-xs text-stone-500 font-mono">
                      {tp.sku} · Terjual {tp.qty} unit
                    </p>
                  </div>
                  <p className="font-mono text-xs font-semibold text-stone-900 tabular-nums shrink-0">
                    {formatRp(tp.revenue)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
