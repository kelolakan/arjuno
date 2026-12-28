import type { Customer } from '../types/pos';

export interface StoreLocationValue {
  storePhotoUrl: string;
  mapsUrl: string;
  latitude: number | null;
  longitude: number | null;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function getCustomerMapsHref(customer: Pick<Customer, 'mapsUrl' | 'latitude' | 'longitude'>): string {
  if (customer.mapsUrl && customer.mapsUrl.trim()) {
    return customer.mapsUrl.trim();
  }
  if (
    typeof customer.latitude === 'number' &&
    typeof customer.longitude === 'number' &&
    Number.isFinite(customer.latitude) &&
    Number.isFinite(customer.longitude)
  ) {
    return buildGoogleMapsUrl(customer.latitude, customer.longitude);
  }
  return '';
}

export function parseCoordsFromMapsUrl(url: string): { latitude: number; longitude: number } | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]ll=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
      }
    }
  }
  return null;
}

export function captureCurrentGps(): Promise<{ latitude: number; longitude: number; mapsUrl: string }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Browser atau perangkat ini tidak mendukung GPS.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(6));
        const longitude = Number(pos.coords.longitude.toFixed(6));
        resolve({
          latitude,
          longitude,
          mapsUrl: buildGoogleMapsUrl(latitude, longitude),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Izin lokasi ditolak. Aktifkan izin lokasi/GPS di browser lalu coba lagi.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Waktu tunggu GPS habis. Pastikan GPS HP aktif dan berada di area terbuka.'));
        } else {
          reject(new Error('Gagal membaca lokasi GPS perangkat.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      }
    );
  });
}

export function compressStorePhoto(file: File, maxDimension = 1024, quality = 0.76): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File yang dipilih bukan gambar.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Gambar tidak dapat diproses.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia di browser ini.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
