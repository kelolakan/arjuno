import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  variant?: 'sidebar' | 'button' | 'card';
}

export function PWAInstallButton({ variant = 'button' }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-amber-200 bg-amber-950/60 border border-amber-800/60 hover:bg-amber-900/60 rounded-lg transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install di HP / Desktop
        </button>
      ) : variant === 'card' ? (
        <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-stone-900">Install Aplikasi ArjunoPOS (PWA)</h3>
            <p className="text-xs text-stone-600">
              Pasang ArjunoPOS langsung ke layar utama HP sales lapangan atau kasir toko agar terbuka layar penuh seperti aplikasi native.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5" />
            {isInstallable ? 'Install Aplikasi' : 'Panduan Install HP'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {isInstallable ? 'Install Aplikasi' : 'Install di HP'}
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-stone-900">
                {isIOS ? 'Install di iPhone / iPad' : 'Install ArjunoPOS di HP'}
              </h3>
              <button type="button" onClick={() => setShowGuide(false)} className="text-stone-500 hover:text-stone-900 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="text-xs text-stone-600 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>Buka halaman ini di browser <strong>Safari</strong>.</li>
                <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>
                <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
                <li>Ketuk <strong>Tambah</strong> — ikon ArjunoPOS siap dipakai oleh sales di lapangan.</li>
              </ol>
            ) : (
              <ol className="text-xs text-stone-600 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>Buka aplikasi di browser <strong>Chrome / Edge</strong> (buka di tab penuh jika sedang dalam pratinjau).</li>
                <li>Ketuk ikon menu <strong>titik tiga (⋮)</strong> di pojok kanan atas browser.</li>
                <li>Pilih <strong>Tambahkan ke layar utama / Install aplikasi</strong>.</li>
                <li>Ikon ArjunoPOS akan muncul di layar utama HP tanpa perlu Play Store.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
