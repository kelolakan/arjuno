import { useEffect, useState } from 'react';
import { Database, Plus, Trash2 } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { usePos } from '../context/PosContext';
import { formatDateTimeID } from '../utils/format';
import { ROLE_DEFAULT_PERMISSIONS, ROLE_LABELS, type StaffRole } from '../types/pos';

const ALL_MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'pos', label: 'Kasir POS' },
  { key: 'sales', label: 'Sales Canvas' },
  { key: 'orders', label: 'Pesanan & Refund' },
  { key: 'inventory', label: 'Produk & Stok' },
  { key: 'procurement', label: 'PO & Supplier' },
  { key: 'customers', label: 'Pelanggan & Kupon' },
  { key: 'register', label: 'Shift Kasir' },
  { key: 'accounting', label: 'Akuntansi & COA' },
  { key: 'reports', label: 'Laporan' },
  { key: 'settings', label: 'Pengaturan' },
];

const ROLE_DEFAULTS: Record<StaffRole, string[]> = ROLE_DEFAULT_PERMISSIONS;

export function SettingsStaffView() {
  const { settings, staff, auditLogs, saveSettings, saveStaff, deleteStaff, changePassword, loadDemoData, allowDemoSeed, seeding } = usePos();
  const [tab, setTab] = useState<'store' | 'staff' | 'audit'>('store');

  const [storeForm, setStoreForm] = useState({
    storeName: 'Kopi Rakyat Indonesia',
    tagline: 'Distributor & Roastery Kopi Bubuk Pasuruan',
    address: 'Jl. Raya Prigen - Pandaan No. 48, Kec. Prigen, Kab. Pasuruan',
    phone: '0812-3456-7890',
    npwp: '',
    receiptFooter: 'Terima kasih telah bermitra dengan kami.',
    defaultTaxRate: 11,
    taxMode: 'exclusive' as 'exclusive' | 'inclusive',
    pointsPerRupiah: 10000,
  });

  useEffect(() => {
    if (settings) {
      setStoreForm({
        storeName: settings.storeName,
        tagline: settings.tagline,
        address: settings.address,
        phone: settings.phone,
        npwp: settings.npwp,
        receiptFooter: settings.receiptFooter,
        defaultTaxRate: settings.defaultTaxRate,
        taxMode: settings.taxMode,
        pointsPerRupiah: settings.pointsPerRupiah,
      });
    }
  }, [settings]);

  // Change own password state
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  // Staff form state (create / edit)
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [stName, setStName] = useState('');
  const [stUsername, setStUsername] = useState('');
  const [stPassword, setStPassword] = useState('');
  const [stRole, setStRole] = useState<StaffRole>('cashier');
  const [stBranch, setStBranch] = useState('Prigen (Pusat)');
  const [stPerms, setStPerms] = useState<string[]>(ROLE_DEFAULTS.cashier);

  const resetStaffForm = () => {
    setEditingStaffId(null);
    setStName('');
    setStUsername('');
    setStPassword('');
    setStRole('cashier');
    setStBranch('Prigen (Pusat)');
    setStPerms(ROLE_DEFAULTS.cashier);
  };

  const togglePerm = (key: string) => {
    setStPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
          {(
            [
              ['store', 'Profil Toko & Struk'],
              ['staff', `Pengguna & RBAC (${staff.length})`],
              ['audit', `Audit Trail (${auditLogs.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === k ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {allowDemoSeed && !settings?.demoSeeded && (
          <button
            type="button"
            disabled={seeding}
            onClick={loadDemoData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Memuat...' : 'Muat Data Contoh Prigen'}
          </button>
        )}
      </div>

      {/* Store Settings */}
      {tab === 'store' && (
        <div className="space-y-4 max-w-2xl">
          <PWAInstallButton variant="card" />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveSettings(storeForm);
            }}
            className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 text-xs"
          >
            <h2 className="font-display text-base font-bold text-stone-900">Identitas Distributor & Konfigurasi Struk</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-stone-600 mb-1">Nama Usaha / Distributor</label>
                <input
                  type="text"
                  required
                  value={storeForm.storeName}
                  onChange={(e) => setStoreForm({ ...storeForm, storeName: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Tagline</label>
                <input
                  type="text"
                  value={storeForm.tagline}
                  onChange={(e) => setStoreForm({ ...storeForm, tagline: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-stone-600 mb-1">Alamat Gudang / Toko (Prigen / Pandaan)</label>
                <input
                  type="text"
                  value={storeForm.address}
                  onChange={(e) => setStoreForm({ ...storeForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Telepon / WhatsApp</label>
                <input
                  type="text"
                  value={storeForm.phone}
                  onChange={(e) => setStoreForm({ ...storeForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">NPWP Usaha (Opsional)</label>
                <input
                  type="text"
                  value={storeForm.npwp}
                  onChange={(e) => setStoreForm({ ...storeForm, npwp: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Tarif Pajak PPN Default (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={storeForm.defaultTaxRate}
                  onChange={(e) => setStoreForm({ ...storeForm, defaultTaxRate: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Mode Perhitungan Pajak</label>
                <select
                  value={storeForm.taxMode}
                  onChange={(e) => setStoreForm({ ...storeForm, taxMode: e.target.value as 'exclusive' | 'inclusive' })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  <option value="exclusive">Exclusive (Ditambahkan di atas harga)</option>
                  <option value="inclusive">Inclusive (Sudah termasuk di harga)</option>
                </select>
              </div>
              <div>
                <label className="block text-stone-600 mb-1">1 Poin Loyalti Setiap Belanja (Rp)</label>
                <input
                  type="number"
                  min={1000}
                  value={storeForm.pointsPerRupiah}
                  onChange={(e) => setStoreForm({ ...storeForm, pointsPerRupiah: Number(e.target.value) || 10000 })}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-stone-600 mb-1">Catatan Kaki Struk & Faktur</label>
                <textarea
                  rows={2}
                  value={storeForm.receiptFooter}
                  onChange={(e) => setStoreForm({ ...storeForm, receiptFooter: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <button type="submit" className="px-5 py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800">
              Simpan Pengaturan Toko
            </button>
          </form>
        </div>
      )}

      {/* Staff & RBAC */}
      {tab === 'staff' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!stName.trim() || !stUsername.trim()) return;
                const ok = await saveStaff({
                  ...(editingStaffId ? { id: editingStaffId } : {}),
                  name: stName,
                  username: stUsername,
                  ...(stPassword ? { password: stPassword } : {}),
                  role: stRole,
                  branch: stBranch,
                  active: true,
                  permissions: stPerms,
                });
                if (ok) resetStaffForm();
              }}
              className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-stone-900">
                  {editingStaffId ? 'Edit Pengguna / Reset Password' : 'Tambah Pengguna & Hak Akses'}
                </h3>
                {editingStaffId && (
                  <button type="button" onClick={resetStaffForm} className="text-[11px] text-amber-800 hover:underline">
                    Batal
                  </button>
                )}
              </div>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                Buat akun login lokal (username &amp; password) untuk kasir, staf gudang, atau sales lapangan tanpa perlu email Google.
              </p>
              <input
                type="text"
                name="staff-fullname"
                autoComplete="off"
                required
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                placeholder="Nama Lengkap Staf"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                name="staff-new-username"
                autoComplete="off"
                required
                value={stUsername}
                onChange={(e) => setStUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                placeholder="Username login staf (cth: kasir1, sales_rudi)"
                className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
              />
              <input
                type="password"
                name="staff-new-password"
                autoComplete="new-password"
                required={!editingStaffId}
                minLength={6}
                value={stPassword}
                onChange={(e) => setStPassword(e.target.value)}
                placeholder={editingStaffId ? 'Password baru (kosongkan jika tidak diubah)' : 'Password awal (min. 6 karakter)'}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={stRole}
                  onChange={(e) => {
                    const r = e.target.value as StaffRole;
                    setStRole(r);
                    setStPerms(ROLE_DEFAULTS[r]);
                    if (r === 'sales') setStBranch('Rute Prigen - Pandaan');
                  }}
                  className="w-full px-2.5 py-2 border border-stone-200 rounded-lg bg-white"
                >
                  <option value="admin">Admin / Pemilik</option>
                  <option value="manager">Manajer Toko</option>
                  <option value="cashier">Kasir POS</option>
                  <option value="warehouse">Staf Gudang</option>
                  <option value="sales">Sales Lapangan</option>
                </select>
                <input
                  type="text"
                  value={stBranch}
                  onChange={(e) => setStBranch(e.target.value)}
                  placeholder="Cabang / Area Rute"
                  className="w-full px-2.5 py-2 border border-stone-200 rounded-lg bg-white"
                />
              </div>
              <div className="space-y-1.5 pt-1">
                <p className="text-stone-500 font-medium">Izin Modul:</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_MODULES.map((m) => (
                    <label key={m.key} className="inline-flex items-center gap-1.5 text-stone-700">
                      <input
                        type="checkbox"
                        checked={stPerms.includes(m.key)}
                        onChange={() => togglePerm(m.key)}
                      />
                      {m.label}
                    </label>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingStaffId ? 'Simpan Perubahan' : 'Simpan Staf'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                      <th className="py-3 px-4 font-medium">Nama &amp; Username</th>
                      <th className="py-3 px-4 font-medium">Role &amp; Cabang</th>
                      <th className="py-3 px-4 font-medium">Modul Diizinkan</th>
                      <th className="py-3 px-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {staff.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-stone-900">{s.name}</p>
                          <p className="font-mono text-stone-500">@{s.username || s.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-stone-800">{ROLE_LABELS[s.role] || s.role}</p>
                          <p className="text-stone-500">{s.branch}</p>
                        </td>
                        <td className="py-3 px-4 text-stone-600 max-w-xs">
                          {s.permissions.join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaffId(s.id);
                                setStName(s.name);
                                setStUsername(s.username || s.email);
                                setStPassword('');
                                setStRole(s.role);
                                setStBranch(s.branch);
                                setStPerms(s.permissions);
                              }}
                              className="font-medium text-amber-800 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                saveStaff({
                                  id: s.id,
                                  name: s.name,
                                  username: s.username || s.email,
                                  role: s.role,
                                  branch: s.branch,
                                  active: !s.active,
                                  permissions: s.permissions,
                                })
                              }
                              className={`font-medium ${s.active ? 'text-emerald-700' : 'text-stone-400'}`}
                            >
                              {s.active ? 'Aktif' : 'Nonaktif'}
                            </button>
                            {!s.isOwner && (
                              <button type="button" onClick={() => deleteStaff(s.id)} className="text-stone-400 hover:text-red-700">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currPwd || newPwd.length < 4) return;
              const ok = await changePassword(currPwd, newPwd);
              if (ok) {
                setCurrPwd('');
                setNewPwd('');
              }
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 max-w-xl space-y-3 text-xs"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Ganti Password Akun Anda</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                required
                value={currPwd}
                onChange={(e) => setCurrPwd(e.target.value)}
                placeholder="Password saat ini"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={4}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Password baru (min. 4 karakter)"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg"
              />
            </div>
            <button type="submit" className="px-4 py-2 font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800">
              Perbarui Password
            </button>
          </form>
        </div>
      )}

      {/* Audit Trail */}
      {tab === 'audit' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {auditLogs.length === 0 ? (
            <p className="p-10 text-center text-xs text-stone-500">Belum ada catatan aktivitas sistem.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Waktu</th>
                    <th className="py-3 px-4 font-medium">Aktor</th>
                    <th className="py-3 px-4 font-medium">Modul & Aksi</th>
                    <th className="py-3 px-4 font-medium">Target & Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono text-stone-500 whitespace-nowrap">{formatDateTimeID(log.createdAt)}</td>
                      <td className="py-2.5 px-4 font-medium text-stone-900">{log.actorName}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-stone-800">{log.module}</span> ·{' '}
                        <span className="font-mono text-stone-600">{log.action}</span>
                      </td>
                      <td className="py-2.5 px-4 text-stone-600">
                        <strong className="text-stone-900">{log.targetName}</strong> — {log.details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
