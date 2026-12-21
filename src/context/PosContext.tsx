import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { seedPrigenCoffeeData } from '../data/seedPrigenData';
import { clampStr, genId, genInvoiceCode, toJsDate } from '../utils/format';
import {
  ROLE_DEFAULT_PERMISSIONS,
  type Account,
  type AuditLog,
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
  type OrderPayment,
  type OrderStatus,
  type OrderType,
  type PaymentMethod,
  type PaymentStatus,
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

interface PosContextValue {
  user: User | null;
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
  staffProfile: StaffMember | null;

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
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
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
  refundOrder: (order: Order, refundAmount: number, restock: boolean, reason: string) => Promise<void>;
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
  saveStaff: (data: Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteStaff: (id: string) => Promise<void>;
  recordSalesVisit: (input: SalesVisitInput) => Promise<void>;
}

const PosContext = createContext<PosContextValue | null>(null);

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => toJsDate(b.createdAt as Date).getTime() - toJsDate(a.createdAt as Date).getTime());
}

export function PosProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceOwnerId, setWorkspaceOwnerId] = useState<string | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffMember | null>(null);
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setPreviewRoleState(null);
      if (!u) {
        setWorkspaceOwnerId(null);
        setStaffProfile(null);
        setWorkspaceReady(true);
        setAuthReady(true);
        return;
      }

      setWorkspaceReady(false);
      const emailLower = u.email?.trim().toLowerCase() || '';
      const resolveWorkspace = async () => {
        try {
          if (emailLower) {
            const linkSnap = await getDoc(doc(db, 'staffLinks', emailLower));
            if (linkSnap.exists()) {
              const linkData = { id: linkSnap.id, ...linkSnap.data() } as StaffMember;
              if (linkData.active && linkData.ownerId && linkData.ownerId !== u.uid) {
                setStaffProfile(linkData);
                setWorkspaceOwnerId(linkData.ownerId);
                const perms =
                  linkData.permissions.length > 0
                    ? linkData.permissions
                    : ROLE_DEFAULT_PERMISSIONS[linkData.role];
                if (linkData.role === 'sales' && perms.includes('sales')) {
                  setActiveNav('sales');
                } else if (perms.length > 0) {
                  setActiveNav(perms[0] as NavSection);
                }
                return;
              }
            }
          }
          setStaffProfile(null);
          setWorkspaceOwnerId(u.uid);
        } catch (err) {
          console.warn('Staff link lookup fallback to owner workspace:', err);
          setStaffProfile(null);
          setWorkspaceOwnerId(u.uid);
        } finally {
          setWorkspaceReady(true);
          setAuthReady(true);
        }
      };

      void resolveWorkspace();
    });
    return unsub;
  }, []);

  const uid = workspaceOwnerId;
  const isWorkspaceOwner = Boolean(user && workspaceOwnerId && user.uid === workspaceOwnerId);

  const effectiveRole: StaffRole = isWorkspaceOwner
    ? previewRole || 'admin'
    : staffProfile?.role || 'cashier';

  const effectivePermissions: string[] = isWorkspaceOwner
    ? ROLE_DEFAULT_PERMISSIONS[previewRole || 'admin']
    : staffProfile && staffProfile.permissions.length > 0
    ? staffProfile.permissions
    : ROLE_DEFAULT_PERMISSIONS[staffProfile?.role || 'cashier'];

  const canAccess = useCallback(
    (module: NavSection): boolean => {
      if (effectiveRole === 'admin' && !previewRole && isWorkspaceOwner) return true;
      return effectivePermissions.includes(module);
    },
    [effectiveRole, effectivePermissions, previewRole, isWorkspaceOwner]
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

  const actorName = clampStr(
    staffProfile?.name || user?.displayName || user?.email?.split('@')[0] || 'Admin',
    80
  );

  const fetchCollection = useCallback(
    async <T,>(colName: string, maxDocs = 120): Promise<T[]> => {
      if (!uid) return [];
      try {
        const q = query(collection(db, colName), where('ownerId', '==', uid), limit(maxDocs));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    },
    [uid]
  );

  const refreshBackoffice = useCallback(async () => {
    if (!uid || !workspaceReady) return;
    setLoadingData(true);
    try {
      const settingsSnap = await getDoc(doc(db, 'settings', uid));
      if (settingsSnap.exists()) {
        setSettings({ id: settingsSnap.id, ...settingsSnap.data() } as StoreSettings);
      } else {
        setSettings(null);
      }
      const [cats, uns, movs, sups, procs, cpns, txs, accs, exps, stfs, auds] = await Promise.all([
        fetchCollection<Category>('categories', 60),
        fetchCollection<Unit>('units', 60),
        fetchCollection<StockMovement>('stockMovements', 120),
        fetchCollection<Supplier>('suppliers', 80),
        fetchCollection<Procurement>('procurements', 100),
        fetchCollection<Coupon>('coupons', 60),
        fetchCollection<TaxRule>('taxes', 30),
        fetchCollection<Account>('accounts', 60),
        fetchCollection<JournalEntry>('expenses', 120),
        isWorkspaceOwner ? fetchCollection<StaffMember>('staff', 50) : Promise.resolve([]),
        fetchCollection<AuditLog>('auditLogs', 100),
      ]);
      setCategories(cats);
      setUnits(uns);
      setStockMovements(sortByCreatedDesc(movs));
      setSuppliers(sups);
      setProcurements(sortByCreatedDesc(procs));
      setCoupons(cpns);
      setTaxes(txs);
      setAccounts(accs.sort((a, b) => a.code.localeCompare(b.code)));
      setExpenses(sortByCreatedDesc(exps));
      setStaff(stfs);
      setAuditLogs(sortByCreatedDesc(auds));
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('{')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.GET, 'backoffice');
    } finally {
      setLoadingData(false);
    }
  }, [uid, workspaceReady, isWorkspaceOwner, fetchCollection]);

  // Live operational listeners (gated on authReady + workspaceReady + uid, bounded with limit, clean unsubscribe)
  useEffect(() => {
    if (!authReady || !workspaceReady || !uid) {
      setProducts([]);
      setOrders([]);
      setRegisters([]);
      setCustomers([]);
      setSalesVisits([]);
      return;
    }

    refreshBackoffice();

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', uid), limit(150)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Product))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('ownerId', '==', uid), limit(150)),
      (snap) => setOrders(sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order)))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubRegisters = onSnapshot(
      query(collection(db, 'registers'), where('ownerId', '==', uid), limit(50)),
      (snap) => setRegisters(sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CashRegister)))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'registers')
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('ownerId', '==', uid), limit(150)),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Customer))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubVisits = onSnapshot(
      query(collection(db, 'salesVisits'), where('ownerId', '==', uid), limit(100)),
      (snap) => setSalesVisits(sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() } as SalesVisit)))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'salesVisits')
    );

    return () => {
      unsubProducts();
      unsubOrders();
      unsubRegisters();
      unsubCustomers();
      unsubVisits();
    };
  }, [authReady, workspaceReady, uid, refreshBackoffice]);

  const openRegisterDoc = registers.find((r) => r.status === 'open') || null;

  const logAudit = useCallback(
    async (action: string, module: string, targetName: string, details: string) => {
      if (!uid) return;
      const id = genId('aud');
      try {
        await setDoc(doc(db, 'auditLogs', id), {
          ownerId: uid,
          action: clampStr(action, 80),
          module: clampStr(module, 60),
          targetName: clampStr(targetName, 120),
          details: clampStr(details, 240),
          actorName,
          actorRole: effectiveRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Audit log skipped:', err);
      }
    },
    [uid, actorName, effectiveRole]
  );

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      notify('Login Google dibatalkan atau gagal. Silakan coba lagi.', 'error');
      console.error(err);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const loadDemoData = async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      await seedPrigenCoffeeData(uid, actorName);
      await refreshBackoffice();
      notify('Data contoh Distributor Kopi Prigen & Pandaan berhasil dimuat!');
    } catch (err) {
      notify('Gagal memuat data contoh.', 'error');
      throw err;
    } finally {
      setSeeding(false);
    }
  };

  const saveSettings = async (patch: Partial<StoreSettings>) => {
    if (!uid) return;
    const ref = doc(db, 'settings', uid);
    try {
      if (settings) {
        await updateDoc(ref, {
          storeName: clampStr(patch.storeName ?? settings.storeName, 120) || 'UD. Kopi Arjuno Prigen',
          tagline: clampStr(patch.tagline ?? settings.tagline, 160),
          address: clampStr(patch.address ?? settings.address, 240),
          phone: clampStr(patch.phone ?? settings.phone, 32),
          npwp: clampStr(patch.npwp ?? settings.npwp, 40),
          receiptFooter: clampStr(patch.receiptFooter ?? settings.receiptFooter, 240),
          defaultTaxRate: Number(patch.defaultTaxRate ?? settings.defaultTaxRate) || 0,
          taxMode: patch.taxMode ?? settings.taxMode,
          pointsPerRupiah: Math.max(0, Number(patch.pointsPerRupiah ?? settings.pointsPerRupiah) || 10000),
          demoSeeded: settings.demoSeeded,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          storeName: clampStr(patch.storeName || 'UD. Kopi Arjuno Prigen', 120),
          tagline: clampStr(patch.tagline || 'Distributor Kopi Bubuk Pasuruan', 160),
          address: clampStr(patch.address || 'Kec. Prigen, Kab. Pasuruan', 240),
          phone: clampStr(patch.phone || '', 32),
          npwp: clampStr(patch.npwp || '', 40),
          receiptFooter: clampStr(patch.receiptFooter || 'Terima kasih atas kepercayaan Anda.', 240),
          currency: 'IDR',
          defaultTaxRate: Number(patch.defaultTaxRate ?? 11),
          taxMode: patch.taxMode ?? 'exclusive',
          pointsPerRupiah: Math.max(0, Number(patch.pointsPerRupiah ?? 10000)),
          demoSeeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAudit('UBAH_PENGATURAN', 'Pengaturan', patch.storeName || 'Profil Toko', 'Memperbarui konfigurasi toko & struk.');
      await refreshBackoffice();
      notify('Pengaturan toko disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${uid}`);
    }
  };

  const saveCategory = async (data: { id?: string; name: string; description: string }) => {
    if (!uid) return;
    const id = data.id || genId('cat');
    try {
      if (data.id) {
        await updateDoc(doc(db, 'categories', id), {
          name: clampStr(data.name, 80),
          description: clampStr(data.description, 200),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'categories', id), {
          ownerId: uid,
          name: clampStr(data.name, 80),
          description: clampStr(data.description, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await refreshBackoffice();
      notify('Kategori berhasil disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'categories', id));
      await refreshBackoffice();
      notify('Kategori dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
    }
  };

  const saveUnit = async (data: { id?: string; name: string; symbol: string; groupName: string; baseGrams: number }) => {
    if (!uid) return;
    const id = data.id || genId('unit');
    try {
      if (data.id) {
        await updateDoc(doc(db, 'units', id), {
          name: clampStr(data.name, 60),
          symbol: clampStr(data.symbol, 20),
          groupName: clampStr(data.groupName, 60),
          baseGrams: Math.max(1, Number(data.baseGrams) || 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'units', id), {
          ownerId: uid,
          name: clampStr(data.name, 60),
          symbol: clampStr(data.symbol, 20),
          groupName: clampStr(data.groupName, 60),
          baseGrams: Math.max(1, Number(data.baseGrams) || 1),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await refreshBackoffice();
      notify('Satuan ukur disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `units/${id}`);
    }
  };

  const deleteUnit = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'units', id));
      await refreshBackoffice();
      notify('Satuan dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `units/${id}`);
    }
  };

  const saveProduct = async (data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('prd');
    const payload = {
      sku: clampStr(data.sku, 40),
      barcode: clampStr(data.barcode, 40),
      name: clampStr(data.name, 120),
      categoryId: data.categoryId,
      categoryName: clampStr(data.categoryName, 80),
      unitId: data.unitId,
      unitSymbol: clampStr(data.unitSymbol, 20),
      productType: data.productType,
      roastLevel: clampStr(data.roastLevel, 40),
      origin: clampStr(data.origin, 80),
      purchasePrice: Math.max(0, Number(data.purchasePrice) || 0),
      retailPrice: Math.max(0, Number(data.retailPrice) || 0),
      wholesalePrice: Math.max(0, Number(data.wholesalePrice) || 0),
      resellerPrice: Math.max(0, Number(data.resellerPrice) || 0),
      stock: Math.max(0, Number(data.stock) || 0),
      minStock: Math.max(0, Number(data.minStock) || 0),
      taxRate: Math.min(100, Math.max(0, Number(data.taxRate) || 0)),
      imageUrl: clampStr(data.imageUrl, 300),
      isQuickProduct: Boolean(data.isQuickProduct),
      bundleNote: clampStr(data.bundleNote, 200),
      active: Boolean(data.active),
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'products', id), payload);
        await logAudit('UBAH_PRODUK', 'Inventori', payload.name, `Update katalog SKU ${payload.sku}`);
      } else {
        await setDoc(doc(db, 'products', id), {
          ownerId: uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAudit('TAMBAH_PRODUK', 'Inventori', payload.name, `Tambah produk baru SKU ${payload.sku}`);
      }
      notify('Produk kopi berhasil disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'products', id));
      await logAudit('HAPUS_PRODUK', 'Inventori', id, 'Menghapus produk dari katalog');
      notify('Produk dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
    }
  };

  const adjustStock = async (input: {
    product: Product;
    movementType: MovementType;
    quantity: number;
    note: string;
  }) => {
    if (!uid) return;
    const qty = Math.max(1, Math.round(input.quantity));
    const isAdd = input.movementType === 'adjustment_add' || input.movementType === 'procurement' || input.movementType === 'refund';
    const delta = isAdd ? qty : -qty;
    const prev = input.product.stock;
    const next = Math.max(0, prev + delta);
    const batch = writeBatch(db);
    const mvId = genId('smv');

    batch.update(doc(db, 'products', input.product.id), {
      stock: next,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stockMovements', mvId), {
      ownerId: uid,
      productId: input.product.id,
      productName: clampStr(input.product.name, 120),
      movementType: input.movementType,
      quantityChange: delta,
      previousStock: prev,
      newStock: next,
      unitCost: input.product.purchasePrice,
      note: clampStr(input.note || 'Penyesuaian stok manual', 240),
      referenceCode: `ADJ-${Date.now().toString().slice(-6)}`,
      performedBy: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      await logAudit('PENYESUAIAN_STOK', 'Inventori', input.product.name, `${input.movementType}: ${delta > 0 ? '+' : ''}${delta} (stok ${prev} -> ${next})`);
      await refreshBackoffice();
      notify(`Stok ${input.product.name} diperbarui menjadi ${next}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'stockMovements');
    }
  };

  const saveSupplier = async (data: Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('sup');
    const payload = {
      name: clampStr(data.name, 120),
      contactPerson: clampStr(data.contactPerson, 80),
      phone: clampStr(data.phone, 32),
      address: clampStr(data.address, 240),
      region: clampStr(data.region, 80),
      totalPurchased: Math.max(0, Number(data.totalPurchased) || 0),
      payableBalance: Math.max(0, Number(data.payableBalance) || 0),
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'suppliers', id), payload);
      } else {
        await setDoc(doc(db, 'suppliers', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }
      await refreshBackoffice();
      notify('Data supplier disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `suppliers/${id}`);
    }
  };

  const deleteSupplier = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'suppliers', id));
      await refreshBackoffice();
      notify('Supplier dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `suppliers/${id}`);
    }
  };

  const createProcurement = async (input: {
    supplier: Supplier;
    items: ProcurementItem[];
    status: 'draft' | 'ordered' | 'received';
    paidAmount: number;
    note: string;
  }) => {
    if (!uid || input.items.length === 0) return;
    const poId = genId('po');
    const code = genInvoiceCode('PO-PRG');
    const totalCost = input.items.reduce((s, it) => s + it.subtotal, 0);
    const paid = Math.min(totalCost, Math.max(0, input.paidAmount));
    const paymentStatus = paid >= totalCost ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    const unpaid = Math.max(0, totalCost - paid);

    const batch = writeBatch(db);
    batch.set(doc(db, 'procurements', poId), {
      ownerId: uid,
      code,
      supplierId: input.supplier.id,
      supplierName: clampStr(input.supplier.name, 120),
      status: input.status,
      paymentStatus,
      items: input.items.slice(0, 20),
      totalCost,
      paidAmount: paid,
      note: clampStr(input.note, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.status === 'received') {
      input.items.forEach((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const nextStock = prod.stock + item.quantity;
          batch.update(doc(db, 'products', prod.id), {
            stock: nextStock,
            purchasePrice: item.unitCost,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'stockMovements', genId('smv')), {
            ownerId: uid,
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'procurement',
            quantityChange: item.quantity,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: item.unitCost,
            note: `Penerimaan PO ${code} dari ${input.supplier.name}`,
            referenceCode: code,
            performedBy: actorName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      batch.update(doc(db, 'suppliers', input.supplier.id), {
        totalPurchased: input.supplier.totalPurchased + totalCost,
        payableBalance: input.supplier.payableBalance + unpaid,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'expenses', genId('jrn')), {
        ownerId: uid,
        entryType: 'procurement',
        referenceCode: code,
        debitAccount: '1200 Inventory (Persediaan Kopi)',
        creditAccount: unpaid > 0 ? '2010 Accounts Payable (Hutang Supplier)' : '1020 Bank BCA / QRIS Operasional',
        category: 'Procurement / Pembelian Stok',
        description: `Barang masuk ${code} — ${input.supplier.name}`,
        amount: totalCost,
        paymentMethod: unpaid > 0 ? 'Tempo / Sebagian' : 'Transfer Bank',
        recordedBy: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const invAcc = accounts.find((a) => a.code === '1200');
      if (invAcc) {
        batch.update(doc(db, 'accounts', invAcc.id), { balance: invAcc.balance + totalCost, updatedAt: serverTimestamp() });
      }
      const apAcc = accounts.find((a) => a.code === '2010');
      if (apAcc && unpaid > 0) {
        batch.update(doc(db, 'accounts', apAcc.id), { balance: apAcc.balance + unpaid, updatedAt: serverTimestamp() });
      }
      const bankAcc = accounts.find((a) => a.code === '1020');
      if (bankAcc && paid > 0) {
        batch.update(doc(db, 'accounts', bankAcc.id), { balance: bankAcc.balance - paid, updatedAt: serverTimestamp() });
      }
    }

    try {
      await batch.commit();
      await logAudit('BUAT_PO', 'Pembelian', code, `PO ke ${input.supplier.name} senilai Rp${totalCost.toLocaleString('id-ID')} (${input.status})`);
      await refreshBackoffice();
      notify(`Purchase Order ${code} berhasil dibuat.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `procurements/${poId}`);
    }
  };

  const receiveProcurement = async (procurement: Procurement) => {
    if (!uid || procurement.status === 'received' || procurement.status === 'cancelled') return;
    const batch = writeBatch(db);
    const unpaid = Math.max(0, procurement.totalCost - procurement.paidAmount);
    const supplier = suppliers.find((s) => s.id === procurement.supplierId);

    batch.update(doc(db, 'procurements', procurement.id), {
      status: 'received',
      updatedAt: serverTimestamp(),
    });

    procurement.items.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      if (prod) {
        const nextStock = prod.stock + item.quantity;
        batch.update(doc(db, 'products', prod.id), {
          stock: nextStock,
          purchasePrice: item.unitCost,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', genId('smv')), {
          ownerId: uid,
          productId: prod.id,
          productName: clampStr(prod.name, 120),
          movementType: 'procurement',
          quantityChange: item.quantity,
          previousStock: prod.stock,
          newStock: nextStock,
          unitCost: item.unitCost,
          note: `Terima PO ${procurement.code}`,
          referenceCode: procurement.code,
          performedBy: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    if (supplier) {
      batch.update(doc(db, 'suppliers', supplier.id), {
        totalPurchased: supplier.totalPurchased + procurement.totalCost,
        payableBalance: supplier.payableBalance + unpaid,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'expenses', genId('jrn')), {
      ownerId: uid,
      entryType: 'procurement',
      referenceCode: procurement.code,
      debitAccount: '1200 Inventory (Persediaan Kopi)',
      creditAccount: unpaid > 0 ? '2010 Accounts Payable (Hutang Supplier)' : '1020 Bank BCA / QRIS Operasional',
      category: 'Procurement / Pembelian Stok',
      description: `Penerimaan stok ${procurement.code} — ${procurement.supplierName}`,
      amount: procurement.totalCost,
      paymentMethod: unpaid > 0 ? 'Tempo' : 'Transfer Bank',
      recordedBy: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const invAcc = accounts.find((a) => a.code === '1200');
    if (invAcc) {
      batch.update(doc(db, 'accounts', invAcc.id), { balance: invAcc.balance + procurement.totalCost, updatedAt: serverTimestamp() });
    }

    try {
      await batch.commit();
      await logAudit('TERIMA_PO', 'Pembelian', procurement.code, `Stok diterima dari ${procurement.supplierName}`);
      await refreshBackoffice();
      notify(`Stok PO ${procurement.code} telah masuk ke inventori!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `procurements/${procurement.id}`);
    }
  };

  const payProcurement = async (procurement: Procurement, amount: number) => {
    if (!uid || amount <= 0) return;
    const newPaid = Math.min(procurement.totalCost, procurement.paidAmount + amount);
    const actualPay = newPaid - procurement.paidAmount;
    const paymentStatus = newPaid >= procurement.totalCost ? 'paid' : 'partial';
    const supplier = suppliers.find((s) => s.id === procurement.supplierId);

    const batch = writeBatch(db);
    batch.update(doc(db, 'procurements', procurement.id), {
      paidAmount: newPaid,
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
    if (supplier) {
      batch.update(doc(db, 'suppliers', supplier.id), {
        payableBalance: Math.max(0, supplier.payableBalance - actualPay),
        updatedAt: serverTimestamp(),
      });
    }
    const apAcc = accounts.find((a) => a.code === '2010');
    if (apAcc) {
      batch.update(doc(db, 'accounts', apAcc.id), { balance: Math.max(0, apAcc.balance - actualPay), updatedAt: serverTimestamp() });
    }
    const bankAcc = accounts.find((a) => a.code === '1020');
    if (bankAcc) {
      batch.update(doc(db, 'accounts', bankAcc.id), { balance: bankAcc.balance - actualPay, updatedAt: serverTimestamp() });
    }
    batch.set(doc(db, 'expenses', genId('jrn')), {
      ownerId: uid,
      entryType: 'debt_payment',
      referenceCode: procurement.code,
      debitAccount: '2010 Accounts Payable (Hutang Supplier)',
      creditAccount: '1020 Bank BCA / QRIS Operasional',
      category: 'Pelunasan Hutang Supplier',
      description: `Pembayaran PO ${procurement.code} ke ${procurement.supplierName}`,
      amount: actualPay,
      paymentMethod: 'Transfer Bank',
      recordedBy: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      await logAudit('BAYAR_PO', 'Pembelian', procurement.code, `Pembayaran Rp${actualPay.toLocaleString('id-ID')}`);
      await refreshBackoffice();
      notify(`Pembayaran PO ${procurement.code} dicatat.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `procurements/${procurement.id}`);
    }
  };

  const cancelProcurement = async (procurement: Procurement) => {
    try {
      await updateDoc(doc(db, 'procurements', procurement.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      await logAudit('BATAL_PO', 'Pembelian', procurement.code, 'PO dibatalkan');
      await refreshBackoffice();
      notify(`PO ${procurement.code} dibatalkan.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `procurements/${procurement.id}`);
    }
  };

  const saveCustomer = async (data: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('cus');
    const payload = {
      name: clampStr(data.name, 120),
      group: data.group,
      phone: clampStr(data.phone, 32),
      address: clampStr(data.address, 240),
      district: clampStr(data.district, 60),
      points: Math.max(0, Number(data.points) || 0),
      walletBalance: Math.max(0, Number(data.walletBalance) || 0),
      totalSpent: Math.max(0, Number(data.totalSpent) || 0),
      debtBalance: Math.max(0, Number(data.debtBalance) || 0),
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'customers', id), payload);
      } else {
        await setDoc(doc(db, 'customers', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }
      notify('Data pelanggan disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
    }
  };

  const deleteCustomer = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'customers', id));
      notify('Pelanggan dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
    }
  };

  const adjustCustomerWallet = async (customer: Customer, deltaWallet: number, deltaPoints: number, note: string) => {
    try {
      await updateDoc(doc(db, 'customers', customer.id), {
        walletBalance: Math.max(0, customer.walletBalance + deltaWallet),
        points: Math.max(0, customer.points + deltaPoints),
        updatedAt: serverTimestamp(),
      });
      await logAudit('UBAH_WALLET_POIN', 'Pelanggan', customer.name, `${note} (Wallet ${deltaWallet >= 0 ? '+' : ''}${deltaWallet}, Poin ${deltaPoints >= 0 ? '+' : ''}${deltaPoints})`);
      notify(`Deposit & poin ${customer.name} diperbarui.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customers/${customer.id}`);
    }
  };

  const saveCoupon = async (data: Omit<Coupon, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('cpn');
    const payload = {
      code: clampStr(data.code.toUpperCase(), 32),
      name: clampStr(data.name, 100),
      discountType: data.discountType,
      value: Math.max(0, Number(data.value) || 0),
      minPurchase: Math.max(0, Number(data.minPurchase) || 0),
      maxDiscount: Math.max(0, Number(data.maxDiscount) || 0),
      usageCount: Math.max(0, Number(data.usageCount) || 0),
      maxUsage: Math.max(0, Number(data.maxUsage) || 100),
      active: Boolean(data.active),
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'coupons', id), payload);
      } else {
        await setDoc(doc(db, 'coupons', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }
      await refreshBackoffice();
      notify('Kupon promo disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coupons/${id}`);
    }
  };

  const deleteCoupon = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'coupons', id));
      await refreshBackoffice();
      notify('Kupon dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `coupons/${id}`);
    }
  };

  const checkoutOrder = async (input: CheckoutInput): Promise<Order | null> => {
    if (!uid || input.items.length === 0) return null;

    const orderId = input.resumeOrderId || genId('ord');
    const existingHeld = input.resumeOrderId ? orders.find((o) => o.id === input.resumeOrderId) : null;
    const code = existingHeld ? existingHeld.code : genInvoiceCode('INV-PRG');

    const orderItems = input.items.slice(0, 30).map((ci) => ({
      productId: ci.product.id,
      sku: ci.product.sku,
      name: ci.product.name,
      unitSymbol: ci.product.unitSymbol,
      quantity: ci.quantity,
      unitPrice: ci.unitPrice,
      purchasePrice: ci.product.purchasePrice,
      discount: ci.discount,
      taxRate: ci.product.taxRate,
      subtotal: Math.max(0, ci.unitPrice * ci.quantity - ci.discount),
    }));

    const cogsTotal = orderItems.reduce((s, it) => s + it.purchasePrice * it.quantity, 0);
    const nowIso = new Date().toISOString();
    const payments: OrderPayment[] = input.holdOnly
      ? []
      : input.payments
          .filter((p) => p.amount > 0)
          .slice(0, 5)
          .map((p) => ({
            method: p.method,
            amount: Math.round(p.amount),
            note: clampStr(p.note || '', 120),
            paidAt: nowIso,
          }));

    const totalTendered = payments.reduce((s, p) => s + p.amount, 0);
    const nonDebtPaid = payments
      .filter((p) => p.method !== 'Tempo / Piutang')
      .reduce((s, p) => s + p.amount, 0);

    const effectivePaid = input.holdOnly ? 0 : Math.min(input.grandTotal, nonDebtPaid);
    const changeAmount = input.holdOnly ? 0 : Math.max(0, nonDebtPaid - input.grandTotal);
    const dueAmount = input.holdOnly ? input.grandTotal : Math.max(0, input.grandTotal - effectivePaid);
    const paymentStatus: PaymentStatus = input.holdOnly
      ? 'unpaid'
      : dueAmount <= 0
      ? 'paid'
      : effectivePaid > 0
      ? 'partial'
      : 'unpaid';
    const status: OrderStatus = input.holdOnly ? 'hold' : 'completed';

    const orderPayload = {
      ownerId: uid,
      code,
      orderType: input.orderType,
      status,
      paymentStatus,
      customerId: input.customer?.id || '',
      customerName: clampStr(input.customer?.name || 'Pelanggan Umum', 120),
      customerGroup: input.customerGroup,
      items: orderItems,
      subtotal: Math.round(input.subtotal),
      itemDiscountTotal: Math.round(input.itemDiscountTotal),
      orderDiscount: Math.round(input.orderDiscount),
      couponCode: clampStr(input.coupon?.code || '', 32),
      couponDiscount: Math.round(input.couponDiscount),
      taxAmount: Math.round(input.taxAmount),
      shippingFee: Math.round(input.shippingFee),
      grandTotal: Math.round(input.grandTotal),
      cogsTotal: Math.round(cogsTotal),
      paidAmount: Math.round(effectivePaid),
      changeAmount: Math.round(changeAmount),
      dueAmount: Math.round(dueAmount),
      refundedAmount: 0,
      payments,
      registerId: openRegisterDoc?.id || '',
      cashierName: actorName,
      deliveryAddress: clampStr(input.deliveryAddress || input.customer?.address || '', 240),
      note: clampStr(input.note || (totalTendered > input.grandTotal ? `Bayar Rp${totalTendered.toLocaleString('id-ID')}` : ''), 240),
    };

    const batch = writeBatch(db);

    if (existingHeld) {
      batch.update(doc(db, 'orders', orderId), {
        status: orderPayload.status,
        paymentStatus: orderPayload.paymentStatus,
        paidAmount: orderPayload.paidAmount,
        changeAmount: orderPayload.changeAmount,
        dueAmount: orderPayload.dueAmount,
        payments: orderPayload.payments,
        registerId: orderPayload.registerId,
        note: orderPayload.note,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'orders', orderId), {
        ...orderPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (!input.holdOnly) {
      // 1. Update stock & record stock movements
      orderItems.forEach((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const nextStock = Math.max(0, prod.stock - item.quantity);
          batch.update(doc(db, 'products', prod.id), {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'stockMovements', genId('smv')), {
            ownerId: uid,
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'sale',
            quantityChange: -item.quantity,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: prod.purchasePrice,
            note: `Penjualan POS ${code}`,
            referenceCode: code,
            performedBy: actorName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      // 2. Update coupon usage
      if (input.coupon) {
        batch.update(doc(db, 'coupons', input.coupon.id), {
          usageCount: input.coupon.usageCount + 1,
          updatedAt: serverTimestamp(),
        });
      }

      // 3. Update customer loyalty points, wallet, totalSpent & debtBalance
      if (input.customer) {
        const pointsDivisor = Math.max(1000, settings?.pointsPerRupiah || 10000);
        const earnedPoints = Math.floor(orderPayload.grandTotal / pointsDivisor);
        const walletUsed = payments
          .filter((p) => p.method === 'Deposit Wallet')
          .reduce((s, p) => s + p.amount, 0);
        batch.update(doc(db, 'customers', input.customer.id), {
          points: input.customer.points + earnedPoints,
          walletBalance: Math.max(0, input.customer.walletBalance - walletUsed),
          totalSpent: input.customer.totalSpent + orderPayload.grandTotal,
          debtBalance: input.customer.debtBalance + orderPayload.dueAmount,
          updatedAt: serverTimestamp(),
        });
      }

      // 4. Update Open Cash Register
      if (openRegisterDoc) {
        const cashReceived = Math.max(
          0,
          payments.filter((p) => p.method === 'Tunai').reduce((s, p) => s + p.amount, 0) - changeAmount
        );
        const nonCashReceived = payments
          .filter((p) => p.method !== 'Tunai' && p.method !== 'Tempo / Piutang')
          .reduce((s, p) => s + p.amount, 0);
        const nextCashSales = openRegisterDoc.cashSales + cashReceived;
        const nextNonCashSales = openRegisterDoc.nonCashSales + nonCashReceived;
        const nextExpected =
          openRegisterDoc.openingBalance + nextCashSales + openRegisterDoc.cashIn - openRegisterDoc.cashOut;
        const nextMovements = [
          ...openRegisterDoc.movements,
          ...(cashReceived > 0
            ? [{ id: genId('rm'), type: 'sale_cash' as const, amount: cashReceived, note: `Penjualan ${code} (Tunai)`, timestamp: nowIso }]
            : []),
          ...(nonCashReceived > 0
            ? [{ id: genId('rm'), type: 'sale_noncash' as const, amount: nonCashReceived, note: `Penjualan ${code} (Non-Tunai)`, timestamp: nowIso }]
            : []),
        ].slice(-30);

        batch.update(doc(db, 'registers', openRegisterDoc.id), {
          cashSales: nextCashSales,
          nonCashSales: nextNonCashSales,
          expectedBalance: nextExpected,
          movements: nextMovements,
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Accounting Journal & COA Balance Update
      const cashReceived = Math.max(
        0,
        payments.filter((p) => p.method === 'Tunai').reduce((s, p) => s + p.amount, 0) - changeAmount
      );
      const nonCashReceived = payments
        .filter((p) => p.method !== 'Tunai' && p.method !== 'Tempo / Piutang')
        .reduce((s, p) => s + p.amount, 0);

      batch.set(doc(db, 'expenses', genId('jrn')), {
        ownerId: uid,
        entryType: 'sales_revenue',
        referenceCode: code,
        debitAccount: dueAmount > 0 ? '1100 Accounts Receivable (Piutang)' : cashReceived >= nonCashReceived ? '1010 Cash on Hand (Kas Prigen)' : '1020 Bank BCA / QRIS Operasional',
        creditAccount: '4010 Sales Revenue (Penjualan Kopi)',
        category: 'Sales Revenue',
        description: `Penjualan ${code} — ${orderPayload.customerName} (${orderItems.length} item)`,
        amount: orderPayload.grandTotal,
        paymentMethod: payments.map((p) => p.method).join(' + ') || 'Tempo',
        recordedBy: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const accCash = accounts.find((a) => a.code === '1010');
      if (accCash && cashReceived > 0) {
        batch.update(doc(db, 'accounts', accCash.id), { balance: accCash.balance + cashReceived, updatedAt: serverTimestamp() });
      }
      const accBank = accounts.find((a) => a.code === '1020');
      if (accBank && nonCashReceived > 0) {
        batch.update(doc(db, 'accounts', accBank.id), { balance: accBank.balance + nonCashReceived, updatedAt: serverTimestamp() });
      }
      const accAr = accounts.find((a) => a.code === '1100');
      if (accAr && dueAmount > 0) {
        batch.update(doc(db, 'accounts', accAr.id), { balance: accAr.balance + dueAmount, updatedAt: serverTimestamp() });
      }
      const accInv = accounts.find((a) => a.code === '1200');
      if (accInv && cogsTotal > 0) {
        batch.update(doc(db, 'accounts', accInv.id), { balance: Math.max(0, accInv.balance - cogsTotal), updatedAt: serverTimestamp() });
      }
      const accRev = accounts.find((a) => a.code === '4010');
      if (accRev) {
        batch.update(doc(db, 'accounts', accRev.id), { balance: accRev.balance + orderPayload.grandTotal, updatedAt: serverTimestamp() });
      }
      const accCogs = accounts.find((a) => a.code === '5010');
      if (accCogs && cogsTotal > 0) {
        batch.update(doc(db, 'accounts', accCogs.id), { balance: accCogs.balance + cogsTotal, updatedAt: serverTimestamp() });
      }
      const accTax = accounts.find((a) => a.code === '2100');
      if (accTax && orderPayload.taxAmount > 0) {
        batch.update(doc(db, 'accounts', accTax.id), { balance: accTax.balance + orderPayload.taxAmount, updatedAt: serverTimestamp() });
      }
    }

    try {
      await batch.commit();
      await logAudit(
        input.holdOnly ? 'HOLD_ORDER' : 'CHECKOUT_POS',
        'Kasir POS',
        code,
        `${input.holdOnly ? 'Ditahan' : 'Transaksi selesai'} senilai Rp${orderPayload.grandTotal.toLocaleString('id-ID')} (${orderPayload.customerName})`
      );
      await refreshBackoffice();
      const createdOrder: Order = { id: orderId, ...orderPayload, createdAt: new Date(), updatedAt: new Date() };
      if (input.holdOnly) {
        notify(`Pesanan ${code} disimpan ke daftar Hold.`);
      } else {
        notify(`Transaksi ${code} berhasil diproses!`);
        if (!input.suppressReceiptModal) {
          setReceiptOrder(createdOrder);
        }
      }
      return createdOrder;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
    }
  };

  const recordOrderPayment = async (order: Order, method: PaymentMethod, amount: number, note: string) => {
    if (!uid || amount <= 0) return;
    const pay = Math.min(order.dueAmount, Math.round(amount));
    const newPaid = order.paidAmount + pay;
    const newDue = Math.max(0, order.grandTotal - newPaid);
    const paymentStatus = newDue <= 0 ? 'paid' : 'partial';
    const nextPayments: OrderPayment[] = [
      ...order.payments,
      { method, amount: pay, note: clampStr(note || 'Pelunasan piutang', 120), paidAt: new Date().toISOString() },
    ].slice(-5);

    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      paidAmount: newPaid,
      dueAmount: newDue,
      paymentStatus,
      payments: nextPayments,
      updatedAt: serverTimestamp(),
    });

    if (order.customerId) {
      const cust = customers.find((c) => c.id === order.customerId);
      if (cust) {
        batch.update(doc(db, 'customers', cust.id), {
          debtBalance: Math.max(0, cust.debtBalance - pay),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (openRegisterDoc && method === 'Tunai') {
      const nextCash = openRegisterDoc.cashSales + pay;
      batch.update(doc(db, 'registers', openRegisterDoc.id), {
        cashSales: nextCash,
        expectedBalance: openRegisterDoc.openingBalance + nextCash + openRegisterDoc.cashIn - openRegisterDoc.cashOut,
        movements: [
          ...openRegisterDoc.movements,
          { id: genId('rm'), type: 'sale_cash', amount: pay, note: `Pelunasan ${order.code}`, timestamp: new Date().toISOString() },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'expenses', genId('jrn')), {
      ownerId: uid,
      entryType: 'debt_payment',
      referenceCode: order.code,
      debitAccount: method === 'Tunai' ? '1010 Cash on Hand (Kas Prigen)' : '1020 Bank BCA / QRIS Operasional',
      creditAccount: '1100 Accounts Receivable (Piutang)',
      category: 'Pelunasan Piutang Pelanggan',
      description: `Cicilan/Pelunasan ${order.code} — ${order.customerName}`,
      amount: pay,
      paymentMethod: method,
      recordedBy: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const accAr = accounts.find((a) => a.code === '1100');
    if (accAr) {
      batch.update(doc(db, 'accounts', accAr.id), { balance: Math.max(0, accAr.balance - pay), updatedAt: serverTimestamp() });
    }
    const accTarget = accounts.find((a) => a.code === (method === 'Tunai' ? '1010' : '1020'));
    if (accTarget) {
      batch.update(doc(db, 'accounts', accTarget.id), { balance: accTarget.balance + pay, updatedAt: serverTimestamp() });
    }

    try {
      await batch.commit();
      await logAudit('PELUNASAN_PIUTANG', 'Pesanan', order.code, `Terima Rp${pay.toLocaleString('id-ID')} (${method})`);
      await refreshBackoffice();
      notify(`Pembayaran piutang ${order.code} dicatat.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const refundOrder = async (order: Order, refundAmount: number, restock: boolean, reason: string) => {
    if (!uid || refundAmount <= 0) return;
    const totalRefund = Math.min(order.grandTotal, order.refundedAmount + Math.round(refundAmount));
    const isFull = totalRefund >= order.grandTotal;
    const batch = writeBatch(db);

    batch.update(doc(db, 'orders', order.id), {
      status: isFull ? 'refunded' : 'partial_refund',
      refundedAmount: totalRefund,
      note: clampStr(`${order.note ? order.note + ' | ' : ''}Refund: ${reason}`, 240),
      updatedAt: serverTimestamp(),
    });

    if (restock && isFull) {
      order.items.forEach((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const nextStock = prod.stock + item.quantity;
          batch.update(doc(db, 'products', prod.id), { stock: nextStock, updatedAt: serverTimestamp() });
          batch.set(doc(db, 'stockMovements', genId('smv')), {
            ownerId: uid,
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'refund',
            quantityChange: item.quantity,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: prod.purchasePrice,
            note: `Retur/Refund ${order.code}: ${reason}`,
            referenceCode: order.code,
            performedBy: actorName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }

    try {
      await batch.commit();
      await logAudit('REFUND_ORDER', 'Pesanan', order.code, `Refund Rp${refundAmount.toLocaleString('id-ID')} (${restock ? 'Stok dikembalikan' : 'Tanpa retur stok'})`);
      await refreshBackoffice();
      notify(`Refund untuk ${order.code} telah diproses.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const deleteHeldOrder = async (order: Order) => {
    try {
      await deleteDoc(doc(db, 'orders', order.id));
      notify(`Pesanan Hold ${order.code} dihapus.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `orders/${order.id}`);
    }
  };

  const openCashRegister = async (input: { name: string; branch: string; openingBalance: number; note: string }) => {
    if (!uid) return;
    const id = genId('reg');
    try {
      await setDoc(doc(db, 'registers', id), {
        ownerId: uid,
        name: clampStr(input.name, 80),
        branch: clampStr(input.branch, 60),
        status: 'open',
        cashierName: actorName,
        openingBalance: Math.max(0, Math.round(input.openingBalance)),
        cashSales: 0,
        nonCashSales: 0,
        cashIn: 0,
        cashOut: 0,
        expectedBalance: Math.max(0, Math.round(input.openingBalance)),
        closingBalance: 0,
        discrepancy: 0,
        note: clampStr(input.note, 240),
        movements: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('BUKA_SHIFT_KASIR', 'Cash Register', input.name, `Modal awal Rp${input.openingBalance.toLocaleString('id-ID')}`);
      notify(`Shift kasir "${input.name}" resmi dibuka.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `registers/${id}`);
    }
  };

  const recordRegisterCashMove = async (
    register: CashRegister,
    type: 'cash_in' | 'cash_out',
    amount: number,
    note: string
  ) => {
    if (amount <= 0 || register.status !== 'open') return;
    const val = Math.round(amount);
    const nextCashIn = register.cashIn + (type === 'cash_in' ? val : 0);
    const nextCashOut = register.cashOut + (type === 'cash_out' ? val : 0);
    const nextExpected = register.openingBalance + register.cashSales + nextCashIn - nextCashOut;
    const nextMovements = [
      ...register.movements,
      { id: genId('rm'), type, amount: val, note: clampStr(note, 140), timestamp: new Date().toISOString() },
    ].slice(-30);

    try {
      await updateDoc(doc(db, 'registers', register.id), {
        cashIn: nextCashIn,
        cashOut: nextCashOut,
        expectedBalance: nextExpected,
        movements: nextMovements,
        updatedAt: serverTimestamp(),
      });
      await logAudit(type === 'cash_in' ? 'CASH_IN' : 'CASH_OUT', 'Cash Register', register.name, `Rp${val.toLocaleString('id-ID')} — ${note}`);
      notify(`${type === 'cash_in' ? 'Kas Masuk' : 'Kas Keluar'} berhasil dicatat.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registers/${register.id}`);
    }
  };

  const closeCashRegister = async (register: CashRegister, closingBalance: number, note: string) => {
    const actual = Math.max(0, Math.round(closingBalance));
    const expected = register.openingBalance + register.cashSales + register.cashIn - register.cashOut;
    const discrepancy = actual - expected;
    try {
      await updateDoc(doc(db, 'registers', register.id), {
        status: 'closed',
        expectedBalance: expected,
        closingBalance: actual,
        discrepancy,
        note: clampStr(note || register.note, 240),
        updatedAt: serverTimestamp(),
      });
      await logAudit('TUTUP_SHIFT_KASIR', 'Cash Register', register.name, `Saldo fisik Rp${actual.toLocaleString('id-ID')} (Selisih Rp${discrepancy.toLocaleString('id-ID')})`);
      notify(`Shift "${register.name}" berhasil ditutup & direkonsiliasi.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registers/${register.id}`);
    }
  };

  const saveTaxRule = async (data: Omit<TaxRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('tax');
    const payload = {
      name: clampStr(data.name, 80),
      rate: Math.min(100, Math.max(0, Number(data.rate) || 0)),
      taxType: data.taxType,
      active: Boolean(data.active),
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'taxes', id), payload);
      } else {
        await setDoc(doc(db, 'taxes', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }
      await refreshBackoffice();
      notify('Aturan pajak disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `taxes/${id}`);
    }
  };

  const deleteTaxRule = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'taxes', id));
      await refreshBackoffice();
      notify('Aturan pajak dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `taxes/${id}`);
    }
  };

  const saveAccount = async (data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid) return;
    const id = data.id || genId('acc');
    const payload = {
      code: clampStr(data.code, 20),
      name: clampStr(data.name, 100),
      accountType: data.accountType,
      balance: Number(data.balance) || 0,
      updatedAt: serverTimestamp(),
    };
    try {
      if (data.id) {
        await updateDoc(doc(db, 'accounts', id), payload);
      } else {
        await setDoc(doc(db, 'accounts', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }
      await refreshBackoffice();
      notify('Akun COA disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `accounts/${id}`);
    }
  };

  const deleteAccount = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'accounts', id));
      await refreshBackoffice();
      notify('Akun COA dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `accounts/${id}`);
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
    if (!uid || input.amount <= 0) return;
    const id = genId('exp');
    const refCode = genInvoiceCode('EXP');
    const val = Math.round(input.amount);
    const batch = writeBatch(db);

    batch.set(doc(db, 'expenses', id), {
      ownerId: uid,
      entryType: 'expense',
      referenceCode: refCode,
      debitAccount: clampStr(input.debitAccount, 80),
      creditAccount: clampStr(input.creditAccount, 80),
      category: clampStr(input.category, 80),
      description: clampStr(input.description, 240),
      amount: val,
      paymentMethod: clampStr(input.paymentMethod, 40),
      recordedBy: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const debitAcc = accounts.find((a) => input.debitAccount.startsWith(a.code));
    if (debitAcc) {
      batch.update(doc(db, 'accounts', debitAcc.id), { balance: debitAcc.balance + val, updatedAt: serverTimestamp() });
    }
    const creditAcc = accounts.find((a) => input.creditAccount.startsWith(a.code));
    if (creditAcc) {
      batch.update(doc(db, 'accounts', creditAcc.id), { balance: creditAcc.balance - val, updatedAt: serverTimestamp() });
    }

    try {
      await batch.commit();
      await logAudit('CATAT_EXPENSE', 'Akuntansi', refCode, `${input.category} senilai Rp${val.toLocaleString('id-ID')}`);
      await refreshBackoffice();
      notify(`Pengeluaran ${refCode} berhasil dicatat ke Jurnal.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
    }
  };

  const saveStaff = async (data: Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    if (!uid || !isWorkspaceOwner) {
      notify('Hanya pemilik usaha yang dapat mengelola akun staf.', 'error');
      return;
    }
    const id = data.id || genId('stf');
    const normalizedEmail = clampStr(data.email.trim().toLowerCase(), 120);
    const payload = {
      name: clampStr(data.name, 100),
      email: normalizedEmail,
      role: data.role,
      branch: clampStr(data.branch, 60),
      active: Boolean(data.active),
      permissions: data.permissions.slice(0, 15),
      updatedAt: serverTimestamp(),
    };
    const isValidEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(normalizedEmail);
    try {
      if (data.id) {
        await updateDoc(doc(db, 'staff', id), payload);
      } else {
        await setDoc(doc(db, 'staff', id), { ownerId: uid, ...payload, createdAt: serverTimestamp() });
      }

      if (isValidEmail && normalizedEmail !== user?.email?.toLowerCase()) {
        const linkRef = doc(db, 'staffLinks', normalizedEmail);
        const existingLink = await getDoc(linkRef);
        if (existingLink.exists()) {
          await updateDoc(linkRef, {
            name: payload.name,
            role: payload.role,
            branch: payload.branch,
            active: payload.active,
            permissions: payload.permissions,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(linkRef, {
            ownerId: uid,
            ...payload,
            createdAt: serverTimestamp(),
          });
        }
      }

      await logAudit('KELOLA_STAF', 'Pengguna', payload.name, `Role: ${payload.role} (${payload.branch})`);
      await refreshBackoffice();
      notify('Data pengguna & hak akses RBAC disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff/${id}`);
    }
  };

  const deleteStaff = async (id: string) => {
    if (!isWorkspaceOwner) {
      notify('Hanya pemilik usaha yang dapat menghapus staf.', 'error');
      return;
    }
    const target = staff.find((s) => s.id === id);
    try {
      await deleteDoc(doc(db, 'staff', id));
      if (target?.email) {
        const emailLower = target.email.trim().toLowerCase();
        if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(emailLower)) {
          try {
            await deleteDoc(doc(db, 'staffLinks', emailLower));
          } catch {
            // Ignore if staffLink doc did not exist
          }
        }
      }
      await refreshBackoffice();
      notify('Pengguna dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staff/${id}`);
    }
  };

  const recordSalesVisit = async (input: SalesVisitInput) => {
    if (!uid) return;
    const visitId = genId('vis');
    const payload = {
      ownerId: uid,
      customerId: input.customer.id,
      customerName: clampStr(input.customer.name, 120),
      district: clampStr(input.customer.district || 'Pasuruan', 60),
      salesName: actorName,
      visitStatus: input.visitStatus,
      orderCode: clampStr(input.orderCode || '', 64),
      collectedAmount: Math.max(0, Math.round(input.collectedAmount || 0)),
      note: clampStr(input.note || '', 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'salesVisits', visitId), payload);
      await logAudit(
        'KUNJUNGAN_SALES',
        'Sales Canvas',
        payload.customerName,
        `Status: ${payload.visitStatus}${payload.orderCode ? ` (${payload.orderCode})` : ''}`
      );
      if (input.visitStatus === 'visited') {
        notify(`Check-in kunjungan ke ${payload.customerName} tercatat.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `salesVisits/${visitId}`);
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
        staffProfile,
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
        signInWithGoogle,
        logout,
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
