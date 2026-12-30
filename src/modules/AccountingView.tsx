import { useState } from 'react';
import { BookOpenCheck, Plus, Trash2 } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { apiRequest } from '../lib/api';
import { formatDateTimeID, formatRp } from '../utils/format';
import type { AccountType } from '../types/pos';

export function AccountingView() {
  const { accounts, expenses, taxes, saveAccount, deleteAccount, recordExpense, saveTaxRule, deleteTaxRule, refreshBackoffice, notify } = usePos();
  const [initingCoa, setInitingCoa] = useState(false);

  const [tab, setTab] = useState<'coa' | 'journal' | 'taxes'>('coa');

  // New Account Form
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('Expense');
  const [accBal, setAccBal] = useState<number>(0);

  // Record Expense Form
  const [expCat, setExpCat] = useState('Listrik & Gas Roastery');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState<number>(0);
  const [expDebit, setExpDebit] = useState('6010 Operating Expenses (Roastery & Listrik)');
  const [expCredit, setExpCredit] = useState('1010 Cash on Hand (Kas Prigen)');
  const [expMethod, setExpMethod] = useState('Tunai');

  // Tax Rule Form
  const [taxName, setTaxName] = useState('');
  const [taxRate, setTaxRate] = useState<number>(11);
  const [taxType, setTaxType] = useState<'exclusive' | 'inclusive'>('exclusive');

  const totalAssets = accounts.filter((a) => a.accountType === 'Asset').reduce((s, a) => s + a.balance, 0);
  const totalLiabilities = accounts.filter((a) => a.accountType === 'Liability').reduce((s, a) => s + a.balance, 0);
  const totalRevenue = accounts.filter((a) => a.accountType === 'Revenue').reduce((s, a) => s + a.balance, 0);
  const totalExpenses = accounts.filter((a) => a.accountType === 'Expense').reduce((s, a) => s + a.balance, 0);

  return (
    <div className="space-y-5">
      {/* Financial Balance Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <p className="text-xs text-stone-500">Total Assets</p>
          <p className="font-mono text-lg font-bold text-stone-900 mt-1">{formatRp(totalAssets)}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <p className="text-xs text-stone-500">Total Liabilities</p>
          <p className="font-mono text-lg font-bold text-red-700 mt-1">{formatRp(totalLiabilities)}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <p className="text-xs text-stone-500">Total Revenue (Ledger)</p>
          <p className="font-mono text-lg font-bold text-emerald-700 mt-1">{formatRp(totalRevenue)}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <p className="text-xs text-stone-500">Operating Expenses</p>
          <p className="font-mono text-lg font-bold text-amber-700 mt-1">{formatRp(totalExpenses)}</p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
          {(
            [
              ['coa', `Chart of Accounts (${accounts.length})`],
              ['journal', `Expenses & Journal Entries (${expenses.length})`],
              ['taxes', `Pengaturan Pajak (${taxes.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === k ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {(accounts.length < 13 || taxes.length < 2) && (
          <button
            type="button"
            disabled={initingCoa}
            onClick={async () => {
              setInitingCoa(true);
              try {
                const res = await apiRequest<{ addedAccounts: number; addedTaxes: number }>('/api/accounts/init-defaults', {
                  method: 'POST',
                });
                await refreshBackoffice();
                notify(
                  res.addedAccounts > 0 || res.addedTaxes > 0
                    ? `Berhasil menambahkan ${res.addedAccounts} akun COA standar & ${res.addedTaxes} tarif pajak.`
                    : 'Semua akun COA & tarif pajak standar sudah lengkap.'
                );
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal memuat COA standar.', 'error');
              } finally {
                setInitingCoa(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap"
          >
            <BookOpenCheck className="w-3.5 h-3.5" />
            {initingCoa ? 'Memuat...' : 'Isi COA & Pajak Standar'}
          </button>
        )}
      </div>

      {/* Tab 1: Chart of Accounts */}
      {tab === 'coa' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!accCode.trim() || !accName.trim()) return;
              await saveAccount({ code: accCode, name: accName, accountType: accType, balance: accBal });
              setAccCode('');
              setAccName('');
              setAccBal(0);
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Tambah Akun (Chart of Accounts)</h3>
            <input
              type="text"
              required
              value={accCode}
              onChange={(e) => setAccCode(e.target.value)}
              placeholder="Kode Akun (mis. 6030)"
              className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              required
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="Nama Akun (mis. Packaging Expense)"
              className="w-full px-3 py-2 border border-stone-200 rounded-lg"
            />
            <select
              value={accType}
              onChange={(e) => setAccType(e.target.value as AccountType)}
              className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
            >
              <option value="Asset">Asset</option>
              <option value="Liability">Liability</option>
              <option value="Equity">Equity</option>
              <option value="Revenue">Revenue</option>
              <option value="COGS">COGS</option>
              <option value="Expense">Expense</option>
            </select>
            <input
              type="number"
              value={accBal}
              onChange={(e) => setAccBal(Number(e.target.value) || 0)}
              placeholder="Saldo Awal (Rp)"
              className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Simpan Akun COA
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Kode</th>
                    <th className="py-3 px-4 font-medium">Account Name</th>
                    <th className="py-3 px-4 font-medium">Classification</th>
                    <th className="py-3 px-4 font-medium text-right">Balance</th>
                    <th className="py-3 px-4 font-medium text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {accounts.map((a) => (
                    <tr key={a.id} className="hover:bg-stone-50/60">
                      <td className="py-2.5 px-4 font-mono font-semibold text-stone-900">{a.code}</td>
                      <td className="py-2.5 px-4 font-medium text-stone-900">{a.name}</td>
                      <td className="py-2.5 px-4 text-stone-600">{a.accountType}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-stone-900">
                        {formatRp(a.balance)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button type="button" onClick={() => deleteAccount(a.id)} className="text-stone-400 hover:text-red-700 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Expenses & Journal Entries */}
      {tab === 'journal' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (expAmt <= 0 || !expDesc.trim()) return;
              await recordExpense({
                category: expCat,
                description: expDesc,
                amount: expAmt,
                debitAccount: expDebit,
                creditAccount: expCredit,
                paymentMethod: expMethod,
              });
              setExpDesc('');
              setExpAmt(0);
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Catat Pengeluaran (Operating Expense)</h3>
            <div>
              <label className="block text-stone-500 mb-1">Kategori Biaya</label>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
              >
                <option value="Listrik & Gas Roastery">Listrik & Gas Roastery</option>
                <option value="BBM & Pengiriman">BBM & Pengiriman (Prigen-Pandaan)</option>
                <option value="Gaji Karyawan">Gaji Karyawan</option>
                <option value="Kemasan & Stiker">Kemasan, Pouch & Stiker</option>
                <option value="Sewa & Perawatan Mesin">Sewa Gudang & Perawatan Mesin Giling</option>
                <option value="Operasional Lainnya">Operasional Lainnya</option>
              </select>
            </div>
            <div>
              <label className="block text-stone-500 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                required
                min={1}
                value={expAmt || ''}
                onChange={(e) => setExpAmt(Number(e.target.value) || 0)}
                placeholder="250000"
                className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-stone-500 mb-1">Debit Account (Expense)</label>
              <select
                value={expDebit}
                onChange={(e) => setExpDebit(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
              >
                {accounts
                  .filter((a) => a.accountType === 'Expense' || a.accountType === 'COGS')
                  .map((a) => (
                    <option key={a.id} value={`${a.code} ${a.name}`}>
                      {a.code} {a.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-stone-500 mb-1">Credit Account (Sumber Kas/Bank)</label>
              <select
                value={expCredit}
                onChange={(e) => setExpCredit(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white"
              >
                {accounts
                  .filter((a) => a.accountType === 'Asset')
                  .map((a) => (
                    <option key={a.id} value={`${a.code} ${a.name}`}>
                      {a.code} {a.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-stone-500 mb-1">Metode & Keterangan</label>
              <input
                type="text"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="Mis. Beli plastik kemasan 1kg & lakban"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg"
              />
            </div>
            <button type="submit" className="w-full py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800">
              Catat ke General Ledger
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Ref & Waktu</th>
                    <th className="py-3 px-4 font-medium">Debit / Credit Account</th>
                    <th className="py-3 px-4 font-medium">Deskripsi</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs tabular-nums">
                  {expenses.map((j) => (
                    <tr key={j.id} className="hover:bg-stone-50/60">
                      <td className="py-2.5 px-4">
                        <p className="font-mono font-semibold text-stone-900">{j.referenceCode}</p>
                        <p className="text-stone-500">{formatDateTimeID(j.createdAt)}</p>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="text-stone-800">Dr: {j.debitAccount}</p>
                        <p className="text-stone-500">Cr: {j.creditAccount}</p>
                      </td>
                      <td className="py-2.5 px-4 text-stone-700 max-w-xs">
                        <p className="font-medium text-stone-900">{j.category}</p>
                        <p className="text-stone-500 truncate">{j.description}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-stone-900">
                        {formatRp(j.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Taxes */}
      {tab === 'taxes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!taxName.trim()) return;
              await saveTaxRule({ name: taxName, rate: taxRate, taxType, active: true });
              setTaxName('');
              setTaxRate(11);
            }}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="font-display text-base font-bold text-stone-900">Tambah Aturan Pajak</h3>
            <input
              type="text"
              required
              value={taxName}
              onChange={(e) => setTaxName(e.target.value)}
              placeholder="Nama Pajak (mis. PPN 11%)"
              className="w-full px-3 py-2 border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                max={100}
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                placeholder="Tarif (%)"
                className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg tabular-nums"
              />
              <select
                value={taxType}
                onChange={(e) => setTaxType(e.target.value as 'exclusive' | 'inclusive')}
                className="w-full px-2.5 py-2 border border-stone-200 rounded-lg bg-white"
              >
                <option value="exclusive">Exclusive (Ditambah)</option>
                <option value="inclusive">Inclusive (Termasuk)</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2.5 font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800">
              Simpan Aturan Pajak
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
            {taxes.map((t) => (
              <div key={t.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="text-sm font-semibold text-stone-900">{t.name}</p>
                  <p className="text-stone-500 font-mono">
                    Tarif {t.rate}% · Mode {t.taxType === 'inclusive' ? 'Inclusive' : 'Exclusive'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => saveTaxRule({ ...t, active: !t.active })}
                    className={`font-medium ${t.active ? 'text-emerald-700' : 'text-stone-400'}`}
                  >
                    {t.active ? 'Aktif' : 'Nonaktif'}
                  </button>
                  <button type="button" onClick={() => deleteTaxRule(t.id)} className="text-stone-400 hover:text-red-700">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
