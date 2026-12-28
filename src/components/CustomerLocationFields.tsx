import { useRef, useState } from 'react';
import { Camera, ExternalLink, ImagePlus, Loader2, LocateFixed, MapPin, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  captureCurrentGps,
  compressStorePhoto,
  getCustomerMapsHref,
  parseCoordsFromMapsUrl,
  type StoreLocationValue,
} from '../utils/storeLocation';
import { formatDateTimeID } from '../utils/format';
import type { Customer } from '../types/pos';

interface CustomerLocationFieldsProps {
  value: StoreLocationValue;
  onChange: (next: StoreLocationValue) => void;
  compact?: boolean;
}

export function CustomerLocationFields({ value, onChange, compact = false }: CustomerLocationFieldsProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    setCompressing(true);
    try {
      const dataUrl = await compressStorePhoto(file);
      const uploaded = await apiRequest<{ url: string; storage: string }>('/api/upload/store-photo', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      onChange({ ...value, storePhotoUrl: uploaded.url });
      setStatusMsg(
        uploaded.storage === 'vercel-blob'
          ? 'Foto tampak depan berhasil diunggah ke Cloud Storage.'
          : 'Foto tampak depan siap disimpan (otomatis dikompres).'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setCompressing(false);
    }
  };

  const handleCaptureGps = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setLocating(true);
    try {
      const gps = await captureCurrentGps();
      onChange({
        ...value,
        latitude: gps.latitude,
        longitude: gps.longitude,
        mapsUrl: gps.mapsUrl,
      });
      setStatusMsg(`Titik GPS terkunci: ${gps.latitude}, ${gps.longitude}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengambil titik GPS.');
    } finally {
      setLocating(false);
    }
  };

  const handleMapsUrlChange = (rawUrl: string) => {
    const parsed = parseCoordsFromMapsUrl(rawUrl);
    onChange({
      ...value,
      mapsUrl: rawUrl,
      latitude: parsed ? parsed.latitude : value.latitude,
      longitude: parsed ? parsed.longitude : value.longitude,
    });
  };

  const mapsHref = getCustomerMapsHref(value);

  return (
    <div className="space-y-2.5 pt-2 border-t border-stone-200">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-600">
          Foto Tampak Depan &amp; Lokasi Google Maps
        </p>
        {mapsHref && (
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            Cek Maps
          </a>
        )}
      </div>

      {/* Storefront Photo Preview */}
      {value.storePhotoUrl ? (
        <div className="relative rounded-lg overflow-hidden border border-stone-200 bg-stone-100">
          <img
            src={value.storePhotoUrl}
            alt="Foto tampak depan toko"
            className={`w-full object-cover ${compact ? 'h-32' : 'h-40'}`}
          />
          <button
            type="button"
            onClick={() => onChange({ ...value, storePhotoUrl: '' })}
            className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-stone-900/80 text-white rounded-md hover:bg-red-700"
          >
            <Trash2 className="w-3 h-3" />
            Hapus Foto
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 py-3 text-center text-[11px] text-stone-500">
          Belum ada foto tampak depan toko. Ambil foto agar sales pengganti mudah mengenali lokasi outlet.
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFilePicked}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFilePicked}
        className="hidden"
      />

      {/* Camera & Gallery Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={compressing}
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-semibold bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:opacity-50"
        >
          {compressing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
          Foto Kamera
        </button>
        <button
          type="button"
          disabled={compressing}
          onClick={() => galleryInputRef.current?.click()}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium bg-stone-100 text-stone-800 border border-stone-200 rounded-lg hover:bg-stone-200 disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Pilih Galeri
        </button>
      </div>

      {/* GPS Capture + Manual Google Maps Link */}
      <div className="space-y-2">
        <button
          type="button"
          disabled={locating}
          onClick={handleCaptureGps}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
        >
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
          {locating ? 'Mengambil Titik GPS...' : 'Ambil Titik GPS Lokasi Toko Saat Ini'}
        </button>

        <input
          type="url"
          value={value.mapsUrl}
          onChange={(e) => handleMapsUrlChange(e.target.value)}
          placeholder="Atau tempel link Google Maps (https://maps.google.com/...)"
          className="w-full min-h-[40px] px-3 text-xs border border-stone-200 rounded-lg"
        />

        {typeof value.latitude === 'number' && typeof value.longitude === 'number' && (
          <p className="text-[11px] font-mono text-stone-600 flex items-center gap-1">
            <MapPin className="w-3 h-3 text-blue-700 shrink-0" />
            Koordinat: {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}
          </p>
        )}
      </div>

      {statusMsg && <p className="text-[11px] text-emerald-700 font-medium">{statusMsg}</p>}
      {errorMsg && <p className="text-[11px] text-red-700 font-medium">{errorMsg}</p>}
    </div>
  );
}

interface StorePhotoLightboxProps {
  customer: Customer | null;
  onClose: () => void;
}

export function StorePhotoLightbox({ customer, onClose }: StorePhotoLightboxProps) {
  if (!customer || !customer.storePhotoUrl) return null;
  const mapsHref = getCustomerMapsHref(customer);

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-lg rounded-2xl overflow-hidden border border-stone-200 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-stone-900 truncate">{customer.name}</h3>
            <p className="text-xs text-stone-500 truncate">{customer.address || `Kec. ${customer.district}`}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-stone-500 hover:text-stone-900">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-stone-900 flex items-center justify-center max-h-[65vh] overflow-hidden">
          <img
            src={customer.storePhotoUrl}
            alt={`Tampak depan ${customer.name}`}
            className="w-full max-h-[65vh] object-contain"
          />
        </div>

        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-stone-500">
            {customer.locationUpdatedBy ? (
              <span>
                Diperbarui oleh <strong className="text-stone-700">{customer.locationUpdatedBy}</strong>
                {customer.locationUpdatedAt ? ` · ${formatDateTimeID(customer.locationUpdatedAt)}` : ''}
              </span>
            ) : (
              <span>Dokumentasi tampak depan outlet</span>
            )}
          </div>
          {mapsHref && (
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Google Maps
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
