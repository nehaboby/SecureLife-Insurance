// Tiny "database" on top of the browser's localStorage.
// Every collection is stored as one JSON array under the key "securelife:<name>".

const PREFIX = 'securelife:';

/** Error with a user-friendly message, thrown by the service functions. */
export class AppError extends Error {}

export function read(name, fallback = []) {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function write(name, value) {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch (e) {
    if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
      throw new AppError('Browser storage is full. Delete some uploaded documents or reset the demo data.');
    }
    throw e;
  }
}

export function remove(name) {
  localStorage.removeItem(PREFIX + name);
}

/** Simple table helpers for arrays of objects with an "id" field. */
export const table = (name) => ({
  all: () => read(name, []),
  find: (id) => read(name, []).find((r) => String(r.id) === String(id)),
  where: (fn) => read(name, []).filter(fn),
  insert(record) {
    const rows = read(name, []);
    rows.push(record);
    write(name, rows);
    return record;
  },
  update(id, changes) {
    const rows = read(name, []);
    const i = rows.findIndex((r) => String(r.id) === String(id));
    if (i < 0) throw new AppError(`${name} record not found`);
    rows[i] = { ...rows[i], ...changes, updatedAt: new Date().toISOString() };
    write(name, rows);
    return rows[i];
  },
  delete(id) {
    write(name, read(name, []).filter((r) => String(r.id) !== String(id)));
  },
  replaceAll: (rows) => write(name, rows),
});

/** Gap-free numeric sequences, e.g. policy numbers. */
export function nextSequence(name, start = 1) {
  const counters = read('counters', {});
  const value = (counters[name] ?? start - 1) + 1;
  counters[name] = value;
  write('counters', counters);
  return value;
}

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** Approximate localStorage usage in KB (browsers allow about 5 MB). */
export function storageUsageKb() {
  let total = 0;
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key.startsWith(PREFIX)) total += (localStorage.getItem(key) || '').length * 2;
  }
  return Math.round(total / 1024);
}

/** Deletes every SecureLife key (used by "Reset demo data"). */
export function clearAll() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => localStorage.removeItem(k));
}
