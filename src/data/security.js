// Security guardrails used by the service layer: password hashing and policy, login lockout and
// session timeout settings, and file-content checks for uploads.

export const SECURITY = {
  idleMinutes: 15, // signed out after this long without any activity
  absoluteHours: 8, // signed out after this long, even when active
  warnSeconds: 60, // show "you will be signed out" this long before the idle timeout
  maxFailedLogins: 5, // failed attempts in a row before the account is locked
  lockMinutes: 15,
  passwordHistory: 3, // the new password may not equal any of the last N
  pbkdf2Iterations: 210000, // OWASP recommendation for PBKDF2-HMAC-SHA256
};

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));

export function randomHex(bytes = 16) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** PBKDF2-SHA256 with a random salt per password. Stored as "pbkdf2$<iterations>$<salt>$<hash>". */
export async function hashPassword(password, salt = randomHex(16), iterations = SECURITY.pbkdf2Iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations }, key, 256);
  return `pbkdf2$${iterations}$${salt}$${toHex(bits)}`;
}

/** Same time whatever the input, so the comparison does not reveal how many characters matched. */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Old accounts used an unsalted SHA-256; they are re-hashed with PBKDF2 at their next login. */
async function legacyHash(email, password) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(`securelife:${email.trim().toLowerCase()}:${password}`));
  return toHex(buf);
}

/** Returns { ok, upgrade } - upgrade is true when the stored hash should be replaced with a PBKDF2 one. */
export async function verifyPassword(stored, password, email) {
  if (!stored || typeof password !== 'string') return { ok: false, upgrade: false };
  if (stored.startsWith('pbkdf2$')) {
    const [, iter, salt] = stored.split('$');
    const ok = safeEqual(await hashPassword(password, salt, Number(iter)), stored);
    return { ok, upgrade: ok && Number(iter) < SECURITY.pbkdf2Iterations };
  }
  const ok = safeEqual(await legacyHash(email, password), stored);
  return { ok, upgrade: ok };
}

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password@1', 'password@123', 'passw0rd', 'p@ssw0rd', 'p@ssword1', 'welcome@1', 'welcome@123',
  'admin@123', 'admin@1234', 'qwerty@123', 'abc@1234', 'abcd@1234', 'india@123', 'test@123', 'test@1234', 'iloveyou@1',
  'letmein@1', 'secure@123', 'securelife@1', 'securelife@123', 'insurance@1', 'insurance@123', 'customer@123', 'agent@123',
]);

/** Extra rules on top of the length/character rule: no common passwords, no email name or own name inside. */
export function passwordProblem(password, { email = '', fullName = '' } = {}) {
  const p = (password || '').toLowerCase();
  if (COMMON_PASSWORDS.has(p)) return 'This password is too common. Please choose another one.';
  const local = email.split('@')[0].toLowerCase();
  if (local.length >= 4 && p.includes(local)) return 'The password must not contain your email address.';
  const names = fullName.toLowerCase().split(/\s+/).filter((n) => n.length >= 4);
  if (names.some((n) => p.includes(n))) return 'The password must not contain your name.';
  if (/(.)\1\1\1/.test(p)) return 'The password must not repeat the same character 4 times.';
  return null;
}

/** Reads the first bytes of a file: the real type, whatever the file name or browser says. */
export async function sniffFileType(file) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = (...b) => b.every((x, i) => head[i] === x);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf'; // %PDF-
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  return null;
}

/** Fingerprint of a file's content: the same scan uploaded twice gives the same value. */
export async function fileSha256(file) {
  return toHex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
}

/** File names are shown and stored: keep letters, digits, dot, dash, underscore and space; no paths. */
export function safeFileName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop().replace(/[^\w.\- ]/g, '_').replace(/^\.+/, '');
  return (base || 'file').slice(0, 120);
}
