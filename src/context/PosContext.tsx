import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../lib/api';
import { genId } from '../utils/format';
import {
  ROLE_DEFAULT_PERMISSIONS,
  type Account,
  type AuditLog,
  type AuthUser,
  type CartItem,
  type CashRegister,
  type Category,
  type Coupon,
  type Customer,
  type CustomerGroup,
  type JournalEntry,
  type MovementType,
  type NavSection,
  type Order,
  type OrderType,
  type PaymentMethod,
  type Procurement,
  type ProcurementItem,
  type Product,
  type SalesVisit,
  type StaffMember,
  type StaffRole,
  type StockMovement,
  type StoreSettings,
  type Supplier,
  type TaxRule,
  type Unit,
} from '../types/pos';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface CheckoutInput {
  resumeOrderId?: string | null;
  orderType: OrderType;
  holdOnly?: boolean;
  customer: Customer | null;
  customerGroup: CustomerGroup;
  items: CartItem[];
  orderDiscount: number;
  coupon: Coupon | null;
  couponDiscount: number;
  shippingFee: number;
  taxAmount: number;
  subtotal: number;
  itemDiscountTotal: number;
  grandTotal: number;
  payments: { method: PaymentMethod; amount: number; note?: string }[];
  deliveryAddress: string;
  note: string;
  suppressReceiptModal?: boolean;
}

export interface SalesVisitInput {
  customer: Customer;
  visitStatus: 'visited' | 'ordered' | 'collected';
  orderCode?: string;
  collectedAmount?: number;
  note: string;
}

export interface SaveStaffInput {
  id?: string;
  name: string;
  username: string;
  password?: string;
  role: StaffRole;
  branch: string;
  active: boolean;
  permissions: string[];
}

interface BootstrapResponse {
  settings: StoreSettings | null;
  categories: Category[];
  units: Unit[];
  products: Product[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  procurements: Procurement[];
  customers: Customer[];
  coupons: Coupon[];
  orders: Order[];
  registers: CashRegister[];
  taxes: TaxRule[];
  accounts: Account[];
  expenses: JournalEntry[];
  staff: StaffMember[];
  salesVisits: SalesVisit[];
  auditLogs: AuditLog[];
}

interface PosContextValue {
  user: AuthUser | null;
  authReady: boolean;
  loadingData: boolean;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  toast: ToastMessage | null;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;

  // RBAC & Role Preview
  isWorkspaceOwner: boolean;
  effectiveRole: StaffRole;
  effectivePermissions: string[];
  canAccess: (module: NavSection) => boolean;
  previewRole: StaffRole | null;
  setPreviewRole: (role: StaffRole | null) => void;

  // Resuming held order into POS
  heldOrderToResume: Order | null;
  setHeldOrderToResume: (order: Order | null) => void;
  receiptOrder: Order | null;
  setReceiptOrder: (order: Order | null) => void;

