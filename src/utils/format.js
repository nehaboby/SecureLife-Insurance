const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

export const money = (v) => (v === null || v === undefined || v === '' ? '-' : inr.format(Number(v)));

/** 10000000 -> "₹1 Cr", 500000 -> "₹5 L" */
export function compactInr(v) {
  const n = Number(v || 0);
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(2)} L`;
  if (n >= 1e3) return `₹${+(n / 1e3).toFixed(1)}K`;
  return `₹${n}`;
}

export function date(v) {
  if (!v) return '-';
  const d = v.length === 10 ? new Date(`${v}T00:00:00`) : new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function dateTime(v) {
  if (!v) return '-';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const humanize = (s) =>
  (s || '').toString().replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export const CATEGORY_ICON = { LIFE: '❤️', HEALTH: '🩺', VEHICLE: '🚗', HOME: '🏠', TRAVEL: '✈️' };
export const icon = (code) => CATEGORY_ICON[code] || '🛡️';
