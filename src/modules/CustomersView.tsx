import { useState } from 'react';
import { Camera, ExternalLink, MapPin, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react';
import { CustomerLocationFields, StorePhotoLightbox } from '../components/CustomerLocationFields';
import { usePos } from '../context/PosContext';
import { formatRp, groupLabel } from '../utils/format';
import { getCustomerMapsHref } from '../utils/storeLocation';
import type { Customer, CustomerGroup } from '../types/pos';

export function CustomersView() {
  const { customers, coupons, saveCustomer, deleteCustomer, adjustCustomerWallet, saveCoupon, deleteCoupon } = usePos();

  const [tab, setTab] = useState<'customers' | 'coupons'>('customers');
  const [groupFilter, setGroupFilter] = useState<'all' | CustomerGroup>('all');

  // New / Edit Customer Form
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cGroup, setCGroup] = useState<CustomerGroup>('warkop');
  const [cPhone, setCPhone] = useState('');
  const [cDistrict, setCDistrict] = useState('Pandaan');
  const [cAddress, setCAddress] = useState('');
  const [cPhoto, setCPhoto] = useState('');
  const [cMapsUrl, setCMapsUrl] = useState('');
  const [cLat, setCLat] = useState<number | null>(null);
  const [cLng, setCLng] = useState<number | null>(null);
  const [lightboxCustomer, setLightboxCustomer] = useState<Customer | null>(null);

  const resetCustomerForm = () => {
    setEditingCustomer(null);
    setCName('');
    setCGroup('warkop');
    setCPhone('');
    setCDistrict('Pandaan');
    setCAddress('');
    setCPhoto('');
    setCMapsUrl('');
    setCLat(null);
    setCLng(null);
  };

  const startEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setCName(c.name);
    setCGroup(c.group);
    setCPhone(c.phone || '');
    setCDistrict(c.district || 'Pandaan');
    setCAddress(c.address || '');
    setCPhoto(c.storePhotoUrl || '');
    setCMapsUrl(c.mapsUrl || '');
    setCLat(c.latitude ?? null);
    setCLng(c.longitude ?? null);
  };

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
                id: editingCustomer?.id,
                name: cName,
                group: cGroup,
                phone: cPhone,
                district: cDistrict,
                address: cAddress,
                storePhotoUrl: cPhoto,
                mapsUrl: cMapsUrl,
                latitude: cLat,
                longitude: cLng,
                points: editingCustomer?.points ?? 0,
                walletBalance: editingCustomer?.walletBalance ?? 0,
                totalSpent: editingCustomer?.totalSpent ?? 0,
                debtBalance: editingCustomer?.debtBalance ?? 0,
              });
              resetCustomerForm();
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-stone-900">
                {editingCustomer ? 'Edit Pelanggan & Lokasi Toko' : 'Tambah Pelanggan / Mitra'}
              </h3>
              {editingCustomer && (
                <button
                  type="button"
                  onClick={resetCustomerForm}
                  className="text-xs text-stone-500 hover:text-stone-900 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Batal
                </button>
              )}
            </div>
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

            <CustomerLocationFields
              compact
              value={{
                storePhotoUrl: cPhoto,
                mapsUrl: cMapsUrl,
                latitude: cLat,
                longitude: cLng,
              }}
              onChange={(loc) => {
                setCPhoto(loc.storePhotoUrl);
                setCMapsUrl(loc.mapsUrl);
                setCLat(loc.latitude);
                setCLng(loc.longitude);
              }}
            />

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
            >
              <Plus className="w-3.5 h-3.5" />
              {editingCustomer ? 'Simpan Perubahan' : 'Simpan Pelanggan'}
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
                  {filteredCustomers.map((c) => {
                    const mapsHref = getCustomerMapsHref(c);
                    return (
                      <tr key={c.id} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-2.5">
                            {c.storePhotoUrl ? (
                              <button
                                type="button"
                                onClick={() => setLightboxCustomer(c)}
                                className="w-11 h-11 rounded-lg overflow-hidden border border-stone-200 shrink-0 bg-stone-100"
                                title="Lihat foto tampak depan toko"
                              >
                                <img
                                  src={c.storePhotoUrl}
                                  alt={c.name}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditCustomer(c)}
                                className="w-11 h-11 rounded-lg border border-dashed border-stone-300 bg-stone-50 flex items-center justify-center text-stone-400 hover:text-amber-700 hover:border-amber-400 shrink-0"
                                title="Tambah foto tampak depan toko"
                              >
                                <Camera className="w-4 h-4" />
                              </button>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-900 text-sm">{c.name}</p>
                              <p className="text-stone-500">
                                {groupLabel(c.group)} · {c.district} · {c.phone || '-'}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {mapsHref ? (
                                  <a
                                    href={mapsHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                                  >
                                    <MapPin className="w-3 h-3" />
                                    Google Maps
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                ) : (
                                  <span className="text-[11px] text-stone-400">Belum ada titik Maps</span>
                                )}
                                {!c.storePhotoUrl && (
                                  <span className="text-[11px] text-amber-700">· Belum ada foto</span>
                                )}
                              </div>
                            </div>
                          </div>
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
                              onClick={() => startEditCustomer(c)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-stone-700 hover:text-amber-800 whitespace-nowrap"
                              title="Edit profil, foto & titik Maps"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit/Lokasi
                            </button>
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
                    );
                  })}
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

      <StorePhotoLightbox customer={lightboxCustomer} onClose={() => setLightboxCustomer(null)} />
    </div>
  );
}
