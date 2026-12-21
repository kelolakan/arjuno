import type { Timestamp } from 'firebase/firestore';
import type { CustomerGroup, Product } from '../types/pos';

export function formatRp(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatRpCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1)} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1)} jt`;
  if (abs >= 1_000) return `${sign}Rp ${(abs / 1_000).toFixed(0)} rb`;
  return formatRp(safe);
}

export function toJsDate(value?: Timestamp | Date | string | null): Date {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value === 'string') return new Date(value);
  if (typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate();
  }
  return new Date();
}

export function formatDateID(value?: Timestamp | Date | string | null): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(toJsDate(value));
}

export function formatDateTimeID(value?: Timestamp | Date | string | null): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(toJsDate(value));
}

export function genId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`;
}

export function genInvoiceCode(prefix = 'INV-PRG'): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

export function getPriceForGroup(product: Product, group: CustomerGroup): number {
  if (group === 'reseller') return product.resellerPrice || product.wholesalePrice || product.retailPrice;
  if (group === 'warkop' || group === 'kafe') return product.wholesalePrice || product.retailPrice;
  return product.retailPrice;
}

export function groupLabel(group: CustomerGroup): string {
  switch (group) {
    case 'warkop':
      return 'Warkop / Grosir';
    case 'reseller':
      return 'Reseller / Agen';
    case 'kafe':
      return 'Kafe & Kedai';
    default:
      return 'Umum / Eceran';
  }
}

export function clampStr(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
