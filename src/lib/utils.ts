import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import Decimal from 'decimal.js';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | string | Decimal, currency = 'TZS'): string {
  const numeric = new Decimal(amount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  return new Intl.NumberFormat('en-TZ', {
    style: 'currency',
    currency,
    minimumFractionDigits: currency === 'TZS' ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatNumber(value: number | string | Decimal): string {
  const numeric = new Decimal(value || 0).toNumber();
  return new Intl.NumberFormat('en-TZ').format(numeric);
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function maskPhoneNumber(phone?: string | null): string {
  if (!phone) return '—';
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.length <= 6) return '***';
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-3)}`;
}

export function maskAccountNumber(account?: string | null): string {
  if (!account) return '—';
  const cleaned = account.replace(/\s+/g, '');
  if (cleaned.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export function createIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}
