export type NavSection =
  | 'dashboard'
  | 'pos'
  | 'sales'
  | 'orders'
  | 'inventory'
  | 'procurement'
  | 'customers'
  | 'register'
  | 'accounting'
  | 'reports'
  | 'settings';

export type CustomerGroup = 'umum' | 'warkop' | 'reseller' | 'kafe';
export type OrderType = 'pickup' | 'delivery' | 'wholesale';
export type OrderStatus = 'completed' | 'hold' | 'refunded' | 'partial_refund';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer BCA' | 'Transfer BRI' | 'Deposit Wallet' | 'Tempo / Piutang';
export type MovementType = 'sale' | 'procurement' | 'adjustment_add' | 'adjustment_sub' | 'damaged' | 'refund';
export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense';
export type StaffRole = 'admin' | 'manager' | 'cashier' | 'warehouse' | 'sales';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: StaffRole;
  branch: string;
  permissions: string[];
  active: boolean;
  isOwner: boolean;
}

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, NavSection[]> = {
  admin: [
    'dashboard',
    'pos',
    'sales',
    'orders',
    'inventory',
    'procurement',
    'customers',
    'register',
    'accounting',
    'reports',
    'settings',
  ],
  manager: ['dashboard', 'pos', 'sales', 'orders', 'inventory', 'procurement', 'customers', 'register', 'reports'],
  cashier: ['pos', 'orders', 'customers', 'register'],
  warehouse: ['inventory', 'procurement'],
  sales: ['sales', 'customers', 'orders'],
};

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Admin / Pemilik',
  manager: 'Manajer Toko',
  cashier: 'Kasir POS',
  warehouse: 'Staf Gudang',
  sales: 'Sales Lapangan',
};

export interface BaseDoc {
  id: string;
  ownerId: string;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
}

export interface StoreSettings extends BaseDoc {
  storeName: string;
  tagline: string;
  address: string;
  phone: string;
  npwp: string;
  receiptFooter: string;
  currency: 'IDR';
  defaultTaxRate: number;
  taxMode: 'exclusive' | 'inclusive';
  pointsPerRupiah: number;
  demoSeeded: boolean;
}

export interface Category extends BaseDoc {
  name: string;
  description: string;
}

export interface Unit extends BaseDoc {
  name: string;
  symbol: string;
  groupName: string;
  baseGrams: number;
}

export interface Product extends BaseDoc {
  sku: string;
  barcode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unitId: string;
  unitSymbol: string;
  productType: 'single' | 'bundle';
  roastLevel: string;
  origin: string;
  purchasePrice: number;
  retailPrice: number;
  wholesalePrice: number;
  resellerPrice: number;
  stock: number;
  minStock: number;
  taxRate: number;
  imageUrl: string;
  isQuickProduct: boolean;
  bundleNote: string;
  active: boolean;
}

export interface StockMovement extends BaseDoc {
  productId: string;
  productName: string;
  movementType: MovementType;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  note: string;
  referenceCode: string;
  performedBy: string;
}

export interface Supplier extends BaseDoc {
  name: string;
  contactPerson: string;
  phone: string;
  address: string;
  region: string;
  totalPurchased: number;
  payableBalance: number;
}

export interface ProcurementItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  subtotal: number;
}

export interface Procurement extends BaseDoc {
  code: string;
  supplierId: string;
  supplierName: string;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  paymentStatus: PaymentStatus;
  items: ProcurementItem[];
  totalCost: number;
  paidAmount: number;
  note: string;
}

export interface Customer extends BaseDoc {
  name: string;
  group: CustomerGroup;
  phone: string;
  address: string;
  district: string;
  storePhotoUrl?: string;
  mapsUrl?: string;
  latitude?: number | null;
  longitude?: number | null;
  locationUpdatedAt?: string;
  locationUpdatedBy?: string;
  points: number;
  walletBalance: number;
  totalSpent: number;
  debtBalance: number;
}

export interface Coupon extends BaseDoc {
  code: string;
  name: string;
  discountType: 'percent' | 'fixed';
  value: number;
  minPurchase: number;
  maxDiscount: number;
  usageCount: number;
  maxUsage: number;
  active: boolean;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitSymbol: string;
  quantity: number;
  returnedQty?: number;
  unitPrice: number;
  purchasePrice: number;
  discount: number;
  taxRate: number;
  subtotal: number;
}

export interface OrderPayment {
  method: PaymentMethod;
  amount: number;
  note: string;
  paidAt: string;
}

export interface Order extends BaseDoc {
  code: string;
  orderType: OrderType;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  customerId: string;
  customerName: string;
  customerGroup: CustomerGroup;
  items: OrderItem[];
  subtotal: number;
  itemDiscountTotal: number;
  orderDiscount: number;
  couponCode: string;
  couponDiscount: number;
  taxAmount: number;
  shippingFee: number;
  grandTotal: number;
  cogsTotal: number;
  paidAmount: number;
  changeAmount: number;
  dueAmount: number;
  refundedAmount: number;
  payments: OrderPayment[];
  registerId: string;
  cashierName: string;
  deliveryAddress: string;
  note: string;
}

export interface RegisterMovement {
  id: string;
  type: 'cash_in' | 'cash_out' | 'sale_cash' | 'sale_noncash';
  amount: number;
  note: string;
  timestamp: string;
}

export interface CashRegister extends BaseDoc {
  name: string;
  branch: string;
  status: 'open' | 'closed';
  cashierName: string;
  openingBalance: number;
  cashSales: number;
  nonCashSales: number;
  cashIn: number;
  cashOut: number;
  expectedBalance: number;
  closingBalance: number;
  discrepancy: number;
  note: string;
  movements: RegisterMovement[];
}

export interface TaxRule extends BaseDoc {
  name: string;
  rate: number;
  taxType: 'exclusive' | 'inclusive';
  active: boolean;
}

export interface Account extends BaseDoc {
  code: string;
  name: string;
  accountType: AccountType;
  balance: number;
}

export interface JournalEntry extends BaseDoc {
  entryType: 'expense' | 'shrinkage' | 'sales_revenue' | 'procurement' | 'debt_payment' | 'cash_adjustment';
  referenceCode: string;
  debitAccount: string;
  creditAccount: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  recordedBy: string;
}

export interface StaffMember extends BaseDoc {
  name: string;
  username: string;
  email: string;
  role: StaffRole;
  branch: string;
  active: boolean;
  isOwner?: boolean;
  permissions: string[];
}

export interface AuditLog extends BaseDoc {
  action: string;
  module: string;
  targetName: string;
  details: string;
  actorName: string;
  actorRole: string;
}

export interface SalesVisit extends BaseDoc {
  customerId: string;
  customerName: string;
  district: string;
  salesName: string;
  visitStatus: 'visited' | 'ordered' | 'collected';
  orderCode: string;
  collectedAmount: number;
  note: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  discount: number;
}
