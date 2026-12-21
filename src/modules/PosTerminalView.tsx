import { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Clock,
  Coffee,
  Minus,
  Plus,
  Search,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatRp, getPriceForGroup, groupLabel } from '../utils/format';
import type { CartItem, Coupon, CustomerGroup, OrderType, PaymentMethod, Product } from '../types/pos';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Tunai',
  'QRIS',
  'Transfer BCA',
  'Transfer BRI',
  'Deposit Wallet',
  'Tempo / Piutang',
];

export function PosTerminalView() {
  const {
    products,
    categories,
    customers,
    coupons,
    orders,
    openRegisterDoc,
    settings,
    checkoutOrder,
    heldOrderToResume,
    setHeldOrderToResume,
    setActiveNav,
    notify,
  } = usePos();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [quickOnly, setQuickOnly] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [resumeOrderId, setResumeOrderId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [manualGroup, setManualGroup] = useState<CustomerGroup>('umum');
  const [orderType, setOrderType] = useState<OrderType>('pickup');
  const [orderDiscount, setOrderDiscount] = useState<number>(0);
  const [shippingFee, setShippingFee] = useState<number>(0);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [note, setNote] = useState('');

  const [showHoldDrawer, setShowHoldDrawer] = useState(false);
  const [showPayModal, setShowPayModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Payment lines (supports Split Payment & Partial/Tempo)
  const [paymentLines, setPaymentLines] = useState<{ method: PaymentMethod; amount: number; note: string }[]>([
    { method: 'Tunai', amount: 0, note: '' },
  ]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const activeGroup: CustomerGroup = selectedCustomer ? selectedCustomer.group : manualGroup;

  // Resume held order when triggered from OrdersView
  useEffect(() => {
    if (!heldOrderToResume) return;
    const mapped: CartItem[] = [];
    heldOrderToResume.items.forEach((it) => {
      const prod = products.find((p) => p.id === it.productId);
      if (prod) {
        mapped.push({
          product: prod,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discount: it.discount,
        });
      }
    });
    setCart(mapped);
    setResumeOrderId(heldOrderToResume.id);
    setSelectedCustomerId(heldOrderToResume.customerId || '');
    setManualGroup(heldOrderToResume.customerGroup || 'umum');
    setOrderType(heldOrderToResume.orderType);
    setOrderDiscount(heldOrderToResume.orderDiscount || 0);
    setShippingFee(heldOrderToResume.shippingFee || 0);
    setDeliveryAddress(heldOrderToResume.deliveryAddress || '');
    setNote(heldOrderToResume.note || '');
    setHeldOrderToResume(null);
    notify(`Melanjutkan pesanan Hold ${heldOrderToResume.code}`, 'info');
  }, [heldOrderToResume, products, setHeldOrderToResume, notify]);

  // Update cart prices whenever customer tier changes
  const handleCustomerChange = (cid: string) => {
    setSelectedCustomerId(cid);
    const cust = customers.find((c) => c.id === cid) || null;
    const nextGroup: CustomerGroup = cust ? cust.group : manualGroup;
    if (cust?.address) setDeliveryAddress(cust.address);
    setCart((prev) =>
      prev.map((item) => ({
        ...item,
        unitPrice: getPriceForGroup(item.product, nextGroup),
      }))
    );
  };

  const handleGroupChange = (grp: CustomerGroup) => {
    setManualGroup(grp);
    if (!selectedCustomerId) {
      setCart((prev) =>
        prev.map((item) => ({
          ...item,
          unitPrice: getPriceForGroup(item.product, grp),
        }))
      );
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      if (quickOnly && !p.isQuickProduct) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.origin.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory, quickOnly]);

  const addToCart = (product: Product) => {
    if (product.stock <= 0) {
      notify(`Stok ${product.name} sedang habis!`, 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const nextQty = Math.min(product.stock, prev[idx].quantity + 1);
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: nextQty };
        return copy;
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          unitPrice: getPriceForGroup(product, activeGroup),
          discount: 0,
        },
      ];
    });
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find(
      (p) => p.active && (p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q)
    );
    if (exact) {
      addToCart(exact);
      setSearch('');
    } else if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0]);
      setSearch('');
    }
  };

  const updateCartItem = (productId: string, patch: Partial<CartItem>) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.product.id !== productId) return it;
          const nextQty = patch.quantity !== undefined ? Math.min(it.product.stock, Math.max(0, patch.quantity)) : it.quantity;
          return { ...it, ...patch, quantity: nextQty };
        })
        .filter((it) => it.quantity > 0)
    );
  };

  const totals = useMemo(() => {
    const rawSubtotal = cart.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const itemDiscountTotal = cart.reduce((s, it) => s + Math.min(it.unitPrice * it.quantity, Math.max(0, it.discount)), 0);
    const afterItemDisc = Math.max(0, rawSubtotal - itemDiscountTotal);

    let couponDiscount = 0;
    if (appliedCoupon && afterItemDisc >= appliedCoupon.minPurchase) {
      couponDiscount =
        appliedCoupon.discountType === 'percent'
          ? Math.round((afterItemDisc * appliedCoupon.value) / 100)
          : appliedCoupon.value;
      if (appliedCoupon.maxDiscount > 0) {
        couponDiscount = Math.min(couponDiscount, appliedCoupon.maxDiscount);
      }
    }

    const safeOrderDisc = Math.min(afterItemDisc - couponDiscount, Math.max(0, orderDiscount));
    const taxableBase = Math.max(0, afterItemDisc - couponDiscount - safeOrderDisc);

    // Per-item tax calculation (proportional after order discount)
    const discountFactor = afterItemDisc > 0 ? taxableBase / afterItemDisc : 1;
    const isInclusive = settings?.taxMode === 'inclusive';
    const taxAmount = cart.reduce((s, it) => {
      const lineNet = Math.max(0, it.unitPrice * it.quantity - it.discount) * discountFactor;
      if (it.product.taxRate <= 0) return s;
      const tax = isInclusive
        ? lineNet - lineNet / (1 + it.product.taxRate / 100)
        : (lineNet * it.product.taxRate) / 100;
      return s + Math.round(tax);
    }, 0);

    const grandTotal = isInclusive
      ? Math.round(taxableBase + Math.max(0, shippingFee))
      : Math.round(taxableBase + taxAmount + Math.max(0, shippingFee));

    return {
      subtotal: Math.round(afterItemDisc),
      itemDiscountTotal: Math.round(itemDiscountTotal),
      couponDiscount: Math.round(couponDiscount),
      orderDiscount: Math.round(safeOrderDisc),
      taxAmount: Math.round(taxAmount),
      grandTotal,
    };
  }, [cart, appliedCoupon, orderDiscount, shippingFee, settings?.taxMode]);

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!found) {
      notify('Kode kupon tidak ditemukan atau sudah tidak aktif.', 'error');
      return;
    }
    if (found.usageCount >= found.maxUsage) {
      notify('Kuota penggunaan kupon ini sudah habis.', 'error');
      return;
    }
    if (totals.subtotal < found.minPurchase) {
      notify(`Minimal belanja untuk kupon ${found.code} adalah ${formatRp(found.minPurchase)}.`, 'error');
      return;
    }
    setAppliedCoupon(found);
    setCouponInput('');
    notify(`Kupon ${found.code} diterapkan.`);
  };

  const clearCart = () => {
    setCart([]);
    setResumeOrderId(null);
    setOrderDiscount(0);
    setShippingFee(0);
    setAppliedCoupon(null);
    setNote('');
  };

  const openPaymentDialog = () => {
    if (cart.length === 0) {
      notify('Keranjang masih kosong.', 'error');
      return;
    }
    setPaymentLines([{ method: 'Tunai', amount: totals.grandTotal, note: '' }]);
    setShowPayModal(true);
  };

  const handleHoldOrder = async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await checkoutOrder({
        resumeOrderId,
        orderType,
        holdOnly: true,
        customer: selectedCustomer,
        customerGroup: activeGroup,
        items: cart,
        orderDiscount: totals.orderDiscount,
        coupon: appliedCoupon,
        couponDiscount: totals.couponDiscount,
        shippingFee,
        taxAmount: totals.taxAmount,
        subtotal: totals.subtotal,
        itemDiscountTotal: totals.itemDiscountTotal,
        grandTotal: totals.grandTotal,
        payments: [],
        deliveryAddress,
        note,
      });
      clearCart();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    const walletUse = paymentLines
      .filter((p) => p.method === 'Deposit Wallet')
      .reduce((s, p) => s + p.amount, 0);
    if (walletUse > 0 && (!selectedCustomer || selectedCustomer.walletBalance < walletUse)) {
      notify('Saldo Deposit Wallet pelanggan tidak mencukupi.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await checkoutOrder({
        resumeOrderId,
        orderType,
        holdOnly: false,
        customer: selectedCustomer,
        customerGroup: activeGroup,
        items: cart,
        orderDiscount: totals.orderDiscount,
        coupon: appliedCoupon,
        couponDiscount: totals.couponDiscount,
        shippingFee,
        taxAmount: totals.taxAmount,
        subtotal: totals.subtotal,
        itemDiscountTotal: totals.itemDiscountTotal,
        grandTotal: totals.grandTotal,
        payments: paymentLines,
        deliveryAddress,
        note,
      });
      setShowPayModal(false);
      clearCart();
    } finally {
      setSubmitting(false);
    }
  };

  const heldOrders = useMemo(() => orders.filter((o) => o.status === 'hold'), [orders]);
  const totalEnteredPay = paymentLines
    .filter((p) => p.method !== 'Tempo / Piutang')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const payChange = Math.max(0, totalEnteredPay - totals.grandTotal);
  const payShortfall = Math.max(0, totals.grandTotal - totalEnteredPay);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Catalog & Controls */}
      <div className="xl:col-span-7 space-y-4">
        {!openRegisterDoc && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
            <p className="text-xs text-amber-900">
              Belum ada Shift Kasir yang dibuka. Transaksi tetap dapat dicatat, atau buka shift kasir agar arus uang laci terekam otomatis.
            </p>
            <button
              type="button"
              onClick={() => setActiveNav('register')}
              className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap shrink-0"
            >
              Buka Shift Kasir
            </button>
          </div>
        )}

        {/* Search & Barcode Bar */}
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="Cari kopi, SKU, asal, atau scan barcode lalu tekan Enter..."
                className="w-full pl-9 pr-9 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-amber-700 focus:bg-white transition-colors"
              />
              <Barcode className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
            <button
              type="button"
              onClick={() => setQuickOnly((v) => !v)}
              className={`px-3.5 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                quickOnly
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              Produk Cepat
            </button>
            <button
              type="button"
              onClick={() => setShowHoldDrawer(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-white text-stone-700 border border-stone-200 rounded-lg hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5" />
              Hold ({heldOrders.length})
            </button>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:text-stone-900'
              }`}
            >
              Semua ({products.filter((p) => p.active).length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat.id
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-medium text-stone-700">Tidak ada produk kopi yang cocok.</p>
            <p className="text-xs text-stone-500">Coba ubah filter kategori atau tambahkan produk di menu Inventori.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5">
            {filteredProducts.map((p) => {
              const tierPrice = getPriceForGroup(p, activeGroup);
              const outOfStock = p.stock <= 0;
              const lowStock = p.stock > 0 && p.stock <= p.minStock;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(p)}
                  className={`text-left bg-white border border-stone-200 rounded-xl overflow-hidden transition-all flex flex-col ${
                    outOfStock
                      ? 'opacity-50 cursor-not-allowed'
                      : 'hover:border-amber-700/60 active:scale-[0.99]'
                  }`}
                >
                  <div className="aspect-[4/3] w-full bg-stone-100 overflow-hidden relative">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-500 p-3">
                        <Coffee className="w-7 h-7 mb-1" />
                        <span className="font-mono text-[11px]">{p.sku}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-stone-500 truncate">
                        {p.sku} · {p.unitSymbol}
                      </p>
                      <p className="text-sm font-semibold text-stone-900 leading-snug line-clamp-2 mt-0.5">
                        {p.name}
                      </p>
                    </div>
                    <div className="flex items-end justify-between gap-2 pt-1 border-t border-stone-100">
                      <p className="font-mono text-sm font-bold text-amber-800 tabular-nums">
                        {formatRp(tierPrice)}
                      </p>
                      <p
                        className={`font-mono text-[11px] tabular-nums ${
                          outOfStock ? 'text-red-700 font-semibold' : lowStock ? 'text-amber-700 font-medium' : 'text-stone-500'
                        }`}
                      >
                        Stok {p.stock}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Cart & Checkout Panel */}
      <div className="xl:col-span-5 bg-white border border-stone-200 rounded-xl flex flex-col overflow-hidden sticky top-4">
        {/* Customer & Order Type Header */}
        <div className="p-4 border-b border-stone-200 space-y-3 bg-stone-50/70">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
              <UserCheck className="w-4 h-4 text-amber-700" />
              <span>{resumeOrderId ? 'Melanjutkan Order Hold' : 'Keranjang Kasir'}</span>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-stone-200/70 rounded-lg">
              {(
                [
                  ['pickup', 'Ambil'],
                  ['delivery', 'Antar'],
                  ['wholesale', 'Grosir'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOrderType(val)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    orderType === val ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedCustomerId}
              onChange={(e) => handleCustomerChange(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-amber-700"
            >
              <option value="">Pelanggan Umum (Walk-in)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.district})
                </option>
              ))}
            </select>

            <select
              value={activeGroup}
              disabled={Boolean(selectedCustomerId)}
              onChange={(e) => handleGroupChange(e.target.value as CustomerGroup)}
              className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-amber-700 disabled:bg-stone-100 disabled:text-stone-600"
            >
              <option value="umum">Tarif: Umum / Eceran</option>
              <option value="warkop">Tarif: Warkop / Grosir</option>
              <option value="kafe">Tarif: Kafe & Kedai</option>
              <option value="reseller">Tarif: Reseller / Agen</option>
            </select>
          </div>

          {selectedCustomer && (
            <p className="text-[11px] text-stone-600 font-mono tabular-nums">
              {groupLabel(selectedCustomer.group)} · Poin: {selectedCustomer.points} · Deposit: {formatRp(selectedCustomer.walletBalance)}
              {selectedCustomer.debtBalance > 0 ? ` · Piutang: ${formatRp(selectedCustomer.debtBalance)}` : ''}
            </p>
          )}
        </div>

        {/* Cart Line Items */}
        <div className="divide-y divide-stone-100 max-h-[340px] overflow-y-auto">
          {cart.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500">
              Klik produk kopi di sebelah kiri atau scan barcode untuk menambahkan ke keranjang.
            </div>
          ) : (
            cart.map((item) => {
              const lineTotal = Math.max(0, item.unitPrice * item.quantity - item.discount);
              return (
                <div key={item.product.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-stone-900 leading-snug">{item.product.name}</p>
                      <p className="text-[11px] text-stone-500 font-mono tabular-nums">
                        {formatRp(item.unitPrice)} / {item.product.unitSymbol}
                        {item.product.taxRate > 0 ? ` · PPN ${item.product.taxRate}%` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateCartItem(item.product.id, { quantity: 0 })}
                      className="p-1 text-stone-400 hover:text-red-700"
                      aria-label="Hapus item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartItem(item.product.id, { quantity: item.quantity - 1 })}
                        className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 text-stone-700 hover:bg-stone-100"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={item.product.stock}
                        value={item.quantity}
                        onChange={(e) => updateCartItem(item.product.id, { quantity: Number(e.target.value) || 1 })}
                        className="w-12 text-center font-mono text-xs font-semibold py-1 border border-stone-200 rounded-md tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => updateCartItem(item.product.id, { quantity: item.quantity + 1 })}
                        className="w-7 h-7 flex items-center justify-center rounded-md border border-stone-200 text-stone-700 hover:bg-stone-100"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center gap-1 ml-2">
                        <span className="text-[11px] text-stone-500">Diskon</span>
                        <input
                          type="number"
                          min={0}
                          value={item.discount || ''}
                          placeholder="0"
                          onChange={(e) => updateCartItem(item.product.id, { discount: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-20 px-2 py-1 font-mono text-xs border border-stone-200 rounded-md tabular-nums"
                        />
                      </div>
                    </div>

                    <p className="font-mono text-sm font-semibold text-stone-900 tabular-nums">
                      {formatRp(lineTotal)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Adjustments: Coupon, Order Discount, Shipping */}
        <div className="p-4 border-t border-stone-200 space-y-3 bg-stone-50/40">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Kode kupon (mis. WARKOP5)"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg font-mono uppercase"
              />
            </div>
            <button
              type="button"
              onClick={applyCoupon}
              className="px-3 py-1.5 text-xs font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 whitespace-nowrap"
            >
              Pakai Kupon
            </button>
          </div>

          {appliedCoupon && (
            <div className="flex items-center justify-between text-xs text-emerald-700">
              <span>
                Kupon aktif: <strong className="font-mono">{appliedCoupon.code}</strong> (−{formatRp(totals.couponDiscount)})
              </span>
              <button type="button" onClick={() => setAppliedCoupon(null)} className="text-stone-500 hover:text-red-700">
                Lepas
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-stone-500 mb-1">Diskon Nota (Rp)</label>
              <input
                type="number"
                min={0}
                value={orderDiscount || ''}
                placeholder="0"
                onChange={(e) => setOrderDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-500 mb-1">Ongkir / Kurir (Rp)</label>
              <input
                type="number"
                min={0}
                value={shippingFee || ''}
                placeholder="0"
                onChange={(e) => setShippingFee(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          {(orderType === 'delivery' || orderType === 'wholesale') && (
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Alamat pengiriman (Prigen / Pandaan / Gempol / Bangil...)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
            />
          )}

          {/* Totals Summary */}
          <div className="space-y-1.5 pt-2 border-t border-stone-200 text-xs tabular-nums">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal ({cart.reduce((s, i) => s + i.quantity, 0)} unit)</span>
              <span className="font-mono">{formatRp(totals.subtotal)}</span>
            </div>
            {totals.orderDiscount > 0 && (
              <div className="flex justify-between text-stone-600">
                <span>Diskon Nota</span>
                <span className="font-mono">-{formatRp(totals.orderDiscount)}</span>
              </div>
            )}
            {totals.couponDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Potongan Kupon</span>
                <span className="font-mono">-{formatRp(totals.couponDiscount)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between text-stone-600">
                <span>PPN / Pajak ({settings?.taxMode === 'inclusive' ? 'Inklusif' : 'Eksklusif'})</span>
                <span className="font-mono">{formatRp(totals.taxAmount)}</span>
              </div>
            )}
            {shippingFee > 0 && (
              <div className="flex justify-between text-stone-600">
                <span>Ongkos Kirim</span>
                <span className="font-mono">{formatRp(shippingFee)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-stone-200">
              <span className="text-sm font-bold text-stone-900">Total Tagihan</span>
              <span className="font-mono text-xl font-bold text-amber-800">{formatRp(totals.grandTotal)}</span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={clearCart}
              disabled={cart.length === 0}
              className="px-3 py-2.5 text-xs font-medium bg-white border border-stone-200 text-stone-700 rounded-lg hover:bg-stone-100 disabled:opacity-40 whitespace-nowrap"
            >
              Kosongkan
            </button>
            <button
              type="button"
              onClick={handleHoldOrder}
              disabled={cart.length === 0 || submitting}
              className="px-3 py-2.5 text-xs font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap"
            >
              Tahan (Hold)
            </button>
            <button
              type="button"
              onClick={openPaymentDialog}
              disabled={cart.length === 0}
              className="px-3 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-40 whitespace-nowrap"
            >
              Bayar
            </button>
          </div>
        </div>
      </div>

      {/* Hold Orders Drawer */}
      {showHoldDrawer && (
        <div className="fixed inset-0 z-50 bg-stone-950/45 flex justify-end">
          <div className="w-full max-w-md bg-white h-full border-l border-stone-200 flex flex-col">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">Daftar Pesanan Ditahan (Hold)</h3>
              <button type="button" onClick={() => setShowHoldDrawer(false)} className="p-1.5 text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-stone-100 p-4 space-y-2">
              {heldOrders.length === 0 ? (
                <p className="text-xs text-stone-500 text-center py-10">Tidak ada pesanan yang sedang ditahan.</p>
              ) : (
                heldOrders.map((ho) => (
                  <div key={ho.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-stone-900">{ho.code}</p>
                        <p className="text-sm font-medium text-stone-800">{ho.customerName}</p>
                        <p className="text-xs text-stone-500">{ho.items.length} item</p>
                      </div>
                      <p className="font-mono text-sm font-bold text-amber-800 tabular-nums">{formatRp(ho.grandTotal)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHeldOrderToResume(ho);
                        setShowHoldDrawer(false);
                      }}
                      className="w-full py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800"
                    >
                      Lanjutkan ke Keranjang
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Payment & Split Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-stone-200 rounded-xl max-w-lg w-full overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">Proses Pembayaran POS</h3>
                <p className="text-xs text-stone-500">Mendukung Tunai, QRIS, Transfer Bank, Split Payment, dan Tempo</p>
              </div>
              <button type="button" onClick={() => setShowPayModal(false)} className="p-1.5 text-stone-500 hover:text-stone-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg flex items-center justify-between">
                <span className="text-xs font-medium text-stone-600">Total Tagihan</span>
                <span className="font-mono text-2xl font-bold text-stone-900 tabular-nums">
                  {formatRp(totals.grandTotal)}
                </span>
              </div>

              {/* Quick Rupiah Denomination Buttons for first payment line */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Uang Pas', val: totals.grandTotal },
                  { label: 'Rp 50.000', val: 50000 },
                  { label: 'Rp 100.000', val: 100000 },
                  { label: 'Rp 200.000', val: 200000 },
                  { label: 'Rp 500.000', val: 500000 },
                  { label: 'Rp 1.000.000', val: 1000000 },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() =>
                      setPaymentLines((prev) =>
                        prev.map((l, idx) => (idx === 0 ? { ...l, amount: btn.val } : l))
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-mono bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-md transition-colors"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              {/* Payment Lines */}
              <div className="space-y-2.5">
                {paymentLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.method}
                      onChange={(e) =>
                        setPaymentLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, method: e.target.value as PaymentMethod } : l))
                        )
                      }
                      className="col-span-5 px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={line.amount || ''}
                      onChange={(e) =>
                        setPaymentLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, amount: Math.max(0, Number(e.target.value) || 0) } : l))
                        )
                      }
                      placeholder="Nominal Rp"
                      className="col-span-6 px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg tabular-nums"
                    />
                    {paymentLines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setPaymentLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1.5 text-stone-400 hover:text-red-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <div className="col-span-1" />
                    )}
                  </div>
                ))}

                {paymentLines.length < 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentLines((prev) => [...prev, { method: 'QRIS', amount: payShortfall, note: '' }])
                    }
                    className="text-xs font-medium text-amber-700 hover:text-amber-800"
                  >
                    + Tambah Metode Pembayaran (Split Payment)
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs text-stone-600 mb-1">Catatan Transaksi / Tempo</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Mis. Kirim besok pagi / Tempo 14 hari..."
                  className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                />
              </div>

              {/* Payment Outcome Summary */}
              <div className="pt-3 border-t border-stone-200 space-y-1.5 text-xs font-mono tabular-nums">
                <div className="flex justify-between text-stone-600">
                  <span>Dibayar Saat Ini</span>
                  <span>{formatRp(totalEnteredPay)}</span>
                </div>
                {payChange > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold text-sm">
                    <span>Kembalian</span>
                    <span>{formatRp(payChange)}</span>
                  </div>
                )}
                {payShortfall > 0 && (
                  <div className="flex justify-between text-amber-700 font-semibold text-sm">
                    <span>Sisa Masuk Piutang (Accounts Receivable)</span>
                    <span>{formatRp(payShortfall)}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="px-4 py-2.5 text-xs font-medium bg-white border border-stone-200 text-stone-700 rounded-lg hover:bg-stone-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCompleteCheckout}
                  className="px-5 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-50"
                >
                  {submitting ? 'Memproses...' : 'Selesaikan & Cetak Struk'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
