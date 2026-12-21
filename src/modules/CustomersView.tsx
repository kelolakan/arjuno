import { useState } from 'react';
import { Plus, Trash2, Wallet, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatRp, groupLabel } from '../utils/format';
import type { Customer, CustomerGroup } from '../types/pos';

export function CustomersView() {
  const { customers, coupons, saveCustomer, deleteCustomer, adjustCustomerWallet, saveCoupon, deleteCoupon } = usePos();

  const [tab, setTab] = useState<'customers' | 'coupons'>('customers');
  const [groupFilter, setGroupFilter] = useState<'all' | CustomerGroup>('all');

  // New Customer Form
  const [cName, setCName] = useState('');
  const [cGroup, setCGroup] = useState<CustomerGroup>('warkop');
  const [cPhone, setCPhone] = useState('');
  const [cDistrict, setCDistrict] = useState('Pandaan');
  const [cAddress, setCAddress] = useState('');

  // Wallet / Points modal
  const [walletModal, setWalletModal] = useState<Customer | null>(null);
  const [deltaWallet, setDeltaWallet] = useState<number>(100000);
  const [deltaPoints, setDeltaPoints] = useState<number>(0);
  const [walletNote, setWalletNote] = useState('Top-up Deposit Mitra');

  // New Coupon Form
  const [cpCode, setCpCode] = useState('');
  const [cpName, setCpName] = useState('');
  const [cpType, setCpType] = useState<'percent' | 'fixed'>('percent');
  const [cpVal, setCpVal] = useState<number>(5);
  const [cpMin, setCpMin] = useState<number>(200000);
  const [cpMaxDisc, setCpMaxDisc] = useState<number>(100000);
  const [cpMaxUse, setCpMaxUse] = useState<number>(50);

  const filteredCustomers = customers.filter((c) => (groupFilter === 'all' ? true : c.group === groupFilter));

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'customers' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Pelanggan & Grup ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('coupons')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'coupons' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Kupon Promo ({coupons.length})
          </button>
        </div>

        {tab === 'customers' && (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(['all', 'warkop', 'kafe', 'reseller', 'umum'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  groupFilter === g ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                }`}
              >
                {g === 'all' ? 'Semua Grup' : groupLabel(g)}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'customers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!cName.trim()) return;
              await saveCustomer({
                name: cName,
                group: cGroup,
                phone: cPhone,
                district: cDistrict,
                address: cAddress,
                points: 0,
                walletBalance: 0,
                totalSpent: 0,
                debtBalance: 0,
              });
              setCName('');
              setCPhone('');
              setCAddress('');
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Tambah Pelanggan / Mitra</h3>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Nama Warkop / Kafe / Toko / Pelanggan"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={cGroup}
                onChange={(e) => setCGroup(e.target.value as CustomerGroup)}
                className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-lg bg-white"
              >
                <option value="warkop">Warkop / Grosir</option>
                <option value="kafe">Kafe & Kedai</option>
                <option value="reseller">Reseller / Agen</option>
                <option value="umum">Umum / Eceran</option>
              </select>
              <select
                value={cDistrict}
                onChange={(e) => setCDistrict(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-stone-200 rounded-lg bg-white"
              >
                <option value="Prigen">Kec. Prigen</option>
                <option value="Pandaan">Kec. Pandaan</option>
                <option value="Gempol">Kec. Gempol</option>
                <option value="Sukorejo">Kec. Sukorejo</option>
                <option value="Bangil">Kec. Bangil</option>
                <option value="Purwodadi">Kec. Purwodadi</option>
                <option value="Beji">Kec. Beji</option>
                <option value="Lainnya">Luar Pasuruan</option>
              </select>
            </div>
            <input
              type="text"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="No. WhatsApp / Telepon"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              value={cAddress}
              onChange={(e) => setCAddress(e.target.value)}
              placeholder="Alamat Pengiriman"
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Simpan Pelanggan
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Pelanggan & Segmen</th>
                    <th className="py-3 px-4 font-medium text-right">Poin / Deposit</th>
                    <th className="py-3 px-4 font-medium text-right">Total Belanja</th>
                    <th className="py-3 px-4 font-medium text-right">Piutang (AR)</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {filteredCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-stone-50/60">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-stone-900 text-sm">{c.name}</p>
                        <p className="text-stone-500">
                          {groupLabel(c.group)} · {c.district} · {c.phone || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        <p className="text-stone-900">{c.points} poin</p>
                        <p className="text-emerald-700">{formatRp(c.walletBalance)}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-stone-800">{formatRp(c.totalSpent)}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-red-700">
                        {c.debtBalance > 0 ? formatRp(c.debtBalance) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setWalletModal(c);
                              setDeltaWallet(100000);
                              setDeltaPoints(0);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            Deposit/Poin
                          </button>
                          <button type="button" onClick={() => deleteCustomer(c.id)} className="text-stone-400 hover:text-red-700 p-1">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'coupons' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!cpCode.trim() || !cpName.trim()) return;
              await saveCoupon({
                code: cpCode.toUpperCase(),
                name: cpName,
                discountType: cpType,
                value: cpVal,
                minPurchase: cpMin,
                maxDiscount: cpMaxDisc,
                usageCount: 0,
                maxUsage: cpMaxUse,
                active: true,
              });
              setCpCode('');
              setCpName('');
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Buat Kupon Promo</h3>
            <input
              type="text"
              required
              value={cpCode}
              onChange={(e) => setCpCode(e.target.value)}
              placeholder="Kode Kupon (mis. GROSIR10)"
              className="w-full px-3 py-2 font-mono uppercase border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              required
              value={cpName}
              onChange={(e) => setCpName(e.target.value)}
              placeholder="Nama Program Promo"
              className="w-full px-3 py-2 border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={cpType}
                onChange={(e) => setCpType(e.target.value as 'percent' | 'fixed')}
                className="w-full px-2.5 py-2 border border-stone-200 rounded-lg bg-white"
              >
                <option value="percent">Persentase (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select>
              <input
                type="number"
                min={1}
                value={cpVal}
                onChange={(e) => setCpVal(Number(e.target.value) || 0)}
                placeholder="Nilai Diskon"
                className="w-full px-2.5 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-stone-500 mb-1">Min. Belanja (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={cpMin}
                  onChange={(e) => setCpMin(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-500 mb-1">Maks. Potongan (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={cpMaxDisc}
                  onChange={(e) => setCpMaxDisc(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-stone-500 mb-1">Kuota Pemakaian</label>
              <input
                type="number"
                min={1}
                value={cpMaxUse}
                onChange={(e) => setCpMaxUse(Number(e.target.value) || 1)}
                className="w-full px-2.5 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
            <button type="submit" className="w-full py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800">
              Simpan Kupon
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Kode & Promo</th>
                    <th className="py-3 px-4 font-medium text-right">Diskon</th>
                    <th className="py-3 px-4 font-medium text-right">Min. Belanja</th>
                    <th className="py-3 px-4 font-medium text-right">Terpakai</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {coupons.map((cp) => (
                    <tr key={cp.id}>
                      <td className="py-3 px-4">
                        <p className="font-mono font-bold text-amber-800">{cp.code}</p>
                        <p className="text-stone-700">{cp.name}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-stone-900">
                        {cp.discountType === 'percent' ? `${cp.value}%` : formatRp(cp.value)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{formatRp(cp.minPurchase)}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {cp.usageCount} / {cp.maxUsage}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => saveCoupon({ ...cp, active: !cp.active })}
                            className={`font-medium ${cp.active ? 'text-emerald-700' : 'text-stone-400'}`}
                          >
                            {cp.active ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button type="button" onClick={() => deleteCoupon(cp.id)} className="text-stone-400 hover:text-red-700">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {walletModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">Deposit Wallet & Poin · {walletModal.name}</h3>
              <button type="button" onClick={() => setWalletModal(null)} className="text-stone-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-mono text-stone-600 tabular-nums">
              Saldo saat ini: {formatRp(walletModal.walletBalance)} · Poin: {walletModal.points}
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-stone-600 mb-1">Tambah/Kurangi Deposit Wallet (Rp)</label>
                <input
                  type="number"
                  value={deltaWallet}
                  onChange={(e) => setDeltaWallet(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Tambah/Kurangi Poin Loyalti</label>
                <input
                  type="number"
                  value={deltaPoints}
                  onChange={(e) => setDeltaPoints(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-stone-600 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={walletNote}
                  onChange={(e) => setWalletNote(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWalletModal(null)} className="px-4 py-2 text-xs border border-stone-200 rounded-lg">
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await adjustCustomerWallet(walletModal, deltaWallet, deltaPoints, walletNote);
                  setWalletModal(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
              >
                Perbarui Saldo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
