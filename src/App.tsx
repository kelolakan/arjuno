import { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Smartphone,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { PosProvider, usePos } from './context/PosContext';
import { COFFEE_IMAGES } from './data/seedPrigenData';
import { AccountingView } from './modules/AccountingView';
import { CashRegisterView } from './modules/CashRegisterView';
import { CustomersView } from './modules/CustomersView';
import { DashboardView } from './modules/DashboardView';
import { InventoryView } from './modules/InventoryView';
import { OrdersView } from './modules/OrdersView';
import { PosTerminalView } from './modules/PosTerminalView';
import { ProcurementView } from './modules/ProcurementView';
import { ReportsView } from './modules/ReportsView';
import { SalesCanvasView } from './modules/SalesCanvasView';
import { SettingsStaffView } from './modules/SettingsStaffView';
import { ROLE_LABELS, type NavSection, type StaffRole } from './types/pos';

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'Kasir POS', icon: ShoppingCart },
  { id: 'sales', label: 'Sales Canvas', icon: Smartphone },
  { id: 'orders', label: 'Pesanan', icon: ClipboardList },
  { id: 'inventory', label: 'Produk & Stok', icon: Package },
  { id: 'procurement', label: 'Pembelian (PO)', icon: Truck },
  { id: 'customers', label: 'Pelanggan & Kupon', icon: Users },
  { id: 'register', label: 'Cash Register', icon: Wallet },
  { id: 'accounting', label: 'Akuntansi & Pajak', icon: BookOpen },
  { id: 'reports', label: 'Laporan', icon: BarChart3 },
  { id: 'settings', label: 'Pengaturan & Staf', icon: Settings },
];

const PREVIEW_ROLES: { value: '' | StaffRole; label: string }[] = [
  { value: '', label: 'Admin / Pemilik (Penuh)' },
  { value: 'manager', label: 'Simulasi: Manajer Toko' },
  { value: 'cashier', label: 'Simulasi: Kasir POS' },
  { value: 'warehouse', label: 'Simulasi: Staf Gudang' },
  { value: 'sales', label: 'Simulasi: Sales Lapangan' },
];

