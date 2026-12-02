// Date helpers working with local "yyyy-MM-dd" strings.

const pad = (n) => String(n).padStart(2, '0');

export function toIso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parse(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const today = () => toIso(new Date());

export function addDays(iso, days) {
  const d = parse(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

export function addMonths(iso, months) {
  const d = parse(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toIso(d);
}

export const addYears = (iso, years) => addMonths(iso, years * 12);

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}

export function ageOn(dobIso, onIso = today()) {
  const dob = parse(dobIso);
  const on = parse(onIso);
  let age = on.getFullYear() - dob.getFullYear();
  if (on.getMonth() < dob.getMonth() || (on.getMonth() === dob.getMonth() && on.getDate() < dob.getDate())) age -= 1;
  return age;
}

export const monthKey = (isoDateOrTime) => isoDateOrTime.slice(0, 7);

/** Last n month keys, oldest first, e.g. ["2026-07", ..., "2026-12"]. */
export function lastMonths(n) {
  const out = [];
  const base = today().slice(0, 7) + '-01';
  for (let i = n - 1; i >= 0; i -= 1) out.push(addMonths(base, -i).slice(0, 7));
  return out;
}