  // Collections
  settings: StoreSettings | null;
  categories: Category[];
  units: Unit[];
  products: Product[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  procurements: Procurement[];
  customers: Customer[];
  coupons: Coupon[];
  orders: Order[];
  registers: CashRegister[];
  openRegisterDoc: CashRegister | null;
  taxes: TaxRule[];
  accounts: Account[];
  expenses: JournalEntry[];
  staff: StaffMember[];
  salesVisits: SalesVisit[];
  auditLogs: AuditLog[];

  // Auth & Seed
  needsSetup: boolean;
  allowDemoSeed: boolean;
  setupInitialAdmin: (input: { name: string; username: string; password: string; storeName?: string }) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  refreshBackoffice: () => Promise<void>;
  loadDemoData: () => Promise<void>;
  seeding: boolean;

  // Mutations
  saveSettings: (patch: Partial<StoreSettings>) => Promise<void>;
  saveCategory: (data: { id?: string; name: string; description: string }) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  saveUnit: (data: { id?: string; name: string; symbol: string; groupName: string; baseGrams: number }) => Promise<void>;
  deleteUnit: (id: string) => Promise<void>;
  saveProduct: (data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  adjustStock: (input: {
    product: Product;
    movementType: MovementType;
    quantity: number;
    note: string;
  }) => Promise<void>;
  saveSupplier: (data: Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteSupplier: (id: string) => Promise<void>;
  createProcurement: (input: {
    supplier: Supplier;
    items: ProcurementItem[];
    status: 'draft' | 'ordered' | 'received';
    paidAmount: number;
    note: string;
  }) => Promise<void>;
  receiveProcurement: (procurement: Procurement) => Promise<void>;
  payProcurement: (procurement: Procurement, amount: number) => Promise<void>;
  cancelProcurement: (procurement: Procurement) => Promise<void>;
  saveCustomer: (data: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  adjustCustomerWallet: (customer: Customer, deltaWallet: number, deltaPoints: number, note: string) => Promise<void>;
  saveCoupon: (data: Omit<Coupon, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteCoupon: (id: string) => Promise<void>;
  checkoutOrder: (input: CheckoutInput) => Promise<Order | null>;
  recordOrderPayment: (order: Order, method: PaymentMethod, amount: number, note: string) => Promise<void>;
  refundOrder: (
    order: Order,
    refundAmount: number,
    restock: boolean,
    reason: string,
    options?: { returnCondition?: 'resellable' | 'damaged'; returnedItems?: { productId: string; quantity: number }[] }
  ) => Promise<void>;
  deleteHeldOrder: (order: Order) => Promise<void>;
  openCashRegister: (input: { name: string; branch: string; openingBalance: number; note: string }) => Promise<void>;
  recordRegisterCashMove: (register: CashRegister, type: 'cash_in' | 'cash_out', amount: number, note: string) => Promise<void>;
  closeCashRegister: (register: CashRegister, closingBalance: number, note: string) => Promise<void>;
  saveTaxRule: (data: Omit<TaxRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteTaxRule: (id: string) => Promise<void>;
  saveAccount: (data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  recordExpense: (input: {
    category: string;
    description: string;
    amount: number;
    debitAccount: string;
    creditAccount: string;
    paymentMethod: string;
  }) => Promise<void>;
  saveStaff: (data: SaveStaffInput) => Promise<boolean>;
  deleteStaff: (id: string) => Promise<void>;
  recordSalesVisit: (input: SalesVisitInput) => Promise<void>;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [allowDemoSeed, setAllowDemoSeed] = useState(false);
  const [previewRole, setPreviewRoleState] = useState<StaffRole | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [heldOrderToResume, setHeldOrderToResume] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [procurements, setProcurements] = useState<Procurement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [taxes, setTaxes] = useState<TaxRule[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [expenses, setExpenses] = useState<JournalEntry[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [salesVisits, setSalesVisits] = useState<SalesVisit[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = genId('toast');
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  }, []);

  const clearCollections = useCallback(() => {
    setSettings(null);
    setCategories([]);
    setUnits([]);
    setProducts([]);
    setStockMovements([]);
    setSuppliers([]);
    setProcurements([]);
    setCustomers([]);
    setCoupons([]);
    setOrders([]);
    setRegisters([]);
    setTaxes([]);
    setAccounts([]);
    setExpenses([]);
    setStaff([]);
    setSalesVisits([]);
    setAuditLogs([]);
  }, []);

  const applyInitialNav = useCallback((u: AuthUser) => {
    const perms = u.permissions.length > 0 ? u.permissions : ROLE_DEFAULT_PERMISSIONS[u.role];
    if (u.role === 'sales' && perms.includes('sales')) {
      setActiveNav('sales');
    } else if (u.role === 'cashier' && perms.includes('pos')) {
      setActiveNav('pos');
    } else if (u.role === 'warehouse' && perms.includes('inventory')) {
      setActiveNav('inventory');
    } else if (perms.length > 0) {
      setActiveNav(perms[0] as NavSection);
    }
  }, []);

  const refreshBackoffice = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await apiRequest<BootstrapResponse>('/api/bootstrap');
      setSettings(data.settings);
      setCategories(data.categories);
      setUnits(data.units);
      setProducts(data.products);
      setStockMovements(data.stockMovements);
      setSuppliers(data.suppliers);
      setProcurements(data.procurements);
      setCustomers(data.customers);
      setCoupons(data.coupons);
      setOrders(data.orders);
      setRegisters(data.registers);
      setTaxes(data.taxes);
      setAccounts(data.accounts);
      setExpenses(data.expenses);
      setStaff(data.staff);
      setSalesVisits(data.salesVisits);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        clearCollections();
      } else {
        notify(err instanceof Error ? err.message : 'Gagal memuat data dari server.', 'error');
      }
    } finally {
      setLoadingData(false);
    }
  }, [clearCollections, notify]);

  // Check setup status & existing session on mount
  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const [statusRes, meRes] = await Promise.all([
          apiRequest<{ needsSetup: boolean; allowDemoSeed: boolean }>('/api/auth/setup-status'),
          apiRequest<{ user: AuthUser | null }>('/api/auth/me'),
        ]);
        if (!active) return;
        setNeedsSetup(Boolean(statusRes.needsSetup));
        setAllowDemoSeed(Boolean(statusRes.allowDemoSeed));
        setUser(meRes.user);
        if (meRes.user) {
          applyInitialNav(meRes.user);
        }
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, [applyInitialNav]);

  // Load data when logged in + refresh on window focus for multi-device sync
  useEffect(() => {
    if (!authReady || !user) return;
    void refreshBackoffice();
    const onFocus = () => {
      void refreshBackoffice();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authReady, user, refreshBackoffice]);

  const isWorkspaceOwner = Boolean(user && (user.isOwner || user.role === 'admin'));

  const effectiveRole: StaffRole = isWorkspaceOwner ? previewRole || user!.role : user?.role || 'cashier';

  const effectivePermissions: string[] = isWorkspaceOwner
    ? ROLE_DEFAULT_PERMISSIONS[previewRole || 'admin']
    : user && user.permissions.length > 0
    ? user.permissions
    : ROLE_DEFAULT_PERMISSIONS[user?.role || 'cashier'];

  const canAccess = useCallback(
    (module: NavSection): boolean => {
      if (isWorkspaceOwner && !previewRole) return true;
      return effectivePermissions.includes(module);
    },
    [isWorkspaceOwner, previewRole, effectivePermissions]
  );

  const setPreviewRole = useCallback(
    (role: StaffRole | null) => {
      if (!isWorkspaceOwner) return;
      setPreviewRoleState(role);
      const nextPerms = ROLE_DEFAULT_PERMISSIONS[role || 'admin'];
      if (role === 'sales') {
        setActiveNav('sales');
      } else if (role === 'cashier') {
        setActiveNav('pos');
      } else if (role === 'warehouse') {
        setActiveNav('inventory');
      } else if (!nextPerms.includes(activeNav)) {
        setActiveNav(nextPerms[0] || 'dashboard');
      }
    },
    [isWorkspaceOwner, activeNav]
  );

  const openRegisterDoc = registers.find((r) => r.status === 'open') || null;

  const handleApiErr = useCallback(
    (err: unknown, fallback: string) => {
      notify(err instanceof Error ? err.message : fallback, 'error');
    },
    [notify]
  );

  // Auth actions
  const setupInitialAdmin = async (input: { name: string; username: string; password: string; storeName?: string }) => {
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setNeedsSetup(false);
    setPreviewRoleState(null);
    setUser(res.user);
    applyInitialNav(res.user);
    notify(`Akun admin "${res.user.username}" berhasil dibuat. Selamat datang!`);
  };

  const login = async (username: string, password: string) => {
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setPreviewRoleState(null);
    setUser(res.user);
    applyInitialNav(res.user);
    notify(`Selamat datang, ${res.user.name}!`);
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setPreviewRoleState(null);
    clearCollections();
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<boolean> => {
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      notify('Password berhasil diperbarui.');
      return true;
    } catch (err) {
      handleApiErr(err, 'Gagal mengubah password.');
      return false;
    }
  };

  const loadDemoData = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await apiRequest('/api/seed', { method: 'POST' });
      await refreshBackoffice();
      notify('Data contoh Distributor Kopi Prigen & Pandaan berhasil dimuat!');
    } catch (err) {
      handleApiErr(err, 'Gagal memuat data contoh.');
    } finally {
      setSeeding(false);
    }
  };

  const saveSettings = async (patch: Partial<StoreSettings>) => {
    try {
      await apiRequest('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
      await refreshBackoffice();
      notify('Pengaturan toko disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan pengaturan.');
    }
  };

  const saveCategory = async (data: { id?: string; name: string; description: string }) => {
    try {
      await apiRequest('/api/categories', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Kategori disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan kategori.');
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await apiRequest(`/api/categories/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Kategori dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus kategori.');
    }
  };

  const saveUnit = async (data: { id?: string; name: string; symbol: string; groupName: string; baseGrams: number }) => {
    try {
      await apiRequest('/api/units', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Satuan unit disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan satuan.');
    }
  };

  const deleteUnit = async (id: string) => {
    try {
      await apiRequest(`/api/units/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Satuan dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus satuan.');
    }
  };

  const saveProduct = async (data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Data produk disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan produk.');
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Produk dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus produk.');
    }
  };

  const adjustStock = async (input: { product: Product; movementType: MovementType; quantity: number; note: string }) => {
    try {
      await apiRequest(`/api/products/${input.product.id}/adjust-stock`, {
        method: 'POST',
        body: JSON.stringify({
          movementType: input.movementType,
          quantity: input.quantity,
          note: input.note,
        }),
      });
      await refreshBackoffice();
      notify(`Stok ${input.product.name} berhasil diperbarui.`);
    } catch (err) {
      handleApiErr(err, 'Gagal menyesuaikan stok.');
    }
  };

  const saveSupplier = async (data: Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/suppliers', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Data supplier disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan supplier.');
    }
  };

  const deleteSupplier = async (id: string) => {
    try {
      await apiRequest(`/api/suppliers/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Supplier dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus supplier.');
    }
  };

  const createProcurement = async (input: {
    supplier: Supplier;
    items: ProcurementItem[];
    status: 'draft' | 'ordered' | 'received';
    paidAmount: number;
    note: string;
  }) => {
    try {
      const created = await apiRequest<Procurement>('/api/procurements', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: input.supplier.id,
          supplierName: input.supplier.name,
          items: input.items,
          status: input.status,
          paidAmount: input.paidAmount,
          note: input.note,
        }),
      });
      await refreshBackoffice();
      notify(`PO ${created.code} berhasil dibuat.`);
    } catch (err) {
      handleApiErr(err, 'Gagal membuat PO.');
    }
  };

  const receiveProcurement = async (procurement: Procurement) => {
    try {
      await apiRequest(`/api/procurements/${procurement.id}/receive`, { method: 'POST' });
      await refreshBackoffice();
      notify(`Stok PO ${procurement.code} telah masuk ke inventori!`);
    } catch (err) {
      handleApiErr(err, 'Gagal menerima PO.');
    }
  };

  const payProcurement = async (procurement: Procurement, amount: number) => {
    try {
      await apiRequest(`/api/procurements/${procurement.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ amount }),
      });
      await refreshBackoffice();
      notify(`Pembayaran PO ${procurement.code} dicatat.`);
    } catch (err) {
      handleApiErr(err, 'Gagal mencatat pembayaran PO.');
    }
  };