function SignInScreen() {
  const { login, needsSetup, setupInitialAdmin } = usePos();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminName, setAdminName] = useState('');
  const [storeName, setStoreName] = useState('Kopi Rakyat Indonesia');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setErrorMsg('');
    if (needsSetup) {
      if (!adminName.trim()) {
        setErrorMsg('Nama lengkap pemilik / admin wajib diisi.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Password admin minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi password tidak cocok.');
        return;
      }
      setSubmitting(true);
      try {
        await setupInitialAdmin({
          name: adminName.trim(),
          username: username.trim().toLowerCase(),
          password,
          storeName: storeName.trim() || 'Kopi Rakyat Indonesia',
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun admin awal.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 grid grid-cols-1 lg:grid-cols-12">
      <div className="lg:col-span-6 flex flex-col justify-between p-8 sm:p-14 lg:p-16 bg-white border-r border-stone-200">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Coffee className="w-5 h-5 text-amber-700" />
            <span className="font-display text-lg font-bold tracking-tight text-stone-900">ArjunoPOS</span>
          </div>
          <PWAInstallButton variant="button" />
        </div>

        <div className="max-w-md w-full py-10 space-y-6">
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-amber-800">
              {needsSetup ? 'Inisialisasi Sistem Baru · Kopi Rakyat Indonesia' : 'Distributor & Roastery Kopi Bubuk'}
            </p>
            <h1
              className="font-display text-3xl sm:text-4xl font-bold text-stone-900 tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              {needsSetup ? 'Buat Akun Admin Pertama' : 'Sistem POS & Distribusi Kopi Bubuk Terpadu'}
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              {needsSetup
                ? 'Database belum memiliki akun pengguna. Buat akun Pemilik / Admin utama Anda di bawah ini — halaman setup ini otomatis terkunci permanen setelah selesai.'
                : 'Masuk menggunakan username dan password akun staf atau admin Anda.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {needsSetup && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="setup-store" className="block text-xs font-medium text-stone-700">
                    Nama Usaha
                  </label>
                  <input
                    id="setup-store"
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Kopi Rakyat Indonesia"
                    className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="setup-name" className="block text-xs font-medium text-stone-700">
                    Nama Lengkap Pemilik / Admin
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="cth: Ahmad Fauzi"
                    className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-username" className="block text-xs font-medium text-stone-700">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={needsSetup ? 'huruf kecil/angka, cth: owner.kopi' : 'Masukkan username Anda'}
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-stone-700">
                Password {needsSetup && <span className="text-stone-400 font-normal">(min. 8 karakter)</span>}
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                required
                minLength={needsSetup ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'Minimal 8 karakter' : 'Masukkan password'}
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
              />
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="setup-confirm-password" className="block text-xs font-medium text-stone-700">
                  Konfirmasi Password
                </label>
                <input
                  id="setup-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password admin"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus:border-amber-700"
                />
              </div>
            )}

            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-60 transition-colors"
            >
              {submitting
                ? needsSetup
                  ? 'Membuat akun admin...'
                  : 'Memeriksa akun...'
                : needsSetup
                  ? 'Buat Akun Admin & Mulai'
                  : 'Masuk ke ArjunoPOS'}
            </button>
          </form>
        </div>

        <p className="text-xs text-stone-500">
          ArjunoPOS · Kopi Rakyat Indonesia · Mata uang Rupiah (IDR)
        </p>
      </div>

      <div className="hidden lg:block lg:col-span-6 relative bg-stone-900 overflow-hidden">
        <img
          src={COFFEE_IMAGES.houseBlend}
          alt="Kemasan kopi bubuk distributor"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-stone-950/20 to-transparent flex items-end p-12">
          <div className="max-w-md space-y-2 text-white">
            <p className="font-display text-2xl font-bold leading-snug">
              Dari Roastery hingga Warkop &amp; Kafe Mitra.
            </p>
            <p className="text-sm text-stone-200">
              Cetak struk thermal 80mm, kirim nota WhatsApp langsung dari HP sales lapangan, dan kendalikan HPP setiap kemasan secara presisi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PosShell() {
  const {
    user,
    authReady,
    activeNav,
    setActiveNav,
    settings,
    logout,
    toast,
    openRegisterDoc,
    isWorkspaceOwner,
    effectiveRole,
    canAccess,
    previewRole,
    setPreviewRole,
  } = usePos();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <p className="text-sm text-stone-500">Memuat sistem ArjunoPOS...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => canAccess(item.id));
  const safeActiveNav: NavSection = canAccess(activeNav)
    ? activeNav
    : visibleNavItems[0]?.id || 'sales';

  const activeItem = visibleNavItems.find((n) => n.id === safeActiveNav) || NAV_ITEMS[0];
  const storeTitle = settings?.storeName || 'Kopi Rakyat Indonesia';

  const renderContent = () => {
    switch (safeActiveNav) {
      case 'dashboard':
        return <DashboardView />;
      case 'pos':
        return <PosTerminalView />;
      case 'sales':
        return <SalesCanvasView />;
      case 'orders':
        return <OrdersView />;
      case 'inventory':
        return <InventoryView />;
      case 'procurement':
        return <ProcurementView />;
      case 'customers':
        return <CustomersView />;
      case 'register':
        return <CashRegisterView />;
      case 'accounting':
        return <AccountingView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsStaffView />;
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-stone-900 text-stone-200 border-r border-stone-800 shrink-0 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <Coffee className="w-5 h-5 text-amber-500 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
              ArjunoPOS
            </span>
          </div>
          <p className="text-[11px] text-stone-400 mt-1 truncate">{storeTitle}</p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = safeActiveNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-700 text-white font-semibold'
                    : 'text-stone-300 hover:bg-stone-800 hover:text-white font-normal'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-stone-800 space-y-3">
          {isWorkspaceOwner && (
            <div className="space-y-1">
              <label className="block text-[10px] uppercase tracking-wider text-stone-400 font-medium">
                Pratinjau Hak Akses (RBAC)
              </label>
              <select
                value={previewRole || ''}
                onChange={(e) => setPreviewRole((e.target.value || null) as StaffRole | null)}
                className="w-full px-2.5 py-1.5 text-xs bg-stone-800 text-stone-100 border border-stone-700 rounded-lg focus:outline-none focus:border-amber-600"
              >
                {PREVIEW_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <PWAInstallButton variant="sidebar" />

          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{user.name || 'Admin Distributor'}</p>
            <p className="text-[11px] text-amber-400 truncate">{ROLE_LABELS[effectiveRole]}</p>
            <p className="text-[11px] text-stone-400 truncate">@{user.username}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-stone-300 bg-stone-800 hover:bg-stone-700 hover:text-white rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-stone-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-stone-900 text-stone-200 flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between">
              <div className="min-w-0">
                <span className="font-display text-base font-bold text-white block">ArjunoPOS</span>
                <span className="text-[11px] text-amber-400">{ROLE_LABELS[effectiveRole]}</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-stone-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = safeActiveNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors ${
                      active ? 'bg-amber-700 text-white font-semibold' : 'text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-stone-800 space-y-2.5">
              {isWorkspaceOwner && (
                <div className="space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-stone-400 font-medium">
                    Simulasi Role
                  </label>
                  <select
                    value={previewRole || ''}
                    onChange={(e) => {
                      setPreviewRole((e.target.value || null) as StaffRole | null);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-stone-800 text-stone-100 border border-stone-700 rounded-lg"
                  >
                    {PREVIEW_ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={logout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs text-stone-300 bg-stone-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="bg-white border-b border-stone-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-stone-600 hover:text-stone-900 rounded-lg"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-stone-400 hidden sm:inline whitespace-nowrap">{storeTitle}</span>
              <span className="text-stone-300 hidden sm:inline">/</span>
              <h1 className="font-display font-bold text-stone-900 truncate">{activeItem.label}</h1>
              {previewRole && (
                <button
                  type="button"
                  onClick={() => setPreviewRole(null)}
                  className="text-xs font-medium text-amber-800 hover:underline whitespace-nowrap shrink-0 ml-1"
                >
                  · Mode {ROLE_LABELS[previewRole]} (Reset)
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {safeActiveNav !== 'pos' && canAccess('pos') ? (
              <button
                type="button"
                onClick={() => setActiveNav('pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Buka Kasir POS
              </button>
            ) : safeActiveNav === 'pos' && canAccess('register') ? (
              <button
                type="button"
                onClick={() => setActiveNav('register')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-stone-100 text-stone-800 hover:bg-stone-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Wallet className="w-3.5 h-3.5" />
                {openRegisterDoc ? `Shift: ${openRegisterDoc.name}` : 'Buka Shift Kasir'}
              </button>
            ) : safeActiveNav !== 'sales' && canAccess('sales') ? (
              <button
                type="button"
                onClick={() => setActiveNav('sales')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Sales Canvas
              </button>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{renderContent()}</main>
      </div>

      {/* Global Toast */}
      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-5 right-5 z-50 px-4 py-3 rounded-lg text-xs font-medium shadow-md border ${
            toast.type === 'error'
              ? 'bg-red-900 text-white border-red-800'
              : toast.type === 'info'
              ? 'bg-stone-900 text-white border-stone-800'
              : 'bg-emerald-900 text-white border-emerald-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      <OfflineIndicator />
      <ReceiptModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PosProvider>
        <PosShell />
      </PosProvider>
    </ErrorBoundary>
  );
}
