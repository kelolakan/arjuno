import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Lock, Unlock } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatDateTimeID, formatRp } from '../utils/format';

export function CashRegisterView() {
  const { registers, openRegisterDoc, openCashRegister, recordRegisterCashMove, closeCashRegister } = usePos();

  const [regName, setRegName] = useState('Kasir Utama Prigen');
  const [branch, setBranch] = useState('Prigen (Pusat)');
  const [openingBalance, setOpeningBalance] = useState<number>(1000000);
  const [openNote, setOpenNote] = useState('Shift Operasional Harian');

  const [moveType, setMoveType] = useState<'cash_in' | 'cash_out'>('cash_out');
  const [moveAmount, setMoveAmount] = useState<number>(0);
  const [moveNote, setMoveNote] = useState('');

  const [closingPhysical, setClosingPhysical] = useState<number>(0);
  const [closeNote, setCloseNote] = useState('');
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    await openCashRegister({ name: regName, branch, openingBalance, note: openNote });
  };

  const handleCashMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openRegisterDoc || moveAmount <= 0) return;
    await recordRegisterCashMove(openRegisterDoc, moveType, moveAmount, moveNote || (moveType === 'cash_in' ? 'Tambah Kas Laci' : 'Pengeluaran Kas Kecil'));
    setMoveAmount(0);
    setMoveNote('');
  };

  return (
    <div className="space-y-6">
      {openRegisterDoc ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Active Shift Summary */}
          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-stone-900">{openRegisterDoc.name}</h2>
                <p className="text-xs text-stone-500">
                  {openRegisterDoc.branch} · Kasir: {openRegisterDoc.cashierName} · Dibuka {formatDateTimeID(openRegisterDoc.createdAt)} ·{' '}
                  <span className="text-emerald-700 font-semibold">Shift Aktif</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClosingPhysical(openRegisterDoc.expectedBalance);
                  setShowCloseConfirm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                Tutup & Rekonsiliasi Shift
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 tabular-nums">
              <div>
                <p className="text-xs text-stone-500">Modal Awal Laci</p>
                <p className="font-mono text-base font-semibold text-stone-900 mt-0.5">{formatRp(openRegisterDoc.openingBalance)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Penjualan Tunai</p>
                <p className="font-mono text-base font-semibold text-emerald-700 mt-0.5">{formatRp(openRegisterDoc.cashSales)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Penjualan Non-Tunai (QRIS/Bank)</p>
                <p className="font-mono text-base font-semibold text-stone-900 mt-0.5">{formatRp(openRegisterDoc.nonCashSales)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Cash In (Kas Masuk)</p>
                <p className="font-mono text-base font-semibold text-emerald-700 mt-0.5">{formatRp(openRegisterDoc.cashIn)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Cash Out (Kas Keluar)</p>
                <p className="font-mono text-base font-semibold text-red-700 mt-0.5">{formatRp(openRegisterDoc.cashOut)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Estimasi Saldo Fisik Laci</p>
                <p className="font-mono text-lg font-bold text-amber-800 mt-0.5">{formatRp(openRegisterDoc.expectedBalance)}</p>
              </div>
            </div>

            {showCloseConfirm && (
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3">
                <h3 className="font-display text-sm font-bold text-stone-900">Rekonsiliasi Penutupan Shift</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-stone-600 mb-1">Uang Fisik Terhitung di Laci (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={closingPhysical}
                      onChange={(e) => setClosingPhysical(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-stone-200 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-stone-600 mb-1">Catatan Penutupan</label>
                    <input
                      type="text"
                      value={closeNote}
                      onChange={(e) => setCloseNote(e.target.value)}
                      placeholder="Mis. Setor ke brankas kantor Prigen"
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 text-xs font-mono tabular-nums">
                  <span>
                    Selisih (Fisik − Estimasi):{' '}
                    <strong className={closingPhysical - openRegisterDoc.expectedBalance === 0 ? 'text-emerald-700' : 'text-red-700'}>
                      {formatRp(closingPhysical - openRegisterDoc.expectedBalance)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await closeCashRegister(openRegisterDoc, closingPhysical, closeNote);
                      setShowCloseConfirm(false);
                    }}
                    className="px-4 py-2 font-sans text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
                  >
                    Konfirmasi Tutup Shift
                  </button>
                </div>
              </div>
            )}

            {/* Shift Movements */}
            <div className="pt-2 border-t border-stone-200">
              <h3 className="text-xs font-semibold text-stone-700 mb-2.5">Mutasi Kas Shift Ini</h3>
              {openRegisterDoc.movements.length === 0 ? (
                <p className="text-xs text-stone-500">Belum ada pergerakan kas pada shift ini.</p>
              ) : (
                <div className="divide-y divide-stone-100 max-h-56 overflow-y-auto">
                  {[...openRegisterDoc.movements].reverse().map((mv) => (
                    <div key={mv.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-stone-800 truncate">{mv.note}</p>
                        <p className="text-[11px] text-stone-500">{formatDateTimeID(mv.timestamp)}</p>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                          mv.type === 'cash_out' ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {mv.type === 'cash_out' ? '-' : '+'}
                        {formatRp(mv.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Cash In / Cash Out Form */}
          <form onSubmit={handleCashMove} className="bg-white border border-stone-200 rounded-xl p-5 space-y-4 h-fit">
            <div>
              <h3 className="font-display text-base font-bold text-stone-900">Catat Kas Masuk / Keluar</h3>
              <p className="text-xs text-stone-500">Untuk operasional kas kecil laci kasir</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMoveType('cash_in')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border ${
                  moveType === 'cash_in'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-stone-700 border-stone-200'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                Cash In
              </button>
              <button
                type="button"
                onClick={() => setMoveType('cash_out')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border ${
                  moveType === 'cash_out'
                    ? 'bg-red-700 text-white border-red-700'
                    : 'bg-white text-stone-700 border-stone-200'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Cash Out
              </button>
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                required
                min={1}
                value={moveAmount || ''}
                onChange={(e) => setMoveAmount(Number(e.target.value) || 0)}
                placeholder="50000"
                className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Keterangan</label>
              <input
                type="text"
                required
                value={moveNote}
                onChange={(e) => setMoveNote(e.target.value)}
                placeholder="Mis. Uang bensin kurir Pandaan / tambah kembalian"
                className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors"
            >
              Simpan Pergerakan Kas
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleOpen} className="bg-white border border-stone-200 rounded-xl p-6 max-w-xl space-y-4">
          <div className="flex items-center gap-2.5">
            <Unlock className="w-5 h-5 text-amber-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900">Buka Shift Cash Register Baru</h2>
              <p className="text-xs text-stone-500">Catat modal awal laci sebelum memulai transaksi kasir harian</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-stone-600 mb-1">Nama Mesin Kasir</label>
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-600 mb-1">Lokasi / Cabang</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
              >
                <option value="Prigen (Pusat)">Prigen (Pusat)</option>
                <option value="Gudang Pandaan">Gudang Pandaan</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Modal Awal Laci (Rp)</label>
            <input
              type="number"
              required
              min={0}
              value={openingBalance}
              onChange={(e) => setOpeningBalance(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-600 mb-1">Catatan Shift</label>
            <input
              type="text"
              value={openNote}
              onChange={(e) => setOpenNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
          >
            Buka Shift Sekarang
          </button>
        </form>
      )}

      {/* Shift History Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200">
          <h3 className="font-display text-base font-bold text-stone-900">Riwayat Shift Kasir</h3>
        </div>
        {registers.length === 0 ? (
          <p className="p-8 text-center text-xs text-stone-500">Belum ada riwayat shift kasir.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                  <th className="py-2.5 px-4 font-medium">Mesin & Kasir</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Modal Awal</th>
                  <th className="py-2.5 px-4 font-medium text-right">Penjualan Tunai</th>
                  <th className="py-2.5 px-4 font-medium text-right">Estimasi Laci</th>
                  <th className="py-2.5 px-4 font-medium text-right">Fisik / Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                {registers.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-stone-900">{r.name}</p>
                      <p className="text-stone-500">
                        {r.branch} · {r.cashierName} · {formatDateTimeID(r.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span className={r.status === 'open' ? 'text-emerald-700' : 'text-stone-500'}>
                        {r.status === 'open' ? 'Terbuka' : 'Ditutup'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{formatRp(r.openingBalance)}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">{formatRp(r.cashSales)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">{formatRp(r.expectedBalance)}</td>
                    <td className="py-3 px-4 text-right font-mono">
                      {r.status === 'closed' ? (
                        <div>
                          <p>{formatRp(r.closingBalance)}</p>
                          <p className={r.discrepancy === 0 ? 'text-emerald-700' : 'text-red-700'}>
                            Selisih {formatRp(r.discrepancy)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-stone-400">Berjalan</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
