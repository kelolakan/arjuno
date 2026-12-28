import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingBag,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { CustomerLocationFields, StorePhotoLightbox } from '../components/CustomerLocationFields';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp, toJsDate } from '../utils/format';
import { getCustomerMapsHref } from '../utils/storeLocation';
import type { CartItem, Customer, CustomerGroup, Order, PaymentMethod, Product } from '../types/pos';

type SalesTab = 'rute' | 'order' | 'tagih' | 'rekap';

const PAY_METHODS: PaymentMethod[] = ['Tunai', 'QRIS', 'Transfer BCA', 'Transfer BRI', 'Tempo / Piutang'];

function getPriceByGroup(product: Product, group: CustomerGroup): number {
  if (group === 'reseller') return product.resellerPrice || product.wholesalePrice || product.retailPrice;
  if (group === 'warkop' || group === 'kafe') return product.wholesalePrice || product.retailPrice;
  return product.retailPrice;
}

function groupLabel(group: CustomerGroup): string {
  switch (group) {
    case 'warkop':
      return 'Mitra Warkop';
    case 'kafe':
      return 'Kafe / Kedai';
    case 'reseller':
      return 'Agen / Reseller';
    default:
      return 'Umum / Eceran';
  }
}

function buildWaHref(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function buildInvoiceWaText(order: Order, storeName: string): string {
  const itemLines = order.items
    .map((it) => `- ${it.name} (${it.quantity} ${it.unitSymbol}) = ${formatRp(it.subtotal)}`)
    .join('\n');
  const statusText =
    order.paymentStatus === 'paid'
      ? 'LUNAS'
      : order.paymentStatus === 'partial'
      ? `DP / SEBAGIAN (Sisa ${formatRp(order.dueAmount)})`
      : `TEMPO / PIUTANG (${formatRp(order.dueAmount)})`;

  return [
    `*NOTA PENJUALAN — ${storeName}*`,
    `No. Nota: ${order.code}`,
    `Pelanggan: ${order.customerName}`,
    `Tanggal: ${formatDateTimeID(order.createdAt)}`,
    ``,
    `*Rincian Kopi:*`,
    itemLines,
    ``,
    `Total Tagihan: *${formatRp(order.grandTotal)}*`,
    `Dibayar: ${formatRp(order.paidAmount)}`,
    `Status: *${statusText}*`,
    ``,
    `Terima kasih telah bermitra dengan ${storeName}.`,
  ].join('\n');
}

export function SalesCanvasView() {
  const {
    settings,
    products,
    customers,
    orders,
    salesVisits,
    checkoutOrder,
    recordOrderPayment,
    recordSalesVisit,
    saveCustomer,
    setReceiptOrder,
    notify,
  } = usePos();

  const storeName = settings?.storeName || 'Kopi Rakyat Indonesia';

  const [tab, setTab] = useState<SalesTab>('rute');
  const [districtFilter, setDistrictFilter] = useState<string>('Semua');
  const [routeSearch, setRouteSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [tagihCustomerId, setTagihCustomerId] = useState<string>('');

  // Selected mitra & cart for field order
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Tunai');
  const [paidInput, setPaidInput] = useState<string>('');
  const [shippingFee, setShippingFee] = useState<number>(0);
  const [orderNote, setOrderNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);

  // Check-in visit sheet
  const [checkinCustomer, setCheckinCustomer] = useState<Customer | null>(null);
  const [checkinNote, setCheckinNote] = useState('');

  // Quick Add / Edit Mitra modal (supports new & existing customers with photo + GPS/Maps)
  const [addMitraOpen, setAddMitraOpen] = useState(false);
  const [editingMitra, setEditingMitra] = useState<Customer | null>(null);
  const [mitraForm, setMitraForm] = useState({
    name: '',
    group: 'warkop' as CustomerGroup,
    phone: '',
    address: '',
    district: 'Prigen',
    storePhotoUrl: '',
    mapsUrl: '',
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const [lightboxCustomer, setLightboxCustomer] = useState<Customer | null>(null);

  const openNewMitraModal = () => {
    setEditingMitra(null);
    setMitraForm({
      name: '',
      group: 'warkop',
      phone: '',
      address: '',
      district: 'Prigen',
      storePhotoUrl: '',
      mapsUrl: '',
      latitude: null,
      longitude: null,
    });
    setAddMitraOpen(true);
  };

  const openEditMitraLocation = (cust: Customer) => {
    setEditingMitra(cust);
    setMitraForm({
      name: cust.name,
      group: cust.group,
      phone: cust.phone || '',
      address: cust.address || '',
      district: cust.district || 'Prigen',
      storePhotoUrl: cust.storePhotoUrl || '',
      mapsUrl: cust.mapsUrl || '',
      latitude: cust.latitude ?? null,
      longitude: cust.longitude ?? null,
    });
    setAddMitraOpen(true);
  };

  // Collect Piutang modal
  const [collectOrder, setCollectOrder] = useState<Order | null>(null);
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('Tunai');
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectNote, setCollectNote] = useState<string>('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const activeGroup: CustomerGroup = selectedCustomer?.group || 'warkop';

  const todayKey = new Date().toDateString();

  const visitedTodayIds = useMemo(() => {
    const map = new Map<string, string>();
    salesVisits.forEach((v) => {
      if (toJsDate(v.createdAt).toDateString() === todayKey) {
        if (!map.has(v.customerId)) {
          map.set(v.customerId, v.visitStatus);
        }
      }
    });
    return map;
  }, [salesVisits, todayKey]);

  const filteredCustomers = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    return customers.filter((c) => {
      const matchDist =
        districtFilter === 'Semua' || (c.district || '').toLowerCase() === districtFilter.toLowerCase();
      const matchQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q);
      return matchDist && matchQ;
    });
  }, [customers, districtFilter, routeSearch]);

  const activeProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, productSearch]);

  const unpaidOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.status === 'hold' || o.status === 'refunded' || o.dueAmount <= 0) return false;
      if (tagihCustomerId && o.customerId !== tagihCustomerId) return false;
      return true;
    });
  }, [orders, tagihCustomerId]);

  const totalOutstandingPiutang = useMemo(
    () => unpaidOrders.reduce((s, o) => s + o.dueAmount, 0),
    [unpaidOrders]
  );

  const districtOptions = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      const d = (c.district || '').trim();
      if (d) set.add(d);
    });
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [customers]);

  const cartSummary = useMemo(() => {
    const totalQty = cart.reduce((s, it) => s + it.quantity, 0);
    const subtotal = cart.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const isInclusive = settings?.taxMode === 'inclusive';
    const taxAmount = cart.reduce((s, it) => {
      const lineNet = it.unitPrice * it.quantity;
      if (it.product.taxRate <= 0) return s;
      const tax = isInclusive
        ? lineNet - lineNet / (1 + it.product.taxRate / 100)
        : (lineNet * it.product.taxRate) / 100;
      return s + Math.round(tax);
    }, 0);
    const grandTotal = isInclusive ? subtotal + shippingFee : subtotal + taxAmount + shippingFee;
    return { totalQty, subtotal, taxAmount, grandTotal };
  }, [cart, shippingFee, settings?.taxMode]);

  const todayStats = useMemo(() => {
    const todayOrders = orders.filter(
      (o) => o.status !== 'hold' && o.status !== 'refunded' && toJsDate(o.createdAt).toDateString() === todayKey
    );
    const todayVisits = salesVisits.filter((v) => toJsDate(v.createdAt).toDateString() === todayKey);
    const omzet = todayOrders.reduce((s, o) => s + o.grandTotal, 0);
    const collected = todayVisits
      .filter((v) => v.visitStatus === 'collected')
      .reduce((s, v) => s + v.collectedAmount, 0);
    return {
      omzet,
      orderCount: todayOrders.length,
      collected,
      visitCount: todayVisits.length,
    };
  }, [orders, salesVisits, todayKey]);

  const selectCustomerForOrder = (cust: Customer) => {
    setSelectedCustomerId(cust.id);
    // Re-price existing cart items according to the new customer's tier
    setCart((prev) =>
      prev.map((ci) => ({
        ...ci,
        unitPrice: getPriceByGroup(ci.product, cust.group),
      }))
    );
    setTab('order');
  };

  const handleCustomerDropdown = (newId: string) => {
    setSelectedCustomerId(newId);
    const cust = customers.find((c) => c.id === newId);
    const nextGroup: CustomerGroup = cust?.group || 'warkop';
    setCart((prev) =>
      prev.map((ci) => ({
        ...ci,
        unitPrice: getPriceByGroup(ci.product, nextGroup),
      }))
    );
  };

  const updateCartQty = (product: Product, delta: number) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx === -1) {
        if (delta <= 0) return prev;
        if (product.stock <= 0) {
          notify(`Stok ${product.name} sedang kosong.`, 'error');
          return prev;
        }
        return [
          ...prev,
          {
            product,
            quantity: 1,
            unitPrice: getPriceByGroup(product, activeGroup),
            discount: 0,
          },
        ];
      }
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((i) => i.product.id !== product.id);
      }
      if (nextQty > product.stock) {
        notify(`Maksimal stok tersedia: ${product.stock} ${product.unitSymbol}.`, 'info');
        return prev;
      }
      const copy = [...prev];
      copy[idx] = { ...copy[idx], quantity: nextQty };
      return copy;
    });
  };

  const openCheckoutSheet = () => {
    if (cart.length === 0) return;
    setPayMethod('Tunai');
    setPaidInput(String(cartSummary.grandTotal));
    setCheckoutOpen(true);
  };

  const handleSubmitFieldOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const paidAmt = payMethod === 'Tempo / Piutang' ? 0 : Math.max(0, Number(paidInput) || 0);
      const payments =
        payMethod === 'Tempo / Piutang'
          ? [{ method: 'Tempo / Piutang' as PaymentMethod, amount: cartSummary.grandTotal, note: 'Tempo Sales Lapangan' }]
          : [{ method: payMethod, amount: paidAmt, note: 'Order Sales Canvas' }];

      const created = await checkoutOrder({
        orderType: activeGroup === 'reseller' ? 'wholesale' : 'delivery',
        customer: selectedCustomer,
        customerGroup: activeGroup,
        items: cart,
        orderDiscount: 0,
        coupon: null,
        couponDiscount: 0,
        shippingFee,
        taxAmount: cartSummary.taxAmount,
        subtotal: cartSummary.subtotal,
        itemDiscountTotal: 0,
        grandTotal: cartSummary.grandTotal,
        payments,
        deliveryAddress: selectedCustomer?.address || '',
        note: orderNote || 'Order via Sales Canvas Lapangan',
        suppressReceiptModal: true,
      });

      if (created) {
        if (selectedCustomer) {
          await recordSalesVisit({
            customer: selectedCustomer,
            visitStatus: 'ordered',
            orderCode: created.code,
            collectedAmount: created.paidAmount,
            note: orderNote || `Order ${cartSummary.totalQty} item (${payMethod})`,
          });
        }
        setCart([]);
        setShippingFee(0);
        setOrderNote('');
        setCheckoutOpen(false);
        setCompletedOrder(created);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinCustomer) return;
    await recordSalesVisit({
      customer: checkinCustomer,
      visitStatus: 'visited',
      note: checkinNote || 'Kunjungan rutin cek stok kopi mitra.',
    });
    setCheckinCustomer(null);
    setCheckinNote('');
  };

  const handleAddMitra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mitraForm.name.trim()) return;
    await saveCustomer({
      id: editingMitra?.id,
      name: mitraForm.name,
      group: mitraForm.group,
      phone: mitraForm.phone,
      address: mitraForm.address,
      district: mitraForm.district,
      storePhotoUrl: mitraForm.storePhotoUrl,
      mapsUrl: mitraForm.mapsUrl,
      latitude: mitraForm.latitude,
      longitude: mitraForm.longitude,
      points: editingMitra?.points ?? 0,
      walletBalance: editingMitra?.walletBalance ?? 0,
      totalSpent: editingMitra?.totalSpent ?? 0,
      debtBalance: editingMitra?.debtBalance ?? 0,
    });
    setEditingMitra(null);
    setMitraForm({
      name: '',
      group: 'warkop',
      phone: '',
      address: '',
      district: 'Prigen',
      storePhotoUrl: '',
      mapsUrl: '',
      latitude: null,
      longitude: null,
    });
    setAddMitraOpen(false);
  };

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectOrder || collectAmount <= 0) return;
    const payVal = Math.min(collectOrder.dueAmount, Math.round(collectAmount));
    await recordOrderPayment(
      collectOrder,
      collectMethod,
      payVal,
      collectNote || 'Penagihan piutang di lokasi oleh sales'
    );
    const cust = customers.find((c) => c.id === collectOrder.customerId);
    if (cust) {
      await recordSalesVisit({
        customer: cust,
        visitStatus: 'collected',
        orderCode: collectOrder.code,
        collectedAmount: payVal,
        note: collectNote || `Tagih piutang ${collectOrder.code} (${collectMethod})`,
      });
    }
    setCollectOrder(null);
    setCollectAmount(0);
    setCollectNote('');
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-6">
      {/* Desktop Top Segmented Switcher (hidden on mobile because bottom tab bar takes over) */}
      <div className="hidden lg:flex items-center justify-between gap-4 bg-white border border-stone-200 rounded-xl p-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
          {(
            [
              ['rute', `Rute Mitra (${customers.length})`, MapPin],
              ['order', `Input Order${cartSummary.totalQty > 0 ? ` (${cartSummary.totalQty})` : ''}`, ShoppingBag],
              ['tagih', `Tagih Piutang (${unpaidOrders.length})`, Wallet],
              ['rekap', 'Rekap Lapangan', ClipboardCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === id ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs text-stone-600">
          <span>
            Omzet Hari Ini: <strong className="font-mono text-stone-900 tabular-nums">{formatRp(todayStats.omzet)}</strong>
          </span>
          <span className="text-stone-300">·</span>
          <span>
            Kunjungan: <strong className="font-mono text-stone-900 tabular-nums">{todayStats.visitCount}</strong>
          </span>
        </div>
      </div>

      {/* TAB 1: RUTE MITRA */}
      {tab === 'rute' && (
        <div className="space-y-4">
          <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={routeSearch}
                  onChange={(e) => setRouteSearch(e.target.value)}
                  placeholder="Cari warkop, kafe, atau alamat..."
                  className="w-full min-h-[44px] pl-9 pr-3 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>
              <button
                type="button"
                onClick={openNewMitraModal}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Mitra Baru</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {districtOptions.map((dist) => (
                <button
                  key={dist}
                  type="button"
                  onClick={() => setDistrictFilter(dist)}
                  className={`min-h-[38px] px-3 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors ${
                    districtFilter === dist
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  {dist}
                </button>
              ))}
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-stone-800">Belum ada mitra di rute ini</p>
              <p className="text-xs text-stone-500">Pilih kecamatan lain atau daftarkan warkop/kafe baru di lapangan.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredCustomers.map((cust) => {
                const todayStatus = visitedTodayIds.get(cust.id);
                const mapsHref = getCustomerMapsHref(cust);
                const waHref = buildWaHref(
                  cust.phone,
                  `Halo ${cust.name}, saya sales dari ${storeName}. Hari ini rute pengiriman kami melintas area ${cust.district}. Apakah ada kebutuhan stok kopi bubuk?`
                );
                return (
                  <div
                    key={cust.id}
                    className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      {cust.storePhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxCustomer(cust)}
                          className="w-full h-32 rounded-lg overflow-hidden border border-stone-200 bg-stone-100 block group relative"
                          title="Klik untuk memperbesar foto tampak depan toko"
                        >
                          <img
                            src={cust.storePhotoUrl}
                            alt={`Tampak depan ${cust.name}`}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                          <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-stone-900/75 text-[10px] font-medium text-white">
                            Tampak Depan
                          </span>
                        </button>
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-stone-900 truncate">{cust.name}</h3>
                          <p className="text-xs text-stone-500">
                            {groupLabel(cust.group)} · Kec. {cust.district || 'Pasuruan'}
                          </p>
                        </div>
                        {todayStatus && (
                          <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                            {todayStatus === 'ordered'
                              ? 'Sudah Order'
                              : todayStatus === 'collected'
                              ? 'Tertagih'
                              : 'Dikunjungi'}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-stone-600 line-clamp-2">{cust.address || 'Alamat belum dicatat'}</p>

                      {/* Storefront Photo & Google Maps quick actions */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {mapsHref ? (
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded-md hover:bg-blue-100"
                          >
                            <Navigation className="w-3 h-3" />
                            Google Maps
                            <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-stone-500 bg-stone-100 rounded-md">
                            <MapPin className="w-3 h-3" />
                            Maps belum ditandai
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditMitraLocation(cust)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-200 rounded-md hover:bg-amber-100"
                        >
                          <Camera className="w-3 h-3" />
                          {cust.storePhotoUrl || mapsHref ? 'Edit Foto/Maps' : 'Tambah Foto & Maps'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className="text-stone-500 font-mono">{cust.phone || 'Tanpa nomor'}</span>
                        {cust.debtBalance > 0 ? (
                          <span className="font-mono font-semibold text-red-700 tabular-nums">
                            Piutang {formatRp(cust.debtBalance)}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Lancar</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => selectCustomerForOrder(cust)}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        Order
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckinCustomer(cust);
                          setCheckinNote('');
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium bg-stone-100 text-stone-800 rounded-lg hover:bg-stone-200"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Check-in
                      </button>
                      {cust.debtBalance > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTagihCustomerId(cust.id);
                            setTab('tagih');
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-semibold bg-red-50 text-red-800 border border-red-200 rounded-lg hover:bg-red-100"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Tagih
                        </button>
                      ) : (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WA
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INPUT ORDER CEPAT */}
      {tab === 'order' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Mitra Selector + Product Catalog */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">
                    Mitra / Pelanggan (Harga Otomatis Sesuai Level)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleCustomerDropdown(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm font-medium bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    <option value="">Pelanggan Umum (Tarif Warkop Default)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {groupLabel(c.group)} ({c.district})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:text-right pt-1 sm:pt-4">
                  <p className="text-[11px] text-stone-500">Skema Harga Aktif</p>
                  <p className="text-xs font-semibold text-amber-800">{groupLabel(activeGroup)}</p>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Cari kopi bubuk, Robusta, Bal 5kg, SKU..."
                  className="w-full min-h-[44px] pl-9 pr-3 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeProducts.map((prod) => {
                const unitPrice = getPriceByGroup(prod, activeGroup);
                const inCart = cart.find((c) => c.product.id === prod.id);
                const qty = inCart?.quantity || 0;
                const lowStock = prod.stock <= prod.minStock;
                return (
                  <div
                    key={prod.id}
                    className={`bg-white border rounded-xl p-3.5 flex gap-3 items-center transition-colors ${
                      qty > 0 ? 'border-amber-600 bg-amber-50/30' : 'border-stone-200'
                    }`}
                  >
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-lg object-cover bg-stone-100 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-xs font-bold text-stone-900 line-clamp-2 leading-snug">{prod.name}</p>
                      <p className="text-[11px] text-stone-500">
                        {prod.unitSymbol} ·{' '}
                        <span className={lowStock ? 'text-red-700 font-semibold' : ''}>Stok {prod.stock}</span>
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-sm font-bold text-amber-800 tabular-nums">
                          {formatRp(unitPrice)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {qty > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => updateCartQty(prod, -1)}
                                aria-label="Kurangi jumlah"
                                className="w-11 h-11 inline-flex items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-800 hover:bg-stone-100"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="w-6 text-center font-mono text-sm font-bold tabular-nums">{qty}</span>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={prod.stock <= 0}
                            onClick={() => updateCartQty(prod, 1)}
                            aria-label="Tambah ke order"
                            className="w-11 h-11 inline-flex items-center justify-center rounded-lg bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-40"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Desktop Live Order Summary Panel */}
          <div className="hidden lg:block lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 sticky top-20 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-display text-base font-bold text-stone-900">Keranjang Order Sales</h3>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-red-700 hover:underline font-medium"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="text-xs text-stone-500 py-8 text-center">
                Ketuk tombol + pada katalog kopi untuk menambahkan pesanan mitra.
              </p>
            ) : (
              <>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {cart.map((ci) => (
                    <div key={ci.product.id} className="flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-stone-900 truncate">{ci.product.name}</p>
                        <p className="text-stone-500 font-mono tabular-nums">
                          {ci.quantity} × {formatRp(ci.unitPrice)}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-stone-900 tabular-nums shrink-0">
                        {formatRp(ci.unitPrice * ci.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-stone-200 pt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal ({cartSummary.totalQty} item)</span>
                    <span className="font-mono tabular-nums">{formatRp(cartSummary.subtotal)}</span>
                  </div>
                  {cartSummary.taxAmount > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>PPN</span>
                      <span className="font-mono tabular-nums">{formatRp(cartSummary.taxAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold text-stone-900 pt-1">
                    <span>Total Tagihan</span>
                    <span className="font-mono tabular-nums text-amber-800">{formatRp(cartSummary.grandTotal)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openCheckoutSheet}
                  className="w-full min-h-[44px] py-2.5 text-sm font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
                >
                  Proses & Simpan Order
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Mobile Floating Order CTA Bar (when on Order tab with items) */}
      {tab === 'order' && cart.length > 0 && (
        <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 px-3 pb-2 pointer-events-none">
          <button
            type="button"
            onClick={openCheckoutSheet}
            className="pointer-events-auto w-full min-h-[52px] px-4 bg-amber-700 text-white rounded-xl shadow-lg flex items-center justify-between"
          >
            <div className="text-left">
              <p className="text-[11px] text-amber-100">{cartSummary.totalQty} kemasan dipilih</p>
              <p className="font-mono text-sm font-bold tabular-nums">{formatRp(cartSummary.grandTotal)}</p>
            </div>
            <span className="text-xs font-semibold bg-white/15 px-3 py-1.5 rounded-lg">Checkout →</span>
          </button>
        </div>
      )}

      {/* TAB 3: TAGIH PIUTANG */}
      {tab === 'tagih' && (
        <div className="space-y-4">
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs text-stone-500">Total Piutang Belum Lunas (Accounts Receivable)</p>
              <p className="font-mono text-2xl font-bold text-red-700 tabular-nums">
                {formatRp(totalOutstandingPiutang)}
              </p>
            </div>
            <div className="w-full sm:w-64">
              <select
                value={tagihCustomerId}
                onChange={(e) => setTagihCustomerId(e.target.value)}
                className="w-full min-h-[44px] px-3 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Semua Mitra Berpiutang</option>
                {customers
                  .filter((c) => c.debtBalance > 0)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatRp(c.debtBalance)})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {unpaidOrders.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-1">
              <p className="text-sm font-semibold text-stone-900">Tidak ada tagihan piutang tertunda</p>
              <p className="text-xs text-stone-500">Semua faktur mitra pada filter ini berstatus lunas.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unpaidOrders.map((ord) => {
                const cust = customers.find((c) => c.id === ord.customerId);
                const waReminder = buildWaHref(
                  cust?.phone || '',
                  `Halo ${ord.customerName}, izin mengingatkan tagihan faktur ${ord.code} dari ${storeName} dengan sisa pembayaran ${formatRp(ord.dueAmount)}. Terima kasih.`
                );
                return (
                  <div key={ord.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-stone-900">{ord.code}</p>
                        <p className="font-display text-sm font-bold text-stone-900">{ord.customerName}</p>
                        <p className="text-[11px] text-stone-500">{formatDateTimeID(ord.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-stone-500">Sisa Tagihan</p>
                        <p className="font-mono text-base font-bold text-red-700 tabular-nums">
                          {formatRp(ord.dueAmount)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-stone-600 border-t border-stone-100 pt-2">
                      <span>Total: {formatRp(ord.grandTotal)}</span>
                      <span>Terbayar: {formatRp(ord.paidAmount)}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCollectOrder(ord);
                          setCollectAmount(ord.dueAmount);
                          setCollectMethod('Tunai');
                          setCollectNote('');
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Terima Bayar
                      </button>
                      <a
                        href={waReminder}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Kirim Pengingat WA
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REKAP LAPANGAN */}
      {tab === 'rekap' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <p className="text-[11px] text-stone-500">Omzet Hari Ini</p>
              <p className="font-mono text-lg font-bold text-stone-900 tabular-nums mt-1">
                {formatRp(todayStats.omzet)}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <p className="text-[11px] text-stone-500">Nota Hari Ini</p>
              <p className="font-mono text-lg font-bold text-stone-900 tabular-nums mt-1">
                {todayStats.orderCount} transaksi
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <p className="text-[11px] text-stone-500">Piutang Tertagih</p>
              <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums mt-1">
                {formatRp(todayStats.collected)}
              </p>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <p className="text-[11px] text-stone-500">Kunjungan Hari Ini</p>
              <p className="font-mono text-lg font-bold text-amber-800 tabular-nums mt-1">
                {todayStats.visitCount} outlet
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Visit Log */}
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200">
                <h3 className="font-display text-sm font-bold text-stone-900">Log Kunjungan Lapangan</h3>
              </div>
              {salesVisits.length === 0 ? (
                <p className="p-8 text-center text-xs text-stone-500">Belum ada kunjungan tercatat.</p>
              ) : (
                <div className="divide-y divide-stone-100 max-h-[420px] overflow-y-auto">
                  {salesVisits.slice(0, 25).map((v) => (
                    <div key={v.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-900">{v.customerName}</span>
                        <span
                          className={`font-semibold ${
                            v.visitStatus === 'ordered'
                              ? 'text-emerald-700'
                              : v.visitStatus === 'collected'
                              ? 'text-amber-800'
                              : 'text-stone-600'
                          }`}
                        >
                          {v.visitStatus === 'ordered'
                            ? 'Order'
                            : v.visitStatus === 'collected'
                            ? 'Tagih Piutang'
                            : 'Check-in'}
                        </span>
                      </div>
                      <p className="text-stone-500">
                        Kec. {v.district} · {v.salesName} · {formatDateTimeID(v.createdAt)}
                      </p>
                      {(v.note || v.orderCode) && (
                        <p className="text-stone-700">
                          {v.orderCode && <span className="font-mono font-medium mr-1.5">{v.orderCode}</span>}
                          {v.note}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Orders with WA & Struk */}
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200">
                <h3 className="font-display text-sm font-bold text-stone-900">Nota Terbaru & Bagikan WA</h3>
              </div>
              {orders.length === 0 ? (
                <p className="p-8 text-center text-xs text-stone-500">Belum ada transaksi.</p>
              ) : (
                <div className="divide-y divide-stone-100 max-h-[420px] overflow-y-auto">
                  {orders.slice(0, 15).map((ord) => {
                    const cust = customers.find((c) => c.id === ord.customerId);
                    const waHref = buildWaHref(cust?.phone || '', buildInvoiceWaText(ord, storeName));
                    return (
                      <div key={ord.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-stone-900">{ord.code}</p>
                          <p className="text-stone-700 truncate">{ord.customerName}</p>
                          <p className="font-mono text-stone-500 tabular-nums">
                            {formatRp(ord.grandTotal)} ·{' '}
                            <span className={ord.dueAmount > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'}>
                              {ord.dueAmount > 0 ? `Sisa ${formatRp(ord.dueAmount)}` : 'Lunas'}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            className="min-h-[40px] px-2.5 inline-flex items-center gap-1 text-xs font-medium bg-stone-100 text-stone-800 rounded-lg hover:bg-stone-200"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Struk
                          </button>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-2.5 inline-flex items-center gap-1 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WA
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Navigasi Sales Lapangan"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white border-t border-stone-200 grid grid-cols-4"
      >
        {(
          [
            ['rute', 'Rute', MapPin, 0],
            ['order', 'Order', ShoppingBag, cartSummary.totalQty],
            ['tagih', 'Tagih', Wallet, unpaidOrders.length],
            ['rekap', 'Rekap', ClipboardCheck, 0],
          ] as const
        ).map(([id, label, Icon, count]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-amber-700 font-semibold' : 'text-stone-500'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {count > 0 && (
                  <span className="absolute -top-1 -right-2.5 text-[10px] font-mono font-bold text-amber-700">
                    {count}
                  </span>
                )}
              </div>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Checkout Bottom Sheet / Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4">
          <form
            onSubmit={handleSubmitFieldOrder}
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-stone-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">Konfirmasi Order Lapangan</h3>
                <p className="text-xs text-stone-500">{selectedCustomer?.name || 'Pelanggan Umum'}</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-2 text-stone-500 hover:text-stone-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-600">Subtotal ({cartSummary.totalQty} kemasan)</span>
                <span className="font-mono tabular-nums">{formatRp(cartSummary.subtotal)}</span>
              </div>
              {cartSummary.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-600">PPN</span>
                  <span className="font-mono tabular-nums">{formatRp(cartSummary.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="text-stone-600">Ongkir / Jasa Kirim</span>
                <input
                  type="number"
                  min={0}
                  value={shippingFee}
                  onChange={(e) => {
                    const fee = Math.max(0, Number(e.target.value) || 0);
                    setShippingFee(fee);
                    if (payMethod !== 'Tempo / Piutang') {
                      setPaidInput(String(cartSummary.subtotal + cartSummary.taxAmount + fee));
                    }
                  }}
                  className="w-28 px-2 py-1 text-right font-mono bg-white border border-stone-200 rounded-md tabular-nums"
                />
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 pt-2 border-t border-stone-200">
                <span>Total Tagihan</span>
                <span className="font-mono text-amber-800 tabular-nums">{formatRp(cartSummary.grandTotal)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-stone-700">Metode Pembayaran</label>
              <div className="grid grid-cols-2 gap-2">
                {PAY_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPayMethod(m);
                      setPaidInput(m === 'Tempo / Piutang' ? '0' : String(cartSummary.grandTotal));
                    }}
                    className={`min-h-[44px] px-3 text-xs font-medium rounded-lg border transition-colors ${
                      payMethod === m
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {payMethod !== 'Tempo / Piutang' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-stone-700">Nominal Diterima (Bisa DP / Lunas)</label>
                <input
                  type="number"
                  min={0}
                  value={paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 font-mono text-sm border border-stone-200 rounded-lg tabular-nums"
                />
                {Number(paidInput) < cartSummary.grandTotal && (
                  <p className="text-[11px] text-amber-800">
                    Sisa {formatRp(Math.max(0, cartSummary.grandTotal - (Number(paidInput) || 0)))} otomatis dicatat sebagai Piutang.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-stone-700">Catatan Pengiriman / Tempo</label>
              <input
                type="text"
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder="Contoh: Titip di meja kasir warkop / Tempo 7 hari"
                className="w-full min-h-[44px] px-3 text-xs border border-stone-200 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] text-sm font-semibold bg-amber-700 text-white rounded-xl hover:bg-amber-800 disabled:opacity-50"
            >
              {submitting ? 'Menyimpan Transaksi...' : `Simpan Order · ${formatRp(cartSummary.grandTotal)}`}
            </button>
          </form>
        </div>
      )}

      {/* Post-Order Success Sheet with WhatsApp & Struk */}
      {completedOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">Order Lapangan Tercatat</h3>
                <p className="font-mono text-xs text-stone-600">
                  {completedOrder.code} · {completedOrder.customerName}
                </p>
              </div>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-600">Total Tagihan</span>
                <span className="font-mono font-bold text-stone-900 tabular-nums">
                  {formatRp(completedOrder.grandTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Dibayar</span>
                <span className="font-mono text-emerald-700 tabular-nums">
                  {formatRp(completedOrder.paidAmount)}
                </span>
              </div>
              {completedOrder.dueAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-600">Sisa Piutang</span>
                  <span className="font-mono font-semibold text-red-700 tabular-nums">
                    {formatRp(completedOrder.dueAmount)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <a
                href={buildWaHref(
                  customers.find((c) => c.id === completedOrder.customerId)?.phone || '',
                  buildInvoiceWaText(completedOrder, storeName)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 text-xs font-semibold bg-emerald-700 text-white rounded-xl hover:bg-emerald-800"
              >
                <MessageCircle className="w-4 h-4" />
                Kirim Nota via WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  const ord = completedOrder;
                  setCompletedOrder(null);
                  setReceiptOrder(ord);
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-semibold bg-stone-100 text-stone-800 rounded-xl hover:bg-stone-200"
              >
                <Printer className="w-4 h-4" />
                Cetak Struk / Faktur
              </button>
              <button
                type="button"
                onClick={() => setCompletedOrder(null)}
                className="w-full min-h-[42px] text-xs font-medium text-stone-500 hover:text-stone-900"
              >
                Lanjut Rute Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Check-in Kunjungan Sheet */}
      {checkinCustomer && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4">
          <form
            onSubmit={handleCheckinSubmit}
            className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">Check-in Kunjungan</h3>
                <p className="text-xs text-stone-500">
                  {checkinCustomer.name} · Kec. {checkinCustomer.district}
                </p>
              </div>
              <button type="button" onClick={() => setCheckinCustomer(null)} className="p-1.5 text-stone-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={checkinNote}
              onChange={(e) => setCheckinNote(e.target.value)}
              placeholder="Catatan hasil kunjungan (misal: stok masih cukup 2 bal, order lagi minggu depan)..."
              className="w-full p-3 text-xs border border-stone-200 rounded-lg"
            />
            <button
              type="submit"
              className="w-full min-h-[46px] text-xs font-semibold bg-amber-700 text-white rounded-xl hover:bg-amber-800"
            >
              Simpan Check-in Kunjungan
            </button>
          </form>
        </div>
      )}

      {/* Quick Add / Edit Mitra Modal */}
      {addMitraOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4">
          <form
            onSubmit={handleAddMitra}
            className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-stone-200 p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">
                {editingMitra ? 'Update Data, Foto & Lokasi Toko' : 'Tambah Mitra Baru di Lapangan'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddMitraOpen(false);
                  setEditingMitra(null);
                }}
                className="p-1.5 text-stone-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={mitraForm.name}
              onChange={(e) => setMitraForm({ ...mitraForm, name: e.target.value })}
              placeholder="Nama Warkop / Kafe / Toko"
              className="w-full min-h-[44px] px-3 border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={mitraForm.group}
                onChange={(e) => setMitraForm({ ...mitraForm, group: e.target.value as CustomerGroup })}
                className="w-full min-h-[44px] px-2.5 border border-stone-200 rounded-lg bg-white"
              >
                <option value="warkop">Mitra Warkop</option>
                <option value="kafe">Kafe / Kedai</option>
                <option value="reseller">Agen / Reseller</option>
                <option value="umum">Umum</option>
              </select>
              <input
                type="text"
                list="district-suggestions"
                value={mitraForm.district}
                onChange={(e) => setMitraForm({ ...mitraForm, district: e.target.value })}
                placeholder="Kecamatan / Area"
                className="w-full min-h-[44px] px-2.5 border border-stone-200 rounded-lg bg-white"
              />
              <datalist id="district-suggestions">
                {districtOptions
                  .filter((d) => d !== 'Semua')
                  .map((d) => (
                    <option key={d} value={d} />
                  ))}
              </datalist>
            </div>
            <input
              type="tel"
              value={mitraForm.phone}
              onChange={(e) => setMitraForm({ ...mitraForm, phone: e.target.value })}
              placeholder="No. WhatsApp (cth: 0812-xxxx-xxxx)"
              className="w-full min-h-[44px] px-3 border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={mitraForm.address}
              onChange={(e) => setMitraForm({ ...mitraForm, address: e.target.value })}
              placeholder="Alamat lengkap / patokan jalan"
              className="w-full min-h-[44px] px-3 border border-stone-200 rounded-lg"
            />

            <CustomerLocationFields
              value={{
                storePhotoUrl: mitraForm.storePhotoUrl,
                mapsUrl: mitraForm.mapsUrl,
                latitude: mitraForm.latitude,
                longitude: mitraForm.longitude,
              }}
              onChange={(loc) => setMitraForm({ ...mitraForm, ...loc })}
            />

            <button
              type="submit"
              className="w-full min-h-[46px] text-xs font-semibold bg-amber-700 text-white rounded-xl hover:bg-amber-800"
            >
              {editingMitra ? 'Simpan Perubahan Mitra' : 'Simpan Mitra Baru'}
            </button>
          </form>
        </div>
      )}

      <StorePhotoLightbox customer={lightboxCustomer} onClose={() => setLightboxCustomer(null)} />

      {/* Collect Piutang Modal */}
      {collectOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4">
          <form
            onSubmit={handleCollectSubmit}
            className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">Terima Pembayaran Piutang</h3>
                <p className="text-stone-500">
                  {collectOrder.code} · {collectOrder.customerName}
                </p>
              </div>
              <button type="button" onClick={() => setCollectOrder(null)} className="p-1.5 text-stone-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 flex justify-between items-center">
              <span className="text-stone-600">Sisa Piutang</span>
              <span className="font-mono text-sm font-bold text-red-700 tabular-nums">
                {formatRp(collectOrder.dueAmount)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCollectAmount(collectOrder.dueAmount)}
                className="min-h-[40px] border border-stone-200 rounded-lg font-medium hover:bg-stone-50"
              >
                Bayar Lunas
              </button>
              <button
                type="button"
                onClick={() => setCollectAmount(Math.round(collectOrder.dueAmount / 2))}
                className="min-h-[40px] border border-stone-200 rounded-lg font-medium hover:bg-stone-50"
              >
                Cicil 50%
              </button>
            </div>

            <div>
              <label className="block text-stone-600 mb-1">Nominal Diterima (Rp)</label>
              <input
                type="number"
                required
                min={1000}
                max={collectOrder.dueAmount}
                value={collectAmount}
                onChange={(e) => setCollectAmount(Number(e.target.value) || 0)}
                className="w-full min-h-[44px] px-3 font-mono text-sm border border-stone-200 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-stone-600 mb-1">Metode Pembayaran</label>
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                className="w-full min-h-[44px] px-3 border border-stone-200 rounded-lg bg-white"
              >
                <option value="Tunai">Tunai</option>
                <option value="QRIS">QRIS</option>
                <option value="Transfer BCA">Transfer BCA</option>
                <option value="Transfer BRI">Transfer BRI</option>
              </select>
            </div>

            <input
              type="text"
              value={collectNote}
              onChange={(e) => setCollectNote(e.target.value)}
              placeholder="Catatan penagihan (opsional)"
              className="w-full min-h-[44px] px-3 border border-stone-200 rounded-lg"
            />

            <button
              type="submit"
              className="w-full min-h-[46px] text-xs font-semibold bg-amber-700 text-white rounded-xl hover:bg-amber-800"
            >
              Catat Pelunasan · {formatRp(collectAmount)}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