  const cancelProcurement = async (procurement: Procurement) => {
    try {
      await apiRequest(`/api/procurements/${procurement.id}/cancel`, { method: 'POST' });
      await refreshBackoffice();
      notify(`PO ${procurement.code} dibatalkan.`);
    } catch (err) {
      handleApiErr(err, 'Gagal membatalkan PO.');
    }
  };

  const saveCustomer = async (data: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/customers', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Data pelanggan disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan pelanggan.');
    }
  };

  const deleteCustomer = async (id: string) => {
    try {
      await apiRequest(`/api/customers/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Pelanggan dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus pelanggan.');
    }
  };

  const adjustCustomerWallet = async (customer: Customer, deltaWallet: number, deltaPoints: number, note: string) => {
    try {
      await apiRequest(`/api/customers/${customer.id}/wallet`, {
        method: 'POST',
        body: JSON.stringify({ deltaWallet, deltaPoints, note }),
      });
      await refreshBackoffice();
      notify(`Deposit & poin ${customer.name} diperbarui.`);
    } catch (err) {
      handleApiErr(err, 'Gagal memperbarui deposit/poin.');
    }
  };

  const saveCoupon = async (data: Omit<Coupon, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/coupons', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Kupon promo disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan kupon.');
    }
  };

  const deleteCoupon = async (id: string) => {
    try {
      await apiRequest(`/api/coupons/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Kupon dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus kupon.');
    }
  };

  const checkoutOrder = async (input: CheckoutInput): Promise<Order | null> => {
    if (input.items.length === 0) return null;
    try {
      const created = await apiRequest<Order>('/api/orders/checkout', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      await refreshBackoffice();
      if (input.holdOnly) {
        notify(`Pesanan ${created.code} disimpan ke daftar Hold.`);
      } else {
        notify(`Transaksi ${created.code} berhasil diproses!`);
        if (!input.suppressReceiptModal) {
          setReceiptOrder(created);
        }
      }
      return created;
    } catch (err) {
      handleApiErr(err, 'Gagal memproses transaksi.');
      return null;
    }
  };

  const recordOrderPayment = async (order: Order, method: PaymentMethod, amount: number, note: string) => {
    try {
      await apiRequest(`/api/orders/${order.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({ method, amount, note }),
      });
      await refreshBackoffice();
      notify(`Pembayaran piutang ${order.code} dicatat.`);
    } catch (err) {
      handleApiErr(err, 'Gagal mencatat pembayaran piutang.');
    }
  };

  const refundOrder = async (
    order: Order,
    refundAmount: number,
    restock: boolean,
    reason: string,
    options?: { returnCondition?: 'resellable' | 'damaged'; returnedItems?: { productId: string; quantity: number }[] }
  ) => {
    try {
      await apiRequest(`/api/orders/${order.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          refundAmount,
          restock,
          reason,
          returnCondition: options?.returnCondition ?? (restock ? 'resellable' : 'damaged'),
          returnedItems: options?.returnedItems,
        }),
      });
      await refreshBackoffice();
      notify(`Retur / refund untuk ${order.code} telah diproses.`);
    } catch (err) {
      handleApiErr(err, 'Gagal memproses retur / refund.');
    }
  };

  const deleteHeldOrder = async (order: Order) => {
    try {
      await apiRequest(`/api/orders/${order.id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify(`Pesanan Hold ${order.code} dihapus.`);
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus pesanan Hold.');
    }
  };

  const openCashRegister = async (input: { name: string; branch: string; openingBalance: number; note: string }) => {
    try {
      await apiRequest('/api/registers/open', { method: 'POST', body: JSON.stringify(input) });
      await refreshBackoffice();
      notify(`Shift kasir "${input.name}" resmi dibuka.`);
    } catch (err) {
      handleApiErr(err, 'Gagal membuka shift kasir.');
    }
  };

  const recordRegisterCashMove = async (
    register: CashRegister,
    type: 'cash_in' | 'cash_out',
    amount: number,
    note: string
  ) => {
    try {
      await apiRequest(`/api/registers/${register.id}/movement`, {
        method: 'POST',
        body: JSON.stringify({ type, amount, note }),
      });
      await refreshBackoffice();
      notify(`${type === 'cash_in' ? 'Kas Masuk' : 'Kas Keluar'} berhasil dicatat.`);
    } catch (err) {
      handleApiErr(err, 'Gagal mencatat mutasi kas.');
    }
  };

  const closeCashRegister = async (register: CashRegister, closingBalance: number, note: string) => {
    try {
      await apiRequest(`/api/registers/${register.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ closingBalance, note }),
      });
      await refreshBackoffice();
      notify(`Shift "${register.name}" berhasil ditutup & direkonsiliasi.`);
    } catch (err) {
      handleApiErr(err, 'Gagal menutup shift kasir.');
    }
  };

  const saveTaxRule = async (data: Omit<TaxRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/taxes', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Aturan pajak disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan aturan pajak.');
    }
  };

  const deleteTaxRule = async (id: string) => {
    try {
      await apiRequest(`/api/taxes/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Aturan pajak dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus aturan pajak.');
    }
  };

  const saveAccount = async (data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    try {
      await apiRequest('/api/accounts', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Akun COA disimpan.');
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan akun COA.');
    }
  };

  const deleteAccount = async (id: string) => {
    try {
      await apiRequest(`/api/accounts/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Akun COA dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus akun COA.');
    }
  };

  const recordExpense = async (input: {
    category: string;
    description: string;
    amount: number;
    debitAccount: string;
    creditAccount: string;
    paymentMethod: string;
  }) => {
    try {
      const entry = await apiRequest<JournalEntry>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      await refreshBackoffice();
      notify(`Pengeluaran ${entry.referenceCode} berhasil dicatat ke Jurnal.`);
    } catch (err) {
      handleApiErr(err, 'Gagal mencatat pengeluaran.');
    }
  };

  const saveStaff = async (data: SaveStaffInput): Promise<boolean> => {
    try {
      await apiRequest('/api/staff', { method: 'POST', body: JSON.stringify(data) });
      await refreshBackoffice();
      notify('Data pengguna & hak akses RBAC disimpan.');
      return true;
    } catch (err) {
      handleApiErr(err, 'Gagal menyimpan pengguna.');
      return false;
    }
  };

  const deleteStaff = async (id: string) => {
    try {
      await apiRequest(`/api/staff/${id}`, { method: 'DELETE' });
      await refreshBackoffice();
      notify('Pengguna dihapus.');
    } catch (err) {
      handleApiErr(err, 'Gagal menghapus pengguna.');
    }
  };

  const recordSalesVisit = async (input: SalesVisitInput) => {
    try {
      await apiRequest('/api/sales-visits', {
        method: 'POST',
        body: JSON.stringify({
          customerId: input.customer.id,
          customerName: input.customer.name,
          district: input.customer.district || 'Pasuruan',
          visitStatus: input.visitStatus,
          orderCode: input.orderCode || '',
          collectedAmount: input.collectedAmount || 0,
          note: input.note || '',
        }),
      });
      await refreshBackoffice();
      if (input.visitStatus === 'visited') {
        notify(`Check-in kunjungan ke ${input.customer.name} tercatat.`);
      }
    } catch (err) {
      handleApiErr(err, 'Gagal mencatat kunjungan sales.');
    }
  };

  return (
    <PosContext.Provider
      value={{
        user,
        authReady,
        loadingData,
        activeNav,
        setActiveNav,
        toast,
        notify,
        isWorkspaceOwner,
        effectiveRole,
        effectivePermissions,
        canAccess,
        previewRole,
        setPreviewRole,
        heldOrderToResume,
        setHeldOrderToResume,
        receiptOrder,
        setReceiptOrder,
        settings,
        categories,
        units,
        products,
        stockMovements,
        suppliers,
        procurements,
        customers,
        coupons,
        orders,
        registers,
        openRegisterDoc,
        taxes,
        accounts,
        expenses,
        staff,
        salesVisits,
        auditLogs,
        needsSetup,
        allowDemoSeed,
        setupInitialAdmin,
        login,
        logout,
        changePassword,
        refreshBackoffice,
        loadDemoData,
        seeding,
        saveSettings,
        saveCategory,
        deleteCategory,
        saveUnit,
        deleteUnit,
        saveProduct,
        deleteProduct,
        adjustStock,
        saveSupplier,
        deleteSupplier,
        createProcurement,
        receiveProcurement,
        payProcurement,
        cancelProcurement,
        saveCustomer,
        deleteCustomer,
        adjustCustomerWallet,
        saveCoupon,
        deleteCoupon,
        checkoutOrder,
        recordOrderPayment,
        refundOrder,
        deleteHeldOrder,
        openCashRegister,
        recordRegisterCashMove,
        closeCashRegister,
        saveTaxRule,
        deleteTaxRule,
        saveAccount,
        deleteAccount,
        recordExpense,
        saveStaff,
        deleteStaff,
        recordSalesVisit,
      }}
    >
      {children}
    </PosContext.Provider>
  );
}

export function usePos() {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error('usePos must be used inside PosProvider');
  return ctx;
}
