// Service layer of the app. It plays the role of the backend "microservices"
// (users, catalog, policies, payments, claims, documents, notifications, admin)
// but stores everything in the browser's localStorage.

import { AppError, clearAll, newId, nextSequence, read, table, write } from './storage';
import { blobLink, deleteBlob, storageStatus, uploadToBlob } from './fileStore';
import { assessClaimWithAi, validateDocumentWithAi, verifyKycWithAi } from './aiClient';
import { summarise, validateApplication as runApplicationRules, validateClaim } from './policyValidation';
import { claimQuote, coverBalance } from './claimQuote';
import { KYC_DOCUMENTS, maskNumber, validateKycNumber } from './kycRules';
import { SECURITY, fileSha256, hashPassword, passwordProblem, safeFileName, sniffFileType, verifyPassword } from './security';
import { addDays, addMonths, addYears, ageOn, diffDays, lastMonths, monthKey, today } from './dates';
import { calculatePremium, round2 } from './premium';
import { CLAIM_TRANSITIONS, OPEN_CLAIM_STATUSES, POLICY_TRANSITIONS, claimType, claimTypesFor } from './claimTypes';
import { SEED_CATEGORIES, SEED_PRODUCTS } from './catalogSeed';

const T = {
  users: table('users'),
  products: table('products'),
  policies: table('policies'),
  payments: table('payments'),
  claims: table('claims'),
  documents: table('documents'),
  notifications: table('notifications'),
  contacts: table('contactMessages'),
  accessLog: table('accessLog'),
  quotes: table('quotes'),
  agentRuns: table('agentRuns'),
};

const now = () => new Date().toISOString();
const RENEWAL_WINDOW_DAYS = 60;
const GRACE_DAYS = 30;
const REMINDER_DAYS = 30;
const FREE_LOOK_DAYS = 15;
const MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024;

export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
const PASSWORD_MSG = 'Password must be 8+ characters with upper case, lower case, a digit and a symbol';
const PHONE_RULE = /^[6-9]\d{9}$/;
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// =====================================================================================
// Session & security helpers
// =====================================================================================

const publicUser = (u) => {
  if (!u) return null;
  const { passwordHash, passwordHistory, sessionVersion, failedLogins, kyc, ...rest } = u;
  if (kyc) {
    const { numberHash, ...safe } = kyc; // the hash is only used to spot the same ID on two accounts
    rest.kyc = safe;
  }
  rest.locked = !!(u.lockedUntil && Date.parse(u.lockedUntil) > Date.now());
  return rest;
};

/** Password must meet the character rule and must not be common or contain the user's email or name. */
function checkPasswordPolicy(password, who) {
  if (!PASSWORD_RULE.test(password || '')) throw new AppError(PASSWORD_MSG);
  const problem = passwordProblem(password, who);
  if (problem) throw new AppError(problem);
}

/**
 * Session rules: signed out after SECURITY.idleMinutes without activity or SECURITY.absoluteHours in total,
 * when the account is deactivated, and on every other device/tab once the password changes (sessionVersion).
 */
function sessionState() {
  const s = read('session', null);
  if (!s) return { user: null, reason: null };
  const u = T.users.find(s.userId);
  const t = Date.now();
  let reason = null;
  if (!u || !s.lastActiveAt) reason = 'NO_ACCOUNT'; // sessions from before these rules: log in again
  else if (!u.active) reason = 'DEACTIVATED';
  else if ((u.sessionVersion || 0) !== (s.version || 0)) reason = 'PASSWORD_CHANGED';
  else if (t > s.expiresAt) reason = 'ABSOLUTE_TIMEOUT';
  else if (t > s.lastActiveAt + SECURITY.idleMinutes * 60000) reason = 'IDLE_TIMEOUT';
  if (!reason) return { user: u, session: s };
  write('session', null);
  write('signedOutReason', reason);
  if (u) logAccess(publicUser(u), 'SESSION_ENDED', 'ACCOUNT', u.id, u.id, 'ALLOWED', SIGNED_OUT_TEXT[reason]);
  return { user: null, reason };
}

const SIGNED_OUT_TEXT = {
  IDLE_TIMEOUT: `You were signed out after ${SECURITY.idleMinutes} minutes without activity.`,
  ABSOLUTE_TIMEOUT: `You were signed out because your session reached ${SECURITY.absoluteHours} hours.`,
  PASSWORD_CHANGED: 'You were signed out because the password was changed.',
  DEACTIVATED: 'Your account has been deactivated.',
  NO_ACCOUNT: 'Your session is no longer valid.',
};

export function currentUser() {
  const { user } = sessionState();
  return user ? publicUser(user) : null;
}

export const session = {
  /** Called on user activity (clicks, keys); keeps the idle timer from running out. Throttled to once per 20 s. */
  touch() {
    const s = read('session', null);
    if (!s || !sessionState().user || Date.now() - s.lastActiveAt < 20000) return;
    write('session', { ...s, lastActiveAt: Date.now() });
  },
  /** Seconds left before the idle or absolute timeout, whichever comes first (null when signed out). */
  secondsLeft() {
    const { session: s } = sessionState();
    if (!s) return null;
    const end = Math.min(s.expiresAt, s.lastActiveAt + SECURITY.idleMinutes * 60000);
    return Math.max(0, Math.round((end - Date.now()) / 1000));
  },
  /** Why the last session ended (read once, for the login page). */
  takeSignedOutReason() {
    const r = read('signedOutReason', null);
    write('signedOutReason', null);
    return r ? SIGNED_OUT_TEXT[r] || null : null;
  },
  settings: SECURITY,
};

function requireUser(roles) {
  const u = currentUser();
  if (!u) throw new AppError('Please log in to continue');
  if (roles && !roles.includes(u.role)) throw new AppError('You do not have permission to do this');
  return u;
}

const isStaff = (u) => u.role === 'ADMIN' || u.role === 'AGENT';

// =====================================================================================
// Record access: who may open what, and a log of every staff view and every refused attempt
// =====================================================================================

/**
 *   CUSTOMER  only their own policies, claims, documents and KYC
 *   AGENT     reads policies and claims; customer email/phone masked; no KYC documents or ID numbers
 *   ADMIN     everything; every view of a customer's record is logged and visible to that customer
 */
const ACCESS_LOG_MAX = 3000;
const recentViews = new Map();

function logAccess(u, action, recordType, recordId, ownerId, outcome = 'ALLOWED', detail = '') {
  const key = `${u?.id}|${action}|${recordType}|${recordId}|${outcome}`;
  const t = Date.now();
  if (action === 'VIEW' && outcome === 'ALLOWED' && t - (recentViews.get(key) || 0) < 60000) return; // one entry per minute per record
  recentViews.set(key, t);
  const rows = T.accessLog.all();
  rows.push({
    id: newId(), at: now(), actorId: u?.id ?? null, actorName: u?.fullName || 'Anonymous', actorRole: u?.role || 'ANONYMOUS',
    action, recordType, recordId: recordId == null ? null : String(recordId), ownerId: ownerId ?? null, outcome, detail,
  });
  T.accessLog.replaceAll(rows.slice(-ACCESS_LOG_MAX));
}

function requireOwnerOrStaff(ownerId, recordType = 'RECORD', recordId = null, action = 'VIEW') {
  const u = requireUser();
  if (!isStaff(u) && u.id !== ownerId) {
    logAccess(u, action, recordType, recordId, ownerId, 'DENIED', 'Not the owner of this record');
    throw new AppError('You do not have access to this record');
  }
  if (isStaff(u) && u.id !== ownerId) logAccess(u, action, recordType, recordId, ownerId);
  return u;
}

const maskEmail = (e) => (e ? e.replace(/^(.)[^@]*(@.*)$/, '$1•••$2') : e);
const maskPhone = (p) => (p ? `••••••${String(p).slice(-4)}` : p);

export const audit = {
  /** Admin: the whole access log, newest first. */
  log({ search = '', outcome = '' } = {}) {
    requireUser(['ADMIN']);
    const s = search.trim().toLowerCase();
    return T.accessLog.where((r) => (!outcome || r.outcome === outcome)
      && (!s || [r.actorName, r.recordType, r.recordId, r.action, r.detail, r.ownerId && users.name(r.ownerId)]
        .some((v) => v && String(v).toLowerCase().includes(s))))
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((r) => ({ ...r, ownerName: r.ownerId ? users.name(r.ownerId) : '-' }));
  },
  /** Customer: who at SecureLife opened my records. */
  myRecordAccess() {
    const u = requireUser();
    return T.accessLog.where((r) => r.ownerId === u.id && r.actorId !== u.id && r.outcome === 'ALLOWED' && r.recordType !== 'ACCOUNT')
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50)
      .map(({ actorId, ...r }) => r);
  },
};

function startSession(user) {
  const t = Date.now();
  write('session', {
    id: newId(), userId: user.id, version: user.sessionVersion || 0, createdAt: t, lastActiveAt: t,
    expiresAt: t + SECURITY.absoluteHours * 3600 * 1000,
  });
  write('signedOutReason', null);
}

/** Customer: their own sign-ins, failed attempts, lockouts and password changes. */
audit.mySecurityActivity = () => {
  const u = requireUser();
  return T.accessLog.where((r) => r.recordType === 'ACCOUNT' && r.ownerId === u.id)
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20).map(({ actorId, ...r }) => r);
};

// =====================================================================================
// Notifications (replaces the Notification Service)
// =====================================================================================

function notify(userId, category, title, message, referenceType = null, referenceId = null) {
  if (!userId) return;
  T.notifications.insert({
    id: newId(), userId, category, title, message, referenceType, referenceId: referenceId == null ? null : String(referenceId),
    read: false, createdAt: now(),
  });
}

const money = (v) => `Rs ${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const notifications = {
  my(unreadOnly = false) {
    const u = requireUser();
    return T.notifications
      .where((n) => n.userId === u.id && (!unreadOnly || !n.read))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  unreadCount() {
    const u = currentUser();
    return u ? T.notifications.where((n) => n.userId === u.id && !n.read).length : 0;
  },
  markRead(id) {
    const u = requireUser();
    const n = T.notifications.find(id);
    if (n && n.userId === u.id && !n.read) T.notifications.update(id, { read: true });
  },
  markAllRead() {
    const u = requireUser();
    const rows = T.notifications.all().map((n) => (n.userId === u.id ? { ...n, read: true } : n));
    T.notifications.replaceAll(rows);
  },
  contact(form) {
    if (!form.name?.trim() || !EMAIL_RULE.test(form.email || '') || !form.subject?.trim()) {
      throw new AppError('Please enter your name, a valid email and a subject');
    }
    if ((form.message || '').trim().length < 10) throw new AppError('Message must be at least 10 characters');
    T.contacts.insert({ id: newId(), ...form, createdAt: now() });
    return 'Thank you! Our team will get back to you within 24 hours.';
  },
  contactMessages() {
    requireUser(['ADMIN']);
    return T.contacts.all().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
};

// =====================================================================================
// Auth & users (replaces the User Service)
// =====================================================================================

export const auth = {
  async register(form) {
    const email = (form.email || '').trim().toLowerCase();
    if (!form.fullName || form.fullName.trim().length < 2) throw new AppError('Please enter your full name');
    if (!EMAIL_RULE.test(email)) throw new AppError('Please enter a valid email address');
    if (!PHONE_RULE.test(form.phone || '')) throw new AppError('Phone must be a valid 10-digit Indian mobile number');
    checkPasswordPolicy(form.password, { email, fullName: form.fullName });
    if (!form.dateOfBirth) throw new AppError('Date of birth is required');
    if (ageOn(form.dateOfBirth) < 18) throw new AppError('You must be at least 18 years old to register');
    if (T.users.where((u) => u.email === email).length) throw new AppError('An account with this email already exists');
    const user = T.users.insert({
      id: nextSequence('user'),
      email,
      passwordHash: await hashPassword(form.password),
      sessionVersion: 0,
      fullName: form.fullName.trim(),
      phone: form.phone,
      role: 'CUSTOMER',
      active: true,
      customerCode: `CUST${nextSequence('customer', 100001)}`,
      dateOfBirth: form.dateOfBirth,
      gender: form.gender || null,
      kycStatus: 'PENDING',
      createdAt: now(),
    });
    startSession(user);
    notify(user.id, 'ACCOUNT', 'Welcome to SecureLife Insurance',
      `Your account has been created. Customer ID: ${user.customerCode}. Explore our plans and get covered in minutes.`);
    return publicUser(user);
  },

  /**
   * Lockout: after SECURITY.maxFailedLogins wrong passwords in a row the account is locked for SECURITY.lockMinutes
   * (the customer is notified). Unknown emails get the same message and take about as long, so the login form does
   * not reveal which emails have accounts.
   */
  async login(email, password) {
    const e = (email || '').trim().toLowerCase();
    const user = T.users.where((u) => u.email === e)[0];
    const invalid = 'Invalid email or password';
    if (!user) {
      await hashPassword(password || '', '00'.repeat(16)); // same work as a real check
      logAccess(null, 'LOGIN_FAILED', 'ACCOUNT', null, null, 'DENIED', `Unknown email ${e.replace(/^(.)[^@]*(@.*)$/, '$1•••$2')}`);
      throw new AppError(invalid);
    }
    const lockedFor = user.lockedUntil ? Date.parse(user.lockedUntil) - Date.now() : 0;
    if (lockedFor > 0) {
      logAccess(null, 'LOGIN_FAILED', 'ACCOUNT', user.id, user.id, 'DENIED', 'Attempt while the account is locked');
      throw new AppError(`Too many failed attempts. The account is locked for another ${Math.ceil(lockedFor / 60000)} minute(s).`);
    }
    const { ok, upgrade } = await verifyPassword(user.passwordHash, password || '', e);
    if (!ok) {
      const failed = (lockedFor < 0 ? 0 : user.failedLogins || 0) + 1; // a lock that has run out starts a fresh count
      const lock = failed >= SECURITY.maxFailedLogins;
      T.users.update(user.id, lock
        ? { failedLogins: 0, lockedUntil: new Date(Date.now() + SECURITY.lockMinutes * 60000).toISOString() }
        : { failedLogins: failed, lockedUntil: null });
      logAccess(null, lock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED', 'ACCOUNT', user.id, user.id, 'DENIED',
        lock ? `Locked for ${SECURITY.lockMinutes} minutes after ${failed} failed attempts` : `Wrong password (attempt ${failed} of ${SECURITY.maxFailedLogins})`);
      if (lock) {
        notify(user.id, 'ACCOUNT', 'Your account was locked',
          `We locked your account for ${SECURITY.lockMinutes} minutes after ${failed} failed login attempts. If this was not you, change your password after logging in, or contact support.`);
        throw new AppError(`Too many failed attempts. The account is locked for ${SECURITY.lockMinutes} minutes.`);
      }
      const left = SECURITY.maxFailedLogins - failed;
      throw new AppError(left <= 2 ? `${invalid}. ${left} attempt(s) left before the account is locked.` : invalid);
    }
    if (!user.active) throw new AppError('Your account is deactivated. Please contact support.');
    const updated = T.users.update(user.id, {
      lastLoginAt: now(), failedLogins: 0, lockedUntil: null,
      ...(upgrade ? { passwordHash: await hashPassword(password) } : {}), // old SHA-256 hashes become PBKDF2
    });
    startSession(updated);
    logAccess(publicUser(updated), 'LOGIN', 'ACCOUNT', user.id, user.id, 'ALLOWED', 'Signed in');
    return publicUser(updated);
  },

  logout() {
    const u = currentUser();
    if (u) logAccess(u, 'LOGOUT', 'ACCOUNT', u.id, u.id, 'ALLOWED', 'Signed out');
    write('session', null);
  },

  updateProfile(changes) {
    const u = requireUser();
    if (!changes.fullName || changes.fullName.trim().length < 2) throw new AppError('Please enter your full name');
    if (!PHONE_RULE.test(changes.phone || '')) throw new AppError('Phone must be a valid 10-digit Indian mobile number');
    if (changes.pincode && !/^\d{6}$/.test(changes.pincode)) throw new AppError('Pincode must be 6 digits');
    const allowed = ['fullName', 'phone', 'dateOfBirth', 'gender', 'occupation', 'addressLine', 'city', 'state', 'pincode'];
    const clean = Object.fromEntries(allowed.map((k) => [k, changes[k] ?? null]));
    return publicUser(T.users.update(u.id, clean));
  },

  async changePassword(currentPassword, newPassword) {
    const u = requireUser();
    const full = T.users.find(u.id);
    if (!(await verifyPassword(full.passwordHash, currentPassword || '', full.email)).ok) {
      logAccess(u, 'PASSWORD_CHANGE', 'ACCOUNT', u.id, u.id, 'DENIED', 'Current password was wrong');
      throw new AppError('Current password is incorrect');
    }
    checkPasswordPolicy(newPassword, full);
    const previous = [full.passwordHash, ...(full.passwordHistory || [])].slice(0, SECURITY.passwordHistory);
    for (const old of previous) {
      if ((await verifyPassword(old, newPassword, full.email)).ok) {
        throw new AppError(`Please choose a password you have not used for your last ${SECURITY.passwordHistory} passwords.`);
      }
    }
    // A new session version signs the account out everywhere else; this tab gets a fresh session.
    const updated = T.users.update(u.id, {
      passwordHash: await hashPassword(newPassword), passwordHistory: previous,
      sessionVersion: (full.sessionVersion || 0) + 1, passwordChangedAt: now(),
    });
    startSession(updated);
    logAccess(u, 'PASSWORD_CHANGE', 'ACCOUNT', u.id, u.id, 'ALLOWED', 'Password changed; other sessions signed out');
    notify(u.id, 'ACCOUNT', 'Your password was changed',
      'Your SecureLife password was just changed and other sessions were signed out. If this was not you, contact support immediately.');
  },
};

export const users = {
  list({ role = 'CUSTOMER', search = '' } = {}) {
    const me = requireUser(['ADMIN', 'AGENT']);
    const s = search.trim().toLowerCase();
    return T.users
      .where((u) => (!role || u.role === role) && (!s || u.fullName.toLowerCase().includes(s) || u.email.includes(s)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(publicUser)
      .map((u) => (me.role === 'AGENT' && u.role === 'CUSTOMER'
        ? { ...u, email: maskEmail(u.email), phone: maskPhone(u.phone), kyc: u.kyc ? { status: u.kyc.status } : null, masked: true }
        : u));
  },
  setActive(id, active) {
    const me = requireUser(['ADMIN']);
    if (me.id === id && !active) throw new AppError('You cannot deactivate your own account');
    const target = T.users.find(id);
    logAccess(me, active ? 'ACTIVATE' : 'DEACTIVATE', 'ACCOUNT', id, id, 'ALLOWED', active ? 'Account activated' : 'Account deactivated; sessions ended');
    return publicUser(T.users.update(id, { active, ...(active ? {} : { sessionVersion: (target?.sessionVersion || 0) + 1 }) }));
  },
  /** Admin: lifts a lockout after the customer has been verified, e.g. by phone. */
  unlock(id) {
    const me = requireUser(['ADMIN']);
    logAccess(me, 'UNLOCK', 'ACCOUNT', id, id, 'ALLOWED', 'Lockout removed by an administrator');
    notify(id, 'ACCOUNT', 'Your account was unlocked', 'A SecureLife administrator unlocked your account. You can log in again.');
    return publicUser(T.users.update(id, { lockedUntil: null, failedLogins: 0 }));
  },
  setKyc(id, kycStatus, remarks = '') {
    return kyc.review(id, kycStatus === 'VERIFIED' ? 'VERIFY' : 'REJECT', remarks || 'Checked by KYC officer');
  },
  async createStaff(form) {
    requireUser(['ADMIN']);
    const email = (form.email || '').trim().toLowerCase();
    if (!form.fullName?.trim()) throw new AppError('Name is required');
    if (!EMAIL_RULE.test(email)) throw new AppError('Please enter a valid email address');
    if (!PHONE_RULE.test(form.phone || '')) throw new AppError('Phone must be a valid 10-digit Indian mobile number');
    checkPasswordPolicy(form.password, { email, fullName: form.fullName });
    if (T.users.where((u) => u.email === email).length) throw new AppError('An account with this email already exists');
    const user = T.users.insert({
      id: nextSequence('user'), email, passwordHash: await hashPassword(form.password), fullName: form.fullName.trim(),
      phone: form.phone, role: form.role === 'ADMIN' ? 'ADMIN' : 'AGENT', active: true, createdAt: now(),
    });
    return publicUser(user);
  },
  name(id) {
    return T.users.find(id)?.fullName || `#${id}`;
  },
};

// =====================================================================================
// Catalog (replaces the Insurance Catalog Service)
// =====================================================================================

export const catalog = {
  categories() {
    const products = T.products.all();
    return read('categories', SEED_CATEGORIES)
      .slice()
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({ ...c, productCount: products.filter((p) => p.active && p.categoryCode === c.code).length }));
  },
  category(code) {
    const c = catalog.categories().find((x) => x.code === String(code).toUpperCase());
    if (!c) throw new AppError(`Insurance category ${code} not found`);
    return { category: c, products: catalog.products({ category: c.code }), claimTypes: claimTypesFor(c.code) };
  },
  products({ category = '', search = '', includeInactive = false } = {}) {
    const s = search.trim().toLowerCase();
    const order = Object.fromEntries(SEED_CATEGORIES.map((c) => [c.code, c.displayOrder]));
    return T.products
      .where((p) => (includeInactive || p.active) && (!category || p.categoryCode === category)
        && (!s || p.name.toLowerCase().includes(s) || p.description.toLowerCase().includes(s)))
      .sort((a, b) => (order[a.categoryCode] - order[b.categoryCode]) || a.name.localeCompare(b.name));
  },
  product(id) {
    const p = T.products.find(id);
    if (!p) throw new AppError('Insurance product not found');
    return p;
  },
  compare(ids) {
    if (ids.length < 2 || ids.length > 4) throw new AppError('Select between 2 and 4 plans to compare');
    const list = ids.map((id) => catalog.product(id));
    if (new Set(list.map((p) => p.categoryCode)).size > 1) {
      throw new AppError('Only plans from the same insurance category can be compared');
    }
    return list;
  },
  quote(productId, request) {
    return calculatePremium(catalog.product(productId), request);
  },
  saveProduct(form) {
    requireUser(['ADMIN']);
    const code = (form.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_]{3,40}$/.test(code)) throw new AppError('Code must be 3-40 upper case letters, digits or _');
    if (!form.name?.trim()) throw new AppError('Name is required');
    const num = (k) => Number(form[k]);
    if (!(num('baseRate') > 0)) throw new AppError('Base rate must be greater than 0');
    if (!(num('minSumInsured') > 0) || num('minSumInsured') > num('maxSumInsured')) throw new AppError('Check the sum insured limits');
    if (!(num('minTermYears') > 0) || num('minTermYears') > num('maxTermYears')) throw new AppError('Check the policy term limits');
    if (num('minEntryAge') < 0 || num('minEntryAge') > num('maxEntryAge')) throw new AppError('Check the entry age limits');
    const duplicate = T.products.where((p) => p.code === code && String(p.id) !== String(form.id)).length;
    if (duplicate) throw new AppError(`A product with code ${code} already exists`);
    const record = {
      code, categoryCode: form.categoryCode, name: form.name.trim(), tagline: form.tagline || '', description: form.description || '',
      baseRate: num('baseRate'), minSumInsured: num('minSumInsured'), maxSumInsured: num('maxSumInsured'),
      minTermYears: num('minTermYears'), maxTermYears: num('maxTermYears'), minEntryAge: num('minEntryAge'),
      maxEntryAge: num('maxEntryAge'), waitingPeriodDays: num('waitingPeriodDays') || 0,
      features: (form.features || []).map((f) => f.trim()).filter(Boolean),
      popular: !!form.popular, active: !!form.active,
      inclusions: (form.inclusions || []).filter((c) => c.title?.trim()),
      exclusions: (form.exclusions || []).filter((c) => c.title?.trim()),
    };
    if (form.id) return T.products.update(form.id, record);
    return T.products.insert({ id: nextSequence('product', 100), ...record, createdAt: now() });
  },
  setProductActive(id, active) {
    requireUser(['ADMIN']);
    return T.products.update(id, { active });
  },
};

// =====================================================================================
// Policies (replaces the Policy Service)
// =====================================================================================

const PREFIX = { LIFE: 'LIF', HEALTH: 'HLT', VEHICLE: 'VEH', HOME: 'HOM', TRAVEL: 'TRV' };
const PERIOD_MONTHS = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, ANNUAL: 12, SINGLE: 12 };

function decoratePolicy(p) {
  const out = { ...p, renewable: isRenewable(p), claimable: ['ACTIVE', 'RENEWAL_PENDING'].includes(p.status) };
  if (currentUser()?.role === 'CUSTOMER') delete out.uwSuggestion; // internal underwriting note
  return out;
}

function isRenewable(p) {
  if (p.categoryCode === 'TRAVEL' || !p.endDate) return false;
  const t = today();
  return (p.status === 'ACTIVE' && p.endDate <= addDays(t, RENEWAL_WINDOW_DAYS))
    || (p.status === 'EXPIRED' && p.endDate >= addDays(t, -GRACE_DAYS));
}

function movePolicy(p, to, by, remarks) {
  if (!POLICY_TRANSITIONS[p.status].includes(to)) {
    throw new AppError(`Policy cannot move from ${p.status} to ${to}`);
  }
  p.history = [...(p.history || []), { from: p.status, to, by: by?.id ?? null, byRole: by?.role ?? 'SYSTEM', remarks, at: now() }];
  p.status = to;
}

function coverDates(p, start) {
  const end = p.categoryCode === 'TRAVEL' ? addDays(start, Math.max(1, p.tripDays || 1) - 1) : addDays(addYears(start, p.termYears), -1);
  const due = addMonths(start, PERIOD_MONTHS[p.paymentFrequency]);
  return { startDate: start, endDate: end, nextDueDate: p.categoryCode === 'TRAVEL' || due > end ? null : due };
}

function savePolicy(p) {
  return T.policies.update(p.id, p);
}

function underwritingReferral(p) {
  const age = ageOn(p.insured.dob);
  const si = p.sumInsured;
  switch (p.categoryCode) {
    case 'LIFE':
      if (si > 20000000) return 'Sum assured above Rs 2 crore';
      if (age > 50 && si > 5000000) return 'Age above 50 with cover above Rs 50 lakh';
      if (p.insured.smoker && si > 10000000) return 'Tobacco user with cover above Rs 1 crore';
      return null;
    case 'HEALTH':
      return age >= 60 && si > 1000000 ? 'Insured aged 60+ with cover above Rs 10 lakh' : null;
    case 'VEHICLE':
      return (p.riskDetails?.vehicleAge ?? 0) > 10 && p.productCode !== 'VEHICLE_THIRD_PARTY' ? 'Vehicle older than 10 years' : null;
    case 'HOME':
      return si > 50000000 ? 'Property value above Rs 5 crore' : null;
    default:
      return null;
  }
}

function validateApplication(category, form, risk) {
  if (!form.insuredName?.trim()) throw new AppError('Name of the insured person is required');
  if (!form.insuredDob) throw new AppError('Date of birth of the insured person is required');
  const nominees = form.beneficiaries || [];
  if (category === 'LIFE' && nominees.length === 0) throw new AppError('At least one nominee is required for life insurance');
  if (nominees.length) {
    if (nominees.some((n) => !n.fullName?.trim())) throw new AppError('Every nominee needs a name');
    const total = nominees.reduce((s, n) => s + Number(n.sharePercent || 0), 0);
    if (Math.round(total) !== 100) throw new AppError('Nominee shares must add up to 100%');
  }
  if (category === 'VEHICLE') {
    const reg = String(risk.registrationNumber || '').replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(reg)) {
      throw new AppError('A valid vehicle registration number is required (e.g. MH12AB1234)');
    }
    risk.registrationNumber = reg;
    if (!risk.make?.trim() || !risk.model?.trim()) throw new AppError('Vehicle make and model are required');
  }
  if (category === 'HOME' && !risk.propertyAddress?.trim()) throw new AppError('Property address is required');
  if (category === 'TRAVEL') {
    if (!risk.destination?.trim()) throw new AppError('Destination is required');
    if (!risk.tripStartDate || risk.tripStartDate < today()) throw new AppError('Trip start date cannot be in the past');
  }
}

function applicationValidation(product, form, risk, u, referral, selfId = null) {
  const customer = T.users.find(u.id);
  const mine = T.policies.where((x) => x.customerId === u.id && x.id !== selfId);
  const all = T.policies.where((x) => x.id !== selfId);
  return runApplicationRules({ product, form, risk, customer, mine, all, referral });
}

const QUOTE_VALID_DAYS = 30;

/** Normalised cover details: a saved quote's price applies only if these are unchanged. */
function quoteKey(product, r) {
  const cat = product.categoryCode;
  return JSON.stringify([
    Number(r.sumInsured), cat === 'TRAVEL' ? 1 : Number(r.termYears),
    ['LIFE', 'HEALTH', 'TRAVEL'].includes(cat) ? Number(r.age) : null,
    ['LIFE', 'HEALTH'].includes(cat) && !!r.smoker, Number(r.members || 1),
    cat === 'VEHICLE' ? Number(r.vehicleAge || 0) : null, cat === 'TRAVEL' ? Number(r.tripDays) : null,
    cat === 'TRAVEL' ? 'SINGLE' : r.paymentFrequency || 'ANNUAL', cat === 'LIFE' ? [...(r.riders || [])].sort() : [],
  ]);
}

/** A saved quote holds its price for QUOTE_VALID_DAYS. Returns null when the cover details were changed. */
function lockedQuote(quoteId, u, product, request) {
  const q = T.quotes.find(quoteId);
  if (!q || q.customerId !== u.id || q.productId !== product.id) throw new AppError('Quote not found');
  if (q.policyId) throw new AppError(`Quote ${q.quoteNumber} has already been used for an application`);
  if (q.validUntil < today()) throw new AppError(`Quote ${q.quoteNumber} expired on ${q.validUntil}. Please get a new quote.`);
  return quoteKey(product, q.request) === quoteKey(product, request) ? q : null;
}

const quoteStatus = (q) => (q.policyId ? 'CONVERTED' : q.validUntil < today() ? 'EXPIRED' : 'OPEN');

export const quotes = {
  validDays: QUOTE_VALID_DAYS,
  /** Prices one plan for the given cover and saves it as a quote (price held for 30 days). */
  create(productId, request) {
    const u = requireUser(['CUSTOMER']);
    const product = catalog.product(productId);
    const premium = calculatePremium(product, request);
    const customer = T.users.find(u.id);
    const referral = underwritingReferral({
      categoryCode: product.categoryCode, productCode: product.code, sumInsured: premium.sumInsured,
      insured: { dob: addYears(today(), -(Number(request.age) || 30)), smoker: !!request.smoker }, riskDetails: { vehicleAge: request.vehicleAge },
    });
    const eligibility = summarise([
      customer.kycStatus === 'VERIFIED' || premium.sumInsured <= 1000000
        ? { code: 'KYC', label: 'KYC', result: 'PASS', detail: customer.kycStatus === 'VERIFIED' ? 'Identity verified' : 'KYC can be completed later for this amount' }
        : { code: 'KYC', label: 'KYC', result: 'WARN', detail: 'Cover above Rs 10 lakh needs verified KYC before it is issued' },
      referral
        ? { code: 'UNDERWRITING', label: 'Underwriting', result: 'WARN', detail: `An underwriter reviews this cover before you pay (${referral})` }
        : { code: 'UNDERWRITING', label: 'Underwriting', result: 'PASS', detail: 'Within automatic approval limits' },
    ]);
    const q = T.quotes.insert({
      id: newId(),
      quoteNumber: `QTE-${new Date().getFullYear()}-${nextSequence('quote', 700001)}`,
      customerId: u.id, productId: product.id, productName: product.name, productCode: product.code, categoryCode: product.categoryCode,
      request, premium, eligibility, createdAt: now(), validUntil: addDays(today(), QUOTE_VALID_DAYS), policyId: null,
    });
    return { ...q, status: 'OPEN' };
  },
  /** Prices every plan in a category for the same cover, cheapest first (nothing is saved). */
  compare(category, request) {
    requireUser(['CUSTOMER']);
    return catalog.products({ category }).map((p) => {
      try {
        const termYears = Math.min(Math.max(Number(request.termYears) || p.minTermYears, p.minTermYears), p.maxTermYears);
        return { product: p, request: { ...request, termYears }, premium: calculatePremium(p, { ...request, termYears }) };
      } catch (e) {
        return { product: p, error: e.message };
      }
    }).sort((a, b) => (a.error ? 1 : 0) - (b.error ? 1 : 0) || (a.premium?.totalAnnualPremium || 0) - (b.premium?.totalAnnualPremium || 0));
  },
  my() {
    const u = requireUser(['CUSTOMER']);
    return T.quotes.where((q) => q.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((q) => ({ ...q, status: quoteStatus(q) }));
  },
  get(id) {
    const q = T.quotes.find(id);
    if (!q) throw new AppError('Quote not found');
    requireOwnerOrStaff(q.customerId, 'QUOTE', q.quoteNumber);
    return { ...q, status: quoteStatus(q) };
  },
  remove(id) {
    const u = requireUser(['CUSTOMER']);
    const q = T.quotes.find(id);
    if (q && q.customerId === u.id && !q.policyId) T.quotes.delete(id);
  },
};

export const policies = {
  /** Live policy validation for the application form (nothing is saved). Form errors come back as one FAIL. */
  precheck(form) {
    const u = requireUser(['CUSTOMER']);
    try {
      const product = catalog.product(form.productId);
      const risk = { ...(form.riskDetails || {}) };
      if (product.categoryCode === 'VEHICLE') risk.vehicleAge = Number(form.vehicleAge || 0);
      validateApplication(product.categoryCode, form, risk);
      const age = ageOn(form.insuredDob || today());
      const quote = calculatePremium(product, { ...form, age, riders: form.riders || [] });
      const referral = underwritingReferral({ categoryCode: product.categoryCode, productCode: product.code, sumInsured: quote.sumInsured,
        insured: { dob: form.insuredDob, smoker: !!form.smoker }, riskDetails: risk });
      return applicationValidation(product, { ...form, sumInsured: quote.sumInsured }, risk, u, referral);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return summarise([{ code: 'FORM', label: 'Application form', result: 'FAIL', detail: e.message }]);
    }
  },

  /** Purchase steps 5-7: application form, nominees, server-side pricing, auto underwriting. */
  apply(form) {
    const u = requireUser(['CUSTOMER']);
    const product = catalog.product(form.productId);
    const age = ageOn(form.insuredDob || today());
    const risk = { ...(form.riskDetails || {}) };
    if (product.categoryCode === 'VEHICLE') risk.vehicleAge = Number(form.vehicleAge || 0);
    validateApplication(product.categoryCode, form, risk);
    const request = {
      sumInsured: form.sumInsured, termYears: form.termYears, age, smoker: form.smoker, members: form.members,
      vehicleAge: form.vehicleAge, tripDays: form.tripDays, paymentFrequency: form.paymentFrequency, riders: form.riders || [],
    };
    let quote = calculatePremium(product, request);
    const saved = form.quoteId ? lockedQuote(form.quoteId, u, product, request) : null;
    if (saved) quote = saved.premium; // price held from the saved quote
    // Policy validation before anything is stored: a FAIL refuses the application.
    const draft = { categoryCode: product.categoryCode, productCode: product.code, sumInsured: quote.sumInsured,
      insured: { dob: form.insuredDob, smoker: !!form.smoker }, riskDetails: risk };
    const validation = applicationValidation(product, { ...form, sumInsured: quote.sumInsured }, risk, u, underwritingReferral(draft));
    if (validation.result === 'FAIL') throw new AppError(`Application cannot be accepted: ${validation.failures.join('; ')}`);
    const p = T.policies.insert({
      id: nextSequence('policy', 1001),
      applicationNumber: `APP-${new Date().getFullYear()}-${nextSequence('application', 500001)}`,
      policyNumber: null,
      customerId: u.id,
      customerName: u.fullName,
      productId: product.id,
      productCode: product.code,
      productName: product.name,
      categoryCode: product.categoryCode,
      sumInsured: quote.sumInsured,
      termYears: quote.termYears,
      tripDays: quote.tripDays,
      paymentFrequency: quote.paymentFrequency,
      premiumAmount: quote.installmentPremium,
      annualPremium: quote.totalAnnualPremium,
      status: 'DRAFT',
      startDate: null, endDate: null, nextDueDate: null,
      insured: {
        name: form.insuredName.trim(), dob: form.insuredDob, gender: form.insuredGender || null,
        relation: form.insuredRelation || 'SELF', smoker: !!form.smoker, members: Number(form.members || 1),
        riders: form.riders || [],
      },
      riskDetails: risk,
      quote,
      quoteNumber: saved?.quoteNumber || null,
      validation,
      beneficiaries: (form.beneficiaries || []).map((b) => ({ ...b, id: newId(), sharePercent: Number(b.sharePercent) })),
      renewalCount: 0,
      history: [{ from: null, to: 'DRAFT', by: u.id, byRole: u.role, remarks: 'Application created', at: now() }],
      createdAt: now(),
    });
    if (saved) T.quotes.update(saved.id, { policyId: p.id, convertedAt: now() });
    if (!form.saveAsDraft) return policies.submit(p.id);
    return decoratePolicy(p);
  },

  submit(id) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(id);
    if (!p || p.customerId !== u.id) throw new AppError('Policy not found');
    if (p.status !== 'DRAFT') throw new AppError('Only draft applications can be submitted');
    // Re-validated at submission: a draft may be days old and other policies may have changed.
    p.validation = applicationValidation(catalog.product(p.productId), {
      insuredName: p.insured.name, insuredDob: p.insured.dob, insuredRelation: p.insured.relation,
      beneficiaries: p.beneficiaries, sumInsured: p.sumInsured,
    }, p.riskDetails || {}, u, underwritingReferral(p), p.id);
    if (p.validation.result === 'FAIL') {
      savePolicy(p);
      throw new AppError(`Application cannot be accepted: ${p.validation.failures.join('; ')}`);
    }
    p.submittedAt = now();
    movePolicy(p, 'APPLICATION_SUBMITTED', u, 'Application submitted');
    const reason = p.validation.result === 'REVIEW' ? p.validation.warnings.join('; ') : null;
    if (reason) {
      movePolicy(p, 'UNDER_REVIEW', null, `Referred to underwriter: ${reason}`);
      notify(p.customerId, 'POLICY', 'Application under review',
        `Your application ${p.applicationNumber} for ${p.productName} has been referred to our underwriter. We will update you shortly.`, 'POLICY', p.id);
    } else {
      movePolicy(p, 'PAYMENT_PENDING', null, 'Auto-approved by underwriting rules');
      notify(p.customerId, 'POLICY', 'Application approved - payment pending',
        `Your application ${p.applicationNumber} for ${p.productName} is approved. Pay ${money(p.premiumAmount)} to activate your policy.`, 'POLICY', p.id);
    }
    return decoratePolicy(savePolicy(p));
  },

  my(status) {
    const u = requireUser();
    return T.policies
      .where((p) => p.customerId === u.id && (!status || p.status === status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(decoratePolicy);
  },

  get(id) {
    const p = T.policies.find(id);
    if (!p) throw new AppError('Policy not found');
    requireOwnerOrStaff(p.customerId, 'POLICY', p.policyNumber || p.applicationNumber);
    return decoratePolicy(p);
  },

  search({ status = '', category = '', search = '', customerId = '' } = {}) {
    requireUser(['ADMIN', 'AGENT']);
    const s = search.trim().toLowerCase();
    return T.policies
      .where((p) => (!status || p.status === status) && (!category || p.categoryCode === category)
        && (!customerId || String(p.customerId) === String(customerId))
        && (!s || [p.policyNumber, p.applicationNumber, p.productName, p.insured.name, p.customerName]
          .some((v) => v && v.toLowerCase().includes(s))))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(decoratePolicy);
  },

  requestRenewal(id) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(id);
    if (!p || p.customerId !== u.id) throw new AppError('Policy not found');
    if (!isRenewable(p)) {
      throw new AppError(p.categoryCode === 'TRAVEL'
        ? 'Single-trip travel policies cannot be renewed. Please buy a new policy.'
        : `Renewal is available from ${RENEWAL_WINDOW_DAYS} days before expiry until ${GRACE_DAYS} days after expiry`);
    }
    const product = catalog.product(p.productId);
    const vehicleAge = p.categoryCode === 'VEHICLE'
      ? Math.min(25, (p.riskDetails.vehicleAge || 0) + p.termYears * (p.renewalCount + 1)) : null;
    const quote = calculatePremium({ ...product, active: true }, {
      sumInsured: p.sumInsured, termYears: p.termYears, age: ageOn(p.insured.dob), smoker: p.insured.smoker,
      members: p.insured.members, vehicleAge, paymentFrequency: p.paymentFrequency, riders: p.insured.riders,
    });
    p.premiumAmount = quote.installmentPremium;
    p.annualPremium = quote.totalAnnualPremium;
    movePolicy(p, 'RENEWAL_PENDING', u, `Renewal requested, premium ${quote.installmentPremium}`);
    notify(p.customerId, 'POLICY', 'Renewal premium ready',
      `Your renewal premium for policy ${p.policyNumber} is ${money(p.premiumAmount)}. Pay now to continue your cover without a break.`, 'POLICY', p.id);
    return decoratePolicy(savePolicy(p));
  },

  cancel(id, reason) {
    const u = requireUser();
    const p = T.policies.find(id);
    if (!p) throw new AppError('Policy not found');
    if (u.role !== 'ADMIN' && p.customerId !== u.id) throw new AppError('You can only cancel your own policies');
    if (!reason || reason.trim().length < 5) throw new AppError('Please give a reason (at least 5 characters)');
    if (['CANCELLED', 'EXPIRED'].includes(p.status)) throw new AppError(`Policy is already ${p.status.toLowerCase()}`);
    let refund = 0;
    if (['ACTIVE', 'RENEWAL_PENDING', 'SUSPENDED'].includes(p.status)) {
      const t = today();
      const tripStarted = p.categoryCode === 'TRAVEL' && t >= p.startDate;
      if (!tripStarted) {
        const freeLook = p.renewalCount === 0 && p.activatedAt && diffDays(p.activatedAt.slice(0, 10), t) <= FREE_LOOK_DAYS;
        const periodEnd = p.nextDueDate ? addDays(p.nextDueDate, -1) : p.endDate;
        let periodStart = p.categoryCode === 'TRAVEL' ? p.startDate
          : addMonths(addDays(periodEnd, 1), -PERIOD_MONTHS[p.paymentFrequency]);
        if (periodStart < p.startDate) periodStart = p.startDate;
        refund = payments.refund(p, { paidAmount: p.premiumAmount, periodStart, periodEnd, freeLook: freeLook || p.categoryCode === 'TRAVEL', reason });
      }
    }
    p.cancelledAt = now();
    p.cancellationReason = reason.trim();
    p.refundAmount = refund;
    movePolicy(p, 'CANCELLED', u, reason.trim());
    notify(p.customerId, 'POLICY', 'Policy cancelled',
      `Policy ${p.policyNumber || p.applicationNumber} has been cancelled. Refund: ${money(refund)}.`, 'POLICY', p.id);
    return decoratePolicy(savePolicy(p));
  },

  review(id, decision, notes) {
    const u = requireUser(['ADMIN']);
    const p = T.policies.find(id);
    if (!p || p.status !== 'UNDER_REVIEW') throw new AppError('Only applications UNDER_REVIEW can be reviewed');
    const needsKyc = p.validation?.checks?.some((k) => k.code === 'KYC' && k.result === 'WARN');
    if (decision === 'APPROVE' && needsKyc && T.users.find(p.customerId)?.kycStatus !== 'VERIFIED') {
      throw new AppError("This cover needs verified KYC. Verify the customer's KYC (Customers > KYC) before approving.");
    }
    p.review = { notes, by: u.id, at: now() };
    if (decision === 'APPROVE') {
      movePolicy(p, 'PAYMENT_PENDING', u, `Underwriting approved. ${notes || ''}`.trim());
      notify(p.customerId, 'POLICY', 'Underwriting approved',
        `Your application for ${p.productName} has been approved. Please pay ${money(p.premiumAmount)} to activate cover.`, 'POLICY', p.id);
    } else {
      p.cancelledAt = now();
      p.cancellationReason = `Application declined by underwriter: ${notes || '-'}`;
      movePolicy(p, 'CANCELLED', u, `Underwriting declined. ${notes || ''}`.trim());
      notify(p.customerId, 'POLICY', 'Application declined',
        `We are unable to offer cover for ${p.productName}. ${notes || ''}`, 'POLICY', p.id);
    }
    return decoratePolicy(savePolicy(p));
  },

  suspend(id, remarks) {
    const u = requireUser(['ADMIN']);
    const p = T.policies.find(id);
    movePolicy(p, 'SUSPENDED', u, remarks);
    notify(p.customerId, 'POLICY', 'Policy suspended', `Policy ${p.policyNumber} has been suspended. ${remarks || ''}`, 'POLICY', p.id);
    return decoratePolicy(savePolicy(p));
  },

  reinstate(id, remarks) {
    const u = requireUser(['ADMIN']);
    const p = T.policies.find(id);
    if (p.status !== 'SUSPENDED') throw new AppError('Only suspended policies can be reinstated');
    movePolicy(p, 'ACTIVE', u, remarks);
    notify(p.customerId, 'POLICY', 'Policy reinstated', `Policy ${p.policyNumber} is active again.`, 'POLICY', p.id);
    return decoratePolicy(savePolicy(p));
  },

  /** What can be paid on this policy right now (first premium, renewal or instalment). */
  payable(id) {
    const p = T.policies.find(id);
    if (!p) throw new AppError('Policy not found');
    if (p.status === 'PAYMENT_PENDING') {
      return { policy: p, amount: p.premiumAmount, paymentType: 'PREMIUM', action: 'ACTIVATE', label: 'First premium' };
    }
    if (p.status === 'RENEWAL_PENDING') {
      return { policy: p, amount: p.premiumAmount, paymentType: 'RENEWAL', action: 'RENEW', label: 'Renewal premium' };
    }
    if (p.status === 'ACTIVE' && p.nextDueDate && p.nextDueDate <= addDays(today(), 30)) {
      return { policy: p, amount: p.premiumAmount, paymentType: 'PREMIUM', action: 'INSTALLMENT', label: `Instalment due ${p.nextDueDate}` };
    }
    throw new AppError('No premium is due on this policy right now');
  },

  /** Steps 9-10: activate / renew / advance instalment after a successful payment. */
  paymentConfirmed(id, paymentRef, action) {
    const p = T.policies.find(id);
    const t = today();
    if (action === 'ACTIVATE') {
      p.policyNumber = `${PREFIX[p.categoryCode] || 'POL'}-${new Date().getFullYear()}-${nextSequence('policyNumber', 10000001)}`;
      let start = t;
      if (p.categoryCode === 'TRAVEL' && p.riskDetails.tripStartDate > t) start = p.riskDetails.tripStartDate;
      Object.assign(p, coverDates(p, start));
      p.activatedAt = now();
      movePolicy(p, 'ACTIVE', null, `Activated after payment ${paymentRef}`);
      notify(p.customerId, 'POLICY', `Policy issued: ${p.policyNumber}`,
        `Congratulations! Your ${p.productName} policy ${p.policyNumber} is active from ${p.startDate} to ${p.endDate}. Download your policy document from Policy Documents.`, 'POLICY', p.id);
    } else if (action === 'RENEW') {
      const start = p.endDate < t ? t : addDays(p.endDate, 1);
      Object.assign(p, coverDates(p, start));
      p.renewalCount += 1;
      p.renewalReminderSent = false;
      movePolicy(p, 'ACTIVE', null, `Renewed after payment ${paymentRef}`);
      notify(p.customerId, 'POLICY', 'Policy renewed', `Policy ${p.policyNumber} has been renewed until ${p.endDate}.`, 'POLICY', p.id);
    } else if (action === 'INSTALLMENT') {
      const next = addMonths(p.nextDueDate, PERIOD_MONTHS[p.paymentFrequency]);
      p.nextDueDate = next > p.endDate ? null : next;
    }
    p.lastPaymentRef = paymentRef;
    return savePolicy(p);
  },

  /** Daily job: expire ended policies and send renewal reminders. Runs when the app starts. */
  runLifecycle() {
    const t = today();
    let expired = 0;
    let reminders = 0;
    T.policies.all().forEach((p) => {
      let changed = false;
      if (p.status === 'ACTIVE' && p.endDate < t) {
        movePolicy(p, 'EXPIRED', null, `Cover period ended on ${p.endDate}`);
        notify(p.customerId, 'POLICY', 'Policy expired',
          `Your policy ${p.policyNumber} expired on ${p.endDate}. You can still renew it within ${GRACE_DAYS} days.`, 'POLICY', p.id);
        expired += 1;
        changed = true;
      } else if (p.status === 'RENEWAL_PENDING' && p.endDate < addDays(t, -GRACE_DAYS)) {
        movePolicy(p, 'EXPIRED', null, 'Renewal not paid within grace period');
        expired += 1;
        changed = true;
      } else if (p.status === 'ACTIVE' && p.categoryCode !== 'TRAVEL' && !p.renewalReminderSent
        && p.endDate <= addDays(t, REMINDER_DAYS)) {
        p.renewalReminderSent = true;
        notify(p.customerId, 'POLICY', 'Renewal reminder',
          `Your policy ${p.policyNumber} expires on ${p.endDate}. Renew now to stay protected.`, 'POLICY', p.id);
        reminders += 1;
        changed = true;
      }
      if (changed) savePolicy(p);
    });
    return { expired, reminders };
  },
};

// =====================================================================================
// Payments (replaces the Payment Service) - the only place money moves
// =====================================================================================

function luhnValid(number) {
  if (!/^\d{12,19}$/.test(number)) return false;
  let sum = 0;
  let alt = false;
  for (let i = number.length - 1; i >= 0; i -= 1) {
    let n = Number(number[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const txnRef = (prefix) => `${prefix}${Date.now().toString().slice(-10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

/**
 * Mock payment gateway (no real money):
 * card 4111 1111 1111 1111 succeeds, card ending 0002 is declined, UPI fail@upi fails, bank FAIL fails.
 */
function mockCharge(method, form) {
  if (method === 'CARD') {
    const n = (form.cardNumber || '').replace(/\s/g, '');
    if (!luhnValid(n)) return { ok: false, reason: 'Invalid card number' };
    if (n.endsWith('0002')) return { ok: false, reason: 'Card declined by issuing bank' };
    return { ok: true };
  }
  if (method === 'UPI') return form.upiId?.toLowerCase() === 'fail@upi' ? { ok: false, reason: 'UPI payment was declined' } : { ok: true };
  if (method === 'NET_BANKING') return form.bankCode === 'FAIL' ? { ok: false, reason: 'Bank authentication failed' } : { ok: true };
  return { ok: false, reason: 'Unsupported payment method' };
}

function validateInstrument(method, form) {
  if (method === 'CARD') {
    if (!form.cardNumber || !form.cardHolderName?.trim() || !form.cardExpiry || !form.cvv) {
      throw new AppError('Card number, holder name, expiry and CVV are required');
    }
    const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(form.cardExpiry);
    if (!m) throw new AppError('Expiry must be in MM/YY format');
    if (`20${m[2]}-${m[1]}` < today().slice(0, 7)) throw new AppError('Card has expired');
    if (!/^\d{3,4}$/.test(form.cvv)) throw new AppError('CVV must be 3 or 4 digits');
  } else if (method === 'UPI') {
    if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(form.upiId || '')) throw new AppError('Enter a valid UPI ID');
  } else if (method === 'NET_BANKING') {
    if (!form.bankCode) throw new AppError('Please select your bank');
  } else {
    throw new AppError('Please choose a payment method');
  }
}

function maskInstrument(method, form) {
  if (method === 'CARD') return `**** ${form.cardNumber.replace(/\s/g, '').slice(-4)}`;
  if (method === 'UPI') return form.upiId;
  return form.bankCode;
}

export const payments = {
  /** Step 8 of the purchase flow (and renewals / instalments). */
  pay(policyId, method, form) {
    const u = requireUser(['CUSTOMER']);
    const due = policies.payable(policyId);
    if (due.policy.customerId !== u.id) throw new AppError('You can only pay premiums for your own policies');
    validateInstrument(method, form);
    const result = mockCharge(method, form);
    const txn = T.payments.insert({
      id: newId(),
      transactionRef: txnRef('TXN'),
      customerId: u.id,
      policyId: due.policy.id,
      policyNumber: due.policy.policyNumber,
      paymentType: due.paymentType,
      direction: 'INBOUND',
      amount: due.amount,
      paymentMethod: method,
      instrumentMasked: maskInstrument(method, form),
      status: result.ok ? 'SUCCESS' : 'FAILED',
      failureReason: result.ok ? null : result.reason,
      policyAction: due.action,
      description: `${due.label} - ${due.policy.productName}`,
      createdAt: now(),
    });
    if (!result.ok) {
      notify(u.id, 'PAYMENT', 'Payment failed',
        `Your payment of ${money(txn.amount)} could not be completed: ${result.reason}. Please try again.`, 'PAYMENT', txn.id);
      return txn;
    }
    const updated = policies.paymentConfirmed(due.policy.id, txn.transactionRef, due.action);
    const final = T.payments.update(txn.id, { policyNumber: updated.policyNumber });
    notify(u.id, 'PAYMENT', 'Payment successful',
      `We received ${money(txn.amount)} for ${updated.policyNumber || updated.applicationNumber}. Transaction: ${txn.transactionRef}.`, 'PAYMENT', txn.id);
    return final;
  },

  my() {
    const u = requireUser();
    return T.payments.where((t) => t.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  search({ type = '', status = '', search = '' } = {}) {
    requireUser(['ADMIN', 'AGENT']);
    const s = search.trim().toLowerCase();
    return T.payments
      .where((t) => (!type || t.paymentType === type) && (!status || t.status === status)
        && (!s || [t.transactionRef, t.policyNumber, t.claimNumber].some((v) => v && v.toLowerCase().includes(s))))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  /** Pro-rata refund for the unused part of the paid period (free-look: full premium minus Rs 100). */
  refund(policy, { paidAmount, periodStart, periodEnd, freeLook, reason }) {
    let amount;
    if (freeLook) {
      amount = Math.max(0, paidAmount - 100);
    } else {
      const total = diffDays(periodStart, periodEnd) + 1;
      const used = Math.max(0, diffDays(periodStart, today()));
      amount = total <= 0 ? 0 : (paidAmount * Math.max(0, total - used)) / total;
    }
    amount = round2(amount);
    const t = T.payments.insert({
      id: newId(), transactionRef: txnRef('RFD'), customerId: policy.customerId, policyId: policy.id,
      policyNumber: policy.policyNumber, paymentType: 'REFUND', direction: 'OUTBOUND', amount, paymentMethod: 'ORIGINAL_SOURCE',
      status: 'SUCCESS', description: `${freeLook ? 'Free-look' : 'Pro-rata'} refund on cancellation: ${reason}`, createdAt: now(),
    });
    if (amount > 0) {
      notify(policy.customerId, 'PAYMENT', 'Refund processed',
        `A refund of ${money(amount)} for policy ${policy.policyNumber} has been sent to your original payment method.`, 'PAYMENT', t.id);
    }
    return amount;
  },

  /** Claim settlement payout. Idempotent per claim. */
  settle(claim) {
    const existing = T.payments.where((t) => t.claimId === claim.id && t.paymentType === 'CLAIM_SETTLEMENT' && t.status === 'SUCCESS')[0];
    if (existing) return existing;
    return T.payments.insert({
      id: newId(), transactionRef: txnRef('STL'), customerId: claim.customerId, policyId: claim.policyId,
      policyNumber: claim.policyNumber, claimId: claim.id, claimNumber: claim.claimNumber, paymentType: 'CLAIM_SETTLEMENT',
      direction: 'OUTBOUND', amount: round2(claim.approvedAmount), paymentMethod: 'BANK_TRANSFER', status: 'SUCCESS',
      description: `Claim settlement for ${claim.claimNumber}`, createdAt: now(),
    });
  },
};

// =====================================================================================
// Claims (replaces the Claims Service)
// =====================================================================================

const TERM_ONLY = ['LIFE_TERM', 'LIFE_GROUP'];

/**
 * When the AI may approve a claim on its own. Anything outside these limits - and every rejection or partial
 * payment - waits for a Claims Officer. Set enabled: false to make every AI result a recommendation only.
 */
export const AI_AUTO_APPROVE = { enabled: true, maxAmount: 100000, minConfidence: 0.85 };
export const AI_ASSESSABLE = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'];
const AI_ACTOR = { id: null, role: 'AI_ASSESSOR' };

function moveClaim(c, to, by, remarks) {
  if (!CLAIM_TRANSITIONS[c.status].includes(to)) throw new AppError(`Claim cannot move from ${c.status} to ${to}`);
  c.history = [...c.history, { from: c.status, to, by: by.id, byRole: by.role, remarks, at: now() }];
  c.status = to;
}

function missingDocuments(c) {
  const uploaded = new Set(c.documents.map((d) => d.documentType));
  return [...new Set([...c.requiredDocuments, ...c.additionalDocumentsRequested])].filter((d) => !uploaded.has(d));
}

function decorateClaim(c) {
  const out = { ...c, missingDocuments: missingDocuments(c), claimTypeLabel: claimType(c.claimType)?.label };
  const u = currentUser();
  if (!u || !isStaff(u)) {
    // AI findings are internal working notes: customers only see the decision a person (or the guardrails) made.
    delete out.aiAssessment;
    delete out.aiAssessments;
    delete out.rejectionReview;
    delete out.triage;
    delete out.fraudReview;
    delete out.settlementCheck;
  }
  return out;
}

function approveClaim(c, amount, remarks, by) {
  c.approvedAmount = amount;
  c.adminRemarks = remarks || '';
  moveClaim(c, 'APPROVED', by, `Approved for ${money(amount)}${remarks ? `. ${remarks}` : ''}`);
  notify(c.customerId, 'CLAIM', `Claim approved: ${c.claimNumber}`,
    `Your claim ${c.claimNumber} has been approved for ${money(amount)}. Settlement will be processed shortly.`, 'CLAIM', c.id);
}

/** Everything the AI assessor gets to see. Contact details (email, phone, street address) are left out. */
function claimFileForAi(c) {
  const p = T.policies.find(c.policyId) || {};
  const cust = T.users.find(c.customerId) || {};
  const label = (code) => claimType(code)?.label || code;
  return {
    claim: {
      claimNumber: c.claimNumber, claimType: c.claimType, claimTypeLabel: label(c.claimType), status: c.status,
      incidentDate: c.incidentDate, incidentLocation: c.incidentLocation, description: c.description,
      hospitalName: c.hospitalName, insuredName: c.insuredName, claimedAmount: c.claimedAmount, filedAt: c.createdAt,
      requiredDocuments: [...new Set([...c.requiredDocuments, ...c.additionalDocumentsRequested])],
      missingDocuments: missingDocuments(c),
      // What the policy can still pay for this claim (remaining cover, co-pay, sub-limits, waiting period).
      quotation: p.id ? (({ available, maxPayable, estimatedPayable, deductions, warnings, notes }) => (
        { available, maxPayable, estimatedPayable, deductions, warnings, notes }))(
        quoteFor(p, { claimType: c.claimType, claimedAmount: c.claimedAmount, incidentDate: c.incidentDate, excludeClaimId: c.id })) : null,
    },
    policy: {
      policyNumber: p.policyNumber, productName: p.productName, productCode: p.productCode, categoryCode: p.categoryCode,
      status: p.status, startDate: p.startDate, endDate: p.endDate, sumInsured: p.sumInsured, premiumAmount: p.premiumAmount,
      paymentFrequency: p.paymentFrequency, nextDueDate: p.nextDueDate, insured: p.insured, riskDetails: p.riskDetails,
      statusHistory: (p.history || []).map((h) => ({ to: h.to, at: h.at, remarks: h.remarks })),
    },
    customer: {
      customerCode: cust.customerCode, fullName: cust.fullName, dateOfBirth: cust.dateOfBirth,
      age: cust.dateOfBirth ? ageOn(cust.dateOfBirth) : null, gender: cust.gender, occupation: cust.occupation,
      city: cust.city, state: cust.state, kycStatus: cust.kycStatus, customerSince: cust.createdAt, accountActive: cust.active,
    },
    previousClaims: T.claims.where((x) => x.customerId === c.customerId && x.id !== c.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((x) => ({
        claimNumber: x.claimNumber, claimTypeLabel: label(x.claimType), policyNumber: x.policyNumber, status: x.status,
        incidentDate: x.incidentDate, filedAt: x.createdAt, claimedAmount: x.claimedAmount, approvedAmount: x.approvedAmount,
        rejectionReason: x.rejectionReason || null, hospitalName: x.hospitalName, description: (x.description || '').slice(0, 300),
      })),
    documents: c.documents.map((ref) => {
      const d = T.documents.find(ref.documentId) || {};
      return {
        documentId: String(ref.documentId), documentType: ref.documentType, fileName: ref.fileName,
        contentType: d.contentType || '', blobName: d.blobName || null, dataUrl: d.blobName ? null : d.dataUrl || null,
      };
    }),
  };
}

/** Reasons the AI result may not be applied without a person. Empty list = safe to auto-approve. */
function claimValidation(p, form, excludeClaimId = null) {
  const type = claimType(form.claimType);
  let quote = null;
  if (type && type.category === p.categoryCode) {
    try {
      quote = quoteFor(p, { claimType: type.code, claimedAmount: Number(form.claimedAmount) || 0, incidentDate: form.incidentDate || today(), excludeClaimId });
    } catch { /* the checks below report the problem */ }
  }
  return validateClaim({
    policy: p, type, form, customer: T.users.find(p.customerId), quote,
    claims: T.claims.where((c) => c.policyId === p.id && c.id !== excludeClaimId),
  });
}

function autoApproveBlockers(c, a, snapshot) {
  if (a.recommendation !== 'APPROVE') {
    return [`AI recommends ${a.recommendation.replace(/_/g, ' ').toLowerCase()} - a Claims Officer decides`];
  }
  const b = [];
  const missing = missingDocuments(c);
  if (!AI_AUTO_APPROVE.enabled) b.push('Automatic approval is turned off');
  if (c.status !== snapshot.status || c.documents.length !== snapshot.documents) b.push('The claim changed while it was being assessed');
  if (!AI_ASSESSABLE.includes(c.status)) b.push(`Claim is ${c.status.replace(/_/g, ' ').toLowerCase()}`);
  if (missing.length) b.push(`Missing documents: ${missing.join(', ')}`);
  if (!c.documents.length) b.push('No documents were uploaded');
  const unread = a.documentsRead.filter((d) => !d.read);
  if (unread.length) b.push(`AI could not read: ${unread.map((d) => d.fileName).join(', ')}`);
  if (a.confidence < AI_AUTO_APPROVE.minConfidence) {
    b.push(`Confidence ${Math.round(a.confidence * 100)}% is below ${Math.round(AI_AUTO_APPROVE.minConfidence * 100)}%`);
  }
  if (a.redFlags.length) b.push(`${a.redFlags.length} red flag(s) raised`);
  const weak = a.checks.filter((k) => k.result === 'FAIL' || k.result === 'CONCERN');
  if (weak.length) b.push(`Concerns in: ${weak.map((k) => k.area.replace(/_/g, ' ').toLowerCase()).join(', ')}`);
  if (!(a.recommendedAmount > 0)) b.push('No payable amount recommended');
  else if (a.recommendedAmount < c.claimedAmount) {
    b.push(`Partial payment (${money(a.recommendedAmount)} of ${money(c.claimedAmount)}) needs an officer`);
  }
  if (a.recommendedAmount > c.claimedAmount || a.recommendedAmount > c.sumInsured) b.push('Recommended amount is above the claimed amount or sum insured');
  if (a.recommendedAmount > AI_AUTO_APPROVE.maxAmount) b.push(`Amount is above the automatic approval limit of ${money(AI_AUTO_APPROVE.maxAmount)}`);
  const cust = T.users.find(c.customerId);
  if (cust?.kycStatus !== 'VERIFIED') b.push(`Customer KYC is ${humanStatus(cust?.kycStatus || 'PENDING')}`);
  const p = T.policies.find(c.policyId);
  if (p) {
    const q = quoteFor(p, { claimType: c.claimType, claimedAmount: c.claimedAmount, incidentDate: c.incidentDate, excludeClaimId: c.id });
    if (a.recommendedAmount > q.estimatedPayable) {
      b.push(`Amount is above the quotation for this claim (${money(q.estimatedPayable)} after ${q.deductions.map((d) => d.label.toLowerCase()).join(', ') || 'limits'})`);
    }
    q.warnings.forEach((w) => b.push(w));
  }
  const pv = p ? claimValidation(p, { ...c, reportedOn: c.createdAt.slice(0, 10) }, c.id) : null;
  pv?.checks.filter((k) => k.result !== 'PASS' && !['KYC', 'POLICY_TERMS'].includes(k.code))
    .forEach((k) => b.push(`Policy validation: ${k.detail}`));
  c.documents.forEach((d) => {
    if (d.duplicateOf) b.push(`${d.fileName} was already used on claim ${d.duplicateOf}`);
    if (!d.validation) b.push(`${d.fileName} has not been through document validation`);
    else if (d.validation.result !== 'VALID') b.push(`Document validation: ${d.fileName} needs an officer (${d.validation.summary})`);
  });
  const v = a.validation;
  if (!v) b.push('The AI response was not validated by the server');
  else v.issues.filter((i) => i.level === 'block').forEach((i) => b.push(`Response check: ${i.message}`));
  return b;
}

const humanStatus = (s) => s.replace(/_/g, ' ').toLowerCase();

function saveClaim(c) {
  return decorateClaim(T.claims.update(c.id, c));
}

function premiumsPaid(policyId) {
  return round2(T.payments.where((t) => t.policyId === policyId && t.status === 'SUCCESS' && t.direction === 'INBOUND')
    .reduce((s, t) => s + Number(t.amount || 0), 0));
}

/** Quotation for a policy (and optionally one claim type and amount). excludeClaimId: quote an existing claim itself. */
function quoteFor(p, { claimType: type = null, claimedAmount = 0, incidentDate = today(), excludeClaimId = null } = {}) {
  const product = T.products.find(p.productId) || {};
  return claimQuote({
    policy: p, claims: T.claims.where((c) => c.policyId === p.id), claimType: type, claimedAmount, incidentDate,
    premiumsPaid: premiumsPaid(p.id), waitingPeriodDays: product.waitingPeriodDays || 0, excludeClaimId,
  });
}

function findClaim(id) {
  const c = T.claims.find(id);
  if (!c) throw new AppError('Claim not found');
  return c;
}

export const claims = {
  types: (category) => claimTypesFor(category),

  /** Quotation for one of my policies (staff: any policy): claimable balance and estimated payout. */
  quote(policyId, { claimType: type = null, claimedAmount = 0, incidentDate = today(), excludeClaimId = null } = {}) {
    const p = T.policies.find(policyId);
    if (!p) throw new AppError('Policy not found');
    requireOwnerOrStaff(p.customerId, 'CLAIM_QUOTE', p.policyNumber);
    return { policy: decoratePolicy(p), ...quoteFor(p, { claimType: type, claimedAmount, incidentDate, excludeClaimId }) };
  },

  /** Claim entitlements per policy. Customers get their own; staff get every customer's (or one customer's). */
  entitlements({ customerId = null } = {}) {
    const u = requireUser();
    const staff = isStaff(u);
    const owner = staff ? customerId : u.id;
    return T.policies
      .where((p) => p.policyNumber && (!owner || String(p.customerId) === String(owner))
        && ['ACTIVE', 'RENEWAL_PENDING', 'EXPIRED', 'SUSPENDED'].includes(p.status))
      .sort((a, b) => (a.customerName || '').localeCompare(b.customerName || '') || b.sumInsured - a.sumInsured)
      .map((p) => {
        const bal = coverBalance(p, T.claims.where((c) => c.policyId === p.id));
        return {
          policyId: p.id, policyNumber: p.policyNumber, productName: p.productName, productCode: p.productCode,
          categoryCode: p.categoryCode, status: p.status, customerId: p.customerId, customerName: p.customerName,
          startDate: p.startDate, endDate: p.endDate, claimable: decoratePolicy(p).claimable, ...bal,
          usedPct: bal.annualLimit ? Math.round(((bal.paidOut + bal.reserved) * 100) / bal.annualLimit) : 0,
        };
      });
  },

  /** Claim workflow steps 2-7. */
  /** Live policy validation for the claim form (nothing is saved). */
  precheck(policyId, form) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(policyId);
    if (!p || p.customerId !== u.id) throw new AppError('Please choose one of your policies');
    return claimValidation(p, form);
  },

  /** Policy validation of a filed claim, as of today (staff and the owner). */
  policyValidation(id) {
    const c = findClaim(id);
    requireOwnerOrStaff(c.customerId, 'CLAIM', c.claimNumber);
    const p = T.policies.find(c.policyId);
    if (!p) throw new AppError('Policy not found');
    return claimValidation(p, { ...c, reportedOn: c.createdAt.slice(0, 10) }, c.id);
  },

  submit(form) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(form.policyId);
    if (!p || p.customerId !== u.id) throw new AppError('Please choose one of your policies');
    const policyValidation = claimValidation(p, form);
    if (policyValidation.result === 'FAIL') throw new AppError(policyValidation.failures[0]);
    const type = claimType(form.claimType);
    if (!type || type.category !== p.categoryCode) throw new AppError('This claim type is not available for this policy');
    const amount = Number(form.claimedAmount);
    const t = today();

    if (type.code === 'MATURITY') {
      if (TERM_ONLY.includes(p.productCode)) throw new AppError('Pure term plans have no maturity benefit');
      if (!['ACTIVE', 'EXPIRED'].includes(p.status) || p.endDate > addDays(t, 30)) {
        throw new AppError(`Maturity claims can be filed from 30 days before the maturity date (${p.endDate || '-'})`);
      }
    } else if (!['ACTIVE', 'RENEWAL_PENDING'].includes(p.status)) {
      throw new AppError(`Claims can only be filed on policies that are in force. Current status: ${p.status}`);
    }
    if (['SURRENDER', 'SURVIVAL_BENEFIT'].includes(type.code) && TERM_ONLY.includes(p.productCode)) {
      throw new AppError('Term plans have no surrender value or survival benefit');
    }
    if (type.code === 'SURVIVAL_BENEFIT' && p.productCode !== 'LIFE_MONEY_BACK') {
      throw new AppError('Survival benefits are only paid on money back plans');
    }
    if (type.code === 'ACCIDENTAL_DEATH_BENEFIT' && !p.insured.riders.includes('ACCIDENTAL_DEATH')) {
      throw new AppError('This policy does not include the accidental death benefit rider');
    }
    if (type.code === 'CRITICAL_ILLNESS_RIDER' && !p.insured.riders.includes('CRITICAL_ILLNESS')) {
      throw new AppError('This policy does not include the critical illness rider');
    }
    if (!form.incidentDate || form.incidentDate > t) throw new AppError('Incident date cannot be in the future');
    if (!['MATURITY', 'SURRENDER', 'SURVIVAL_BENEFIT'].includes(type.code)
      && (form.incidentDate < p.startDate || form.incidentDate > p.endDate)) {
      throw new AppError(`Incident date must be within the cover period (${p.startDate} to ${p.endDate})`);
    }
    if (!form.incidentLocation?.trim()) throw new AppError('Please enter the incident location');
    if ((form.description || '').trim().length < 20) throw new AppError('Please describe the incident in at least 20 characters');
    if (!(amount > 0)) throw new AppError('Claimed amount must be greater than 0');
    if (amount > p.sumInsured) throw new AppError(`Claimed amount cannot exceed the sum insured of ${money(p.sumInsured)}`);
    const open = T.claims.where((c) => c.policyId === p.id && c.claimType === type.code && OPEN_CLAIM_STATUSES.includes(c.status));
    if (open.length) throw new AppError(`There is already an open ${type.label} on this policy`);
    const quotation = quoteFor(p, { claimType: type.code, claimedAmount: amount, incidentDate: form.incidentDate });
    if (quotation.coverExhausted) {
      throw new AppError(quotation.lifeSettled ? 'A benefit has already been paid on this policy' : 'The cover on this policy has been used up for this policy year');
    }
    if (amount > quotation.available) {
      throw new AppError(`Only ${money(quotation.available)} of your cover is still claimable (${money(quotation.paidOut)} paid, ${money(quotation.reserved)} held for open claims)`);
    }

    const c = T.claims.insert({
      id: newId(),
      claimNumber: `CLM-${PREFIX[p.categoryCode]}-${new Date().getFullYear()}-${String(nextSequence('claim')).padStart(6, '0')}`,
      customerId: u.id,
      customerName: u.fullName,
      policyId: p.id,
      policyNumber: p.policyNumber,
      productName: p.productName,
      categoryCode: p.categoryCode,
      insuredName: p.insured.name,
      sumInsured: p.sumInsured,
      claimType: type.code,
      status: 'SUBMITTED',
      incidentDate: form.incidentDate,
      incidentLocation: form.incidentLocation.trim(),
      description: form.description.trim(),
      hospitalName: form.hospitalName || null,
      claimedAmount: amount,
      approvedAmount: null,
      settledAmount: null,
      verified: false,
      requiredDocuments: [...type.docs],
      additionalDocumentsRequested: [],
      documents: [],
      history: [{ from: null, to: 'SUBMITTED', by: u.id, byRole: u.role, remarks: 'Claim submitted by customer', at: now() }],
      settlement: null,
      policyValidation,
      quotation: {
        estimatedPayable: quotation.estimatedPayable, maxPayable: quotation.maxPayable, available: quotation.available,
        deductions: quotation.deductions, warnings: quotation.warnings, notes: quotation.notes, quotedAt: quotation.quotedAt,
      },
      createdAt: now(),
    });
    notify(u.id, 'CLAIM', `Claim submitted: ${c.claimNumber}`,
      `Your ${type.label} for ${money(amount)} on policy ${p.policyNumber} has been registered. Please upload the required documents.`, 'CLAIM', c.id);
    return decorateClaim(c);
  },

  my() {
    const u = requireUser();
    return T.claims.where((c) => c.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(decorateClaim);
  },

  get(id) {
    const c = findClaim(id);
    requireOwnerOrStaff(c.customerId, 'CLAIM', c.claimNumber);
    return decorateClaim(c);
  },

  attachDocument(id, document) {
    const c = findClaim(id);
    const u = requireOwnerOrStaff(c.customerId, 'CLAIM', c.claimNumber, 'UPDATE');
    if (['SETTLED', 'REJECTED', 'CLOSED'].includes(c.status)) throw new AppError('This claim is closed for new documents');
    const hash = document.sha256 || T.documents.find(document.id)?.sha256;
    const mineHere = c.documents.map((d) => T.documents.find(d.documentId)?.sha256).filter(Boolean);
    if (hash && mineHere.includes(hash)) throw new AppError('This exact file is already attached to this claim');
    let duplicateOf = null;
    if (hash) {
      const earlier = T.documents.where((d) => d.sha256 === hash && d.id !== document.id && d.ownerType === 'CLAIM' && String(d.referenceId) !== String(c.id))[0];
      const other = earlier && T.claims.find(earlier.referenceId);
      if (other) {
        duplicateOf = other.claimNumber;
        logAccess(u, 'UPLOAD', 'CLAIM', c.claimNumber, c.customerId, 'ALLOWED', `Document ${document.fileName} is identical to one on claim ${other.claimNumber}`);
      }
    }
    c.documents = [...c.documents, {
      documentId: document.id, documentType: document.documentType, fileName: document.fileName, uploadedBy: u.id, uploadedAt: now(),
      duplicateOf, validation: null,
    }];
    return saveClaim(c);
  },

  /**
   * Document validation: the AI reads the document (type, name, dates, amounts, signs of editing) and the AI server
   * compares it with the claim in code. Result VALID or REVIEW (an officer looks). A document is never refused by the AI.
   */
  async validateDocument(id, documentId) {
    const c = findClaim(id);
    requireOwnerOrStaff(c.customerId, 'CLAIM', c.claimNumber, 'UPDATE');
    const entry = c.documents.find((d) => String(d.documentId) === String(documentId));
    const doc = T.documents.find(documentId);
    if (!entry || !doc) throw new AppError('Document not found on this claim');
    let validation;
    try {
      const r = await validateDocumentWithAi({
        declaredType: entry.documentType,
        claim: {
          claimNumber: c.claimNumber, claimType: c.claimType, claimTypeLabel: claimType(c.claimType)?.label || c.claimType,
          categoryCode: c.categoryCode, insuredName: c.insuredName, customerName: c.customerName, incidentDate: c.incidentDate,
          incidentLocation: c.incidentLocation, hospitalName: c.hospitalName, claimedAmount: c.claimedAmount, filedAt: c.createdAt,
        },
        document: { documentId: String(doc.id), documentType: entry.documentType, fileName: doc.fileName, contentType: doc.contentType,
          blobName: doc.blobName || null, dataUrl: doc.blobName ? null : doc.dataUrl || null },
      });
      validation = { ...r, checkedAt: now() };
    } catch (e) {
      validation = { result: 'REVIEW', unavailable: true, checks: [], summary: `Document check not available: ${e.message}`, checkedAt: now() };
    }
    if (entry.duplicateOf) {
      validation.result = 'REVIEW';
      validation.checks = [{ check: 'DUPLICATE_FILE', result: 'FAIL', detail: `The same file was already submitted on claim ${entry.duplicateOf}` }, ...validation.checks];
      validation.summary = `Already used on claim ${entry.duplicateOf}. ${validation.summary}`;
    }
    const fresh = findClaim(id); // the claim may have changed while the AI was reading
    fresh.documents = fresh.documents.map((d) => (String(d.documentId) === String(documentId) ? { ...d, validation } : d));
    return saveClaim(fresh);
  },

  submitDocuments(id) {
    const u = requireUser(['CUSTOMER']);
    const c = findClaim(id);
    if (c.customerId !== u.id) throw new AppError('You can only update your own claims');
    if (c.status !== 'DOCUMENTS_REQUIRED') throw new AppError('No documents were requested for this claim');
    moveClaim(c, 'DOCUMENTS_SUBMITTED', u, 'Customer submitted requested documents');
    return saveClaim(c);
  },

  search({ status = '', category = '', search = '' } = {}) {
    requireUser(['ADMIN', 'AGENT']);
    const s = search.trim().toLowerCase();
    return T.claims
      .where((c) => (!status || c.status === status) && (!category || c.categoryCode === category)
        && (!s || [c.claimNumber, c.policyNumber, c.insuredName, c.customerName].some((v) => v && v.toLowerCase().includes(s))))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(decorateClaim);
  },

  startReview(id) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    moveClaim(c, 'UNDER_REVIEW', u, 'Claim taken up for review');
    return saveClaim(c);
  },

  requestDocuments(id, docs, remarks) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    if (!docs.length || !remarks?.trim()) throw new AppError('List the documents and add a message for the customer');
    c.additionalDocumentsRequested = [...new Set([...c.additionalDocumentsRequested, ...docs])];
    c.adminRemarks = remarks.trim();
    moveClaim(c, 'DOCUMENTS_REQUIRED', u, remarks.trim());
    notify(c.customerId, 'CLAIM', `Documents required for ${c.claimNumber}`,
      `Please upload: ${docs.join(', ')}. Note from our team: ${remarks.trim()}`, 'CLAIM', c.id);
    return saveClaim(c);
  },

  verify(id, notes) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    if (!['UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(c.status)) throw new AppError('Only claims under review can be verified');
    const missing = missingDocuments(c);
    if (missing.length) throw new AppError(`Cannot verify: missing documents ${missing.join(', ')}. Request them from the customer first.`);
    c.verified = true;
    c.verificationNotes = notes || '';
    c.history = [...c.history, { from: c.status, to: c.status, by: u.id, byRole: u.role, remarks: `Claim verified${notes ? `: ${notes}` : ''}`, at: now() }];
    return saveClaim(c);
  },

  approve(id, approvedAmount, remarks) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    const amount = Number(approvedAmount);
    if (!c.verified) throw new AppError('Verify the claim and its documents before approving it');
    if (!(amount > 0)) throw new AppError('Approved amount must be greater than 0');
    if (amount > c.claimedAmount) throw new AppError('Approved amount cannot exceed the claimed amount');
    if (amount > c.sumInsured) throw new AppError('Approved amount cannot exceed the sum insured');
    const p = T.policies.find(c.policyId);
    const q = p && quoteFor(p, { claimType: c.claimType, claimedAmount: amount, incidentDate: c.incidentDate, excludeClaimId: c.id });
    if (q && amount > q.available) {
      throw new AppError(`Only ${money(q.available)} of this policy's cover is left after other claims`);
    }
    approveClaim(c, amount, remarks, u);
    return saveClaim(c);
  },

  /**
   * Runs the AI assessment. An APPROVE that clears every guardrail is applied straight away; any other result
   * (reject, partial payment, more information, low confidence) is stored for a Claims Officer to decide.
   */
  async aiAssess(id) {
    const u = requireUser(['ADMIN']);
    const before = findClaim(id);
    if (!AI_ASSESSABLE.includes(before.status)) {
      throw new AppError('Only claims that are submitted, under review or with documents submitted can be assessed');
    }
    const snapshot = { status: before.status, documents: before.documents.length };
    const result = await assessClaimWithAi(claimFileForAi(before));

    const c = findClaim(id); // re-read: the claim may have changed during the call
    const assessment = { ...result, assessedAt: now(), runBy: u.id, autoApproveLimits: { ...AI_AUTO_APPROVE } };
    assessment.blockers = autoApproveBlockers(c, assessment, snapshot);
    assessment.outcome = assessment.blockers.length ? 'AWAITING_OFFICER' : 'AUTO_APPROVED';
    c.aiAssessment = assessment;
    c.aiAssessments = [...(c.aiAssessments || []), {
      at: assessment.assessedAt, runBy: u.id, recommendation: assessment.recommendation, confidence: assessment.confidence,
      recommendedAmount: assessment.recommendedAmount, outcome: assessment.outcome, model: assessment.model,
    }];

    if (assessment.outcome === 'AUTO_APPROVED') {
      const pct = Math.round(assessment.confidence * 100);
      if (c.status === 'SUBMITTED') moveClaim(c, 'UNDER_REVIEW', AI_ACTOR, 'Claim taken up for automated assessment');
      c.verified = true;
      c.verificationNotes = `Checked by AI assessment (confidence ${pct}%, all documents read, no red flags)`;
      approveClaim(c, assessment.recommendedAmount, 'Approved automatically after AI assessment of your documents', AI_ACTOR);
    }
    return saveClaim(c);
  },

  /** reviewedAi: the officer confirms they checked the documents themselves when the AI recommended rejection. */
  reject(id, reason, { reviewedAi = false } = {}) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    if (!reason || reason.trim().length < 10) throw new AppError('Please give a reason (at least 10 characters)');
    if (c.aiAssessment?.recommendation === 'REJECT' && !reviewedAi) {
      throw new AppError('The AI recommended rejection. Confirm that you checked the documents and the reason yourself before rejecting.');
    }
    c.rejectionReview = { by: u.id, at: now(), aiRecommendation: c.aiAssessment?.recommendation || null };
    c.rejectionReason = reason.trim();
    moveClaim(c, 'REJECTED', u, reason.trim());
    notify(c.customerId, 'CLAIM', `Claim rejected: ${c.claimNumber}`,
      `Your claim ${c.claimNumber} could not be approved. Reason: ${reason.trim()}`, 'CLAIM', c.id);
    return saveClaim(c);
  },

  /** Steps 12-14: APPROVED -> PROCESSING -> payout by the payments module -> SETTLED. */
  settle(id) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    if (c.status === 'APPROVED') moveClaim(c, 'PROCESSING', u, 'Settlement initiated');
    else if (c.status !== 'PROCESSING') throw new AppError('Only approved claims can be settled');
    const payout = payments.settle(c);
    c.settledAmount = payout.amount;
    c.settlement = { amount: payout.amount, paymentRef: payout.transactionRef, settledBy: u.id, settledAt: now() };
    moveClaim(c, 'SETTLED', u, `Settled via payment ${payout.transactionRef}`);
    notify(c.customerId, 'CLAIM', `Claim settled: ${c.claimNumber}`,
      `${money(payout.amount)} has been paid for claim ${c.claimNumber} (payment ${payout.transactionRef}).`, 'CLAIM', c.id);
    return saveClaim(c);
  },

  close(id) {
    const u = requireUser(['ADMIN']);
    const c = findClaim(id);
    moveClaim(c, 'CLOSED', u, 'Claim closed');
    return saveClaim(c);
  },
};

// =====================================================================================
// Documents (replaces the Document Service). Files are stored as data URLs.
// =====================================================================================

const ALLOWED_TYPES = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new AppError('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)[1];
  const bytes = atob(body);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export const documents = {
  /** Saves to Azure Blob Storage when the AI server has it configured, otherwise into localStorage. */
  async upload(file, { ownerType = 'CUSTOMER', referenceId = null, documentType }) {
    const u = requireUser();
    if (!file) throw new AppError('Please choose a file');
    if (!ALLOWED_TYPES[file.type]) throw new AppError('Only PDF, JPG and PNG files are allowed');
    if (!file.size) throw new AppError('The file is empty');
    // The real content must match the declared type: a renamed .exe or .html is refused even if it is called .pdf.
    const actual = await sniffFileType(file);
    if (actual !== file.type) {
      logAccess(u, 'UPLOAD', 'DOCUMENT', null, u.id, 'DENIED', `Content does not match ${ALLOWED_TYPES[file.type]} (${safeFileName(file.name)})`);
      throw new AppError(`This file is not a real ${ALLOWED_TYPES[file.type]} file. Please upload the original document.`);
    }
    if (!['CUSTOMER', 'CLAIM', 'KYC'].includes(ownerType)) throw new AppError('Unknown document owner type');
    const store = await storageStatus();
    const maxBytes = store.blob ? store.maxMb * 1024 * 1024 : MAX_UPLOAD_BYTES;
    if (file.size > maxBytes) {
      throw new AppError(store.blob ? `File is too large. Maximum ${store.maxMb} MB.` : 'File is too large. Maximum 1.5 MB (browser storage limit).');
    }
    const record = {
      id: newId(), ownerUserId: u.id, ownerType, referenceId, documentType: documentType || 'OTHER',
      fileName: safeFileName(file.name), contentType: file.type, size: file.size, uploadedAt: now(),
      sha256: await fileSha256(file),
    };
    if (store.blob) {
      const saved = await uploadToBlob(file, { ownerUserId: u.id, ownerType, documentType: record.documentType, referenceId });
      return T.documents.insert({ ...record, storage: 'BLOB', blobName: saved.blobName, container: saved.container });
    }
    return T.documents.insert({ ...record, storage: 'LOCAL', dataUrl: await readFileAsDataUrl(file) });
  },
  my() {
    const u = requireUser();
    return T.documents.where((d) => d.ownerUserId === u.id).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(({ dataUrl, ...meta }) => meta);
  },
  remove(id) {
    const u = requireUser();
    const d = T.documents.find(id);
    if (!d) return;
    if (u.role !== 'ADMIN' && d.ownerUserId !== u.id) throw new AppError('You can only delete your own documents');
    if (d.ownerType === 'CLAIM' && u.role !== 'ADMIN') throw new AppError('Documents attached to a claim cannot be deleted');
    if (d.ownerType === 'KYC' && u.role !== 'ADMIN') throw new AppError('KYC documents cannot be deleted; submit a new one instead');
    T.documents.delete(id);
    if (d.blobName) deleteBlob(d.blobName);
  },
  /** mode: "download" saves the file, "view" opens it in a new tab. */
  async open(id, mode = 'download') {
    const d = T.documents.find(id);
    if (!d) throw new AppError('Document not found');
    const viewer = requireUser();
    if (d.ownerType === 'KYC' && viewer.role === 'AGENT') {
      logAccess(viewer, 'DOWNLOAD', 'KYC_DOCUMENT', d.fileName, d.ownerUserId, 'DENIED', 'Agents cannot open identity documents');
      throw new AppError('Only KYC officers (admins) can open identity documents');
    }
    requireOwnerOrStaff(d.ownerUserId, d.ownerType === 'KYC' ? 'KYC_DOCUMENT' : 'DOCUMENT', d.fileName, 'DOWNLOAD');
    if (d.blobName) {
      // Open the tab first (browsers block pop-ups opened after a network wait), then point it at the SAS link.
      const tab = mode === 'view' ? window.open('', '_blank') : null;
      try {
        const link = await blobLink(d.blobName, d.fileName, mode);
        if (tab) tab.location.href = link;
        else {
          const a = document.createElement('a');
          a.href = link;
          a.click();
        }
      } catch (e) {
        tab?.close();
        throw new AppError(e.message);
      }
      return;
    }
    const url = URL.createObjectURL(dataUrlToBlob(d.dataUrl));
    if (mode === 'view') {
      window.open(url, '_blank', 'noopener');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = d.fileName;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  /** Opens a printable policy schedule / certificate. Use the browser's "Save as PDF". */
  printPolicy(policyId, kind = 'schedule') {
    const p = policies.get(policyId);
    if (!p.policyNumber) throw new AppError('Policy documents are available once the policy is issued (after payment)');
    const holder = T.users.find(p.customerId) || {};
    const html = kind === 'certificate' ? certificateHtml(p, holder) : scheduleHtml(p, holder);
    const w = window.open('', '_blank');
    if (!w) throw new AppError('Please allow pop-ups for this site to open the document');
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
  },
};

const esc = (v) => String(v ?? '-').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const DOC_CSS = `body{font-family:Segoe UI,Arial,sans-serif;color:#1e293b;margin:40px}h1{color:#1e40af;margin:0}
.small{color:#64748b;font-size:12px}h2{color:#1e40af;font-size:15px;margin-top:24px;border-bottom:2px solid #dbeafe;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #e2e8f0;padding:6px 8px;text-align:left}
td:first-child,th{background:#eff6ff;width:32%;font-weight:600}.center{text-align:center}.big{font-size:22px;color:#1e40af;font-weight:700}
@media print{button{display:none}}`;
const header = (title) => `<h1>SecureLife Insurance Co. Ltd.</h1><div class="small">4th Floor, Tech Park, Outer Ring Road, Bengaluru 560103 · IRDAI Reg. No. 999 (demo)</div><h2 style="border:0;color:#0f172a;font-size:18px">${title}</h2>`;
const row = (k, v) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;

function scheduleHtml(p, h) {
  const risk = Object.entries(p.riskDetails || {}).map(([k, v]) => row(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), v)).join('');
  const nominees = (p.beneficiaries || []).map((b) => `<tr><td>${esc(b.fullName)}</td><td>${esc(b.relationship)}</td><td>${esc(b.sharePercent)}%</td></tr>`).join('');
  return `<!doctype html><html><head><title>Policy ${esc(p.policyNumber)}</title><style>${DOC_CSS}</style></head><body>
${header('POLICY SCHEDULE')}
<h2>Policy details</h2><table>${row('Policy number', p.policyNumber)}${row('Plan', p.productName)}${row('Category', p.categoryCode)}
${row('Status', p.status)}${row('Period of insurance', `${p.startDate} to ${p.endDate}`)}${row('Sum insured', money(p.sumInsured))}
${row('Premium', `${money(p.premiumAmount)} (${p.paymentFrequency.replace('_', ' ')}, incl. GST)`)}${row('Annual premium', money(p.annualPremium))}
${row('Next premium due', p.nextDueDate || '-')}${row('Application number', p.applicationNumber)}</table>
<h2>Policyholder</h2><table>${row('Name', h.fullName)}${row('Customer ID', h.customerCode)}${row('Email', h.email)}${row('Mobile', h.phone)}
${row('Address', [h.addressLine, h.city, h.state, h.pincode].filter(Boolean).join(', ') || '-')}</table>
<h2>Insured / risk details</h2><table>${row('Insured name', p.insured.name)}${row('Date of birth', p.insured.dob)}
${row('Relationship', p.insured.relation)}${row('Members covered', p.insured.members)}${row('Riders', p.insured.riders.join(', ') || 'None')}${risk}</table>
${nominees ? `<h2>Nominees</h2><table><tr><th>Name</th><th>Relationship</th><th>Share</th></tr>${nominees}</table>` : ''}
<p class="small" style="margin-top:24px">This schedule forms part of the policy wording. Please verify all details and contact us within 15 days
(free-look period) for any correction. Computer generated document - no signature required. Generated on ${today()}.</p>
<button onclick="window.print()">Print / Save as PDF</button></body></html>`;
}

function certificateHtml(p, h) {
  const extra = p.riskDetails?.registrationNumber ? `<p>Vehicle registration: <b>${esc(p.riskDetails.registrationNumber)}</b></p>`
    : p.riskDetails?.destination ? `<p>Destination: <b>${esc(p.riskDetails.destination)}</b></p>` : '';
  return `<!doctype html><html><head><title>Certificate ${esc(p.policyNumber)}</title><style>${DOC_CSS}
.frame{border:6px double #1e40af;padding:40px;margin-top:20px}</style></head><body>${header('CERTIFICATE OF INSURANCE')}
<div class="frame center"><p>This is to certify that</p><p class="big">${esc(h.fullName)}</p>
<p>is insured under policy number <b>${esc(p.policyNumber)}</b></p><p>Plan: <b>${esc(p.productName)}</b> &nbsp;|&nbsp; Sum insured: <b>${esc(money(p.sumInsured))}</b></p>
<p>Period of insurance: <b>${esc(p.startDate)}</b> to <b>${esc(p.endDate)}</b></p>${extra}
<p style="margin-top:50px;text-align:right"><i>Authorised Signatory<br>SecureLife Insurance Co. Ltd.</i></p></div>
<button onclick="window.print()">Print / Save as PDF</button></body></html>`;
}

// =====================================================================================
// KYC: validate the ID number, read the document with AI, auto-verify only when every check passes
// =====================================================================================

const KYC_ACTOR = { id: null, role: 'KYC_AI' };

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function setKycStatus(userId, status, kycPatch, by, remarks) {
  const u = T.users.find(userId);
  const history = [...(u.kyc?.history || []), { status, by: by.id ?? null, byRole: by.role, remarks, at: now() }];
  return T.users.update(userId, { kycStatus: status, kyc: { ...(u.kyc || {}), ...kycPatch, status, history } });
}

export const kyc = {
  documentTypes: KYC_DOCUMENTS,

  /**
   * form: { documentType, documentNumber, expiryDate?, file }.
   * Statuses: PENDING -> UNDER_REVIEW (a KYC officer decides) or VERIFIED (every check passed). Never rejected by the AI.
   */
  async submit(form) {
    const u = requireUser(['CUSTOMER']);
    const full = T.users.find(u.id);
    if (full.kycStatus === 'VERIFIED') throw new AppError('Your KYC is already verified');
    if (full.kycStatus === 'UNDER_REVIEW') throw new AppError('Your KYC is already being reviewed. We will notify you.');
    const rule = KYC_DOCUMENTS[form.documentType];
    const { number, error } = validateKycNumber(form.documentType, form.documentNumber);
    if (error) throw new AppError(error);
    if (rule.expires) {
      if (!form.expiryDate) throw new AppError('Enter the expiry date printed on the document');
      if (form.expiryDate < today()) throw new AppError('This document has expired. Please use a valid document.');
    }
    if (!full.fullName || !full.dateOfBirth) throw new AppError('Add your full name and date of birth in My Profile first');
    if (!form.file) throw new AppError('Please choose the scan or photo of the document');
    if (form.file.type === 'image/png' || form.file.type === 'image/jpeg' || form.file.type === 'application/pdf') {
      if (form.file.size < 10 * 1024) throw new AppError('The file is too small to be a readable scan. Upload a clearer copy.');
    }
    const numberHash = await sha256(`${form.documentType}:${number}`);
    if (T.users.where((x) => x.id !== u.id && x.kyc?.numberHash === numberHash).length) {
      logAccess(u, 'SUBMIT', 'KYC', u.customerCode, u.id, 'DENIED', 'ID number already linked to another account');
      throw new AppError('This document cannot be used for verification. Please contact support.');
    }

    const doc = await documents.upload(form.file, { ownerType: 'KYC', referenceId: u.id, documentType: form.documentType });
    const base = {
      documentType: form.documentType, numberMasked: maskNumber(number), numberHash, expiryDate: form.expiryDate || null,
      documentId: doc.id, fileName: doc.fileName, submittedAt: now(), ai: null, reviewedBy: null, reviewedAt: null, remarks: '',
    };

    let ai = null;
    try {
      ai = await verifyKycWithAi({
        documentType: form.documentType, documentNumber: number, fullName: full.fullName, dateOfBirth: full.dateOfBirth,
        expiryDate: form.expiryDate || null,
        document: { documentId: String(doc.id), documentType: form.documentType, fileName: doc.fileName, contentType: doc.contentType,
          blobName: doc.blobName || null, dataUrl: doc.blobName ? null : doc.dataUrl || null },
      });
    } catch (e) {
      ai = { recommendation: 'REVIEW', checks: [], summary: `AI check not available: ${e.message}`, unavailable: true };
    }
    const autoOk = ai.recommendation === 'VERIFY' && ai.checks.length > 0 && ai.checks.every((c) => ['PASS', 'NOT_APPLICABLE'].includes(c.result));
    base.ai = { ...ai, checkedAt: now() };
    if (autoOk) {
      setKycStatus(u.id, 'VERIFIED', base, KYC_ACTOR, 'All automatic checks passed');
      notify(u.id, 'ACCOUNT', 'KYC verified', `Your ${rule.label} was verified. Thank you!`);
    } else {
      setKycStatus(u.id, 'UNDER_REVIEW', base, KYC_ACTOR, ai.summary);
      notify(u.id, 'ACCOUNT', 'KYC under review', `We received your ${rule.label}. A KYC officer will check it within 1 working day.`);
    }
    return publicUser(T.users.find(u.id));
  },

  mine() {
    const u = requireUser(['CUSTOMER']);
    const k = publicUser(T.users.find(u.id)).kyc;
    if (!k) return null;
    // The customer sees the checks and the next step, not the officer's policy guidance.
    const ai = k.ai && { ...k.ai, policy: k.ai.policy ? { customerMessage: k.ai.policy.customerMessage } : undefined };
    return { ...k, ai };
  },

  /** Admin: customers whose KYC needs a person. */
  queue() {
    requireUser(['ADMIN']);
    return T.users.where((x) => x.role === 'CUSTOMER' && x.kycStatus === 'UNDER_REVIEW').map(publicUser);
  },

  /** Admin: full KYC record of one customer (logged). */
  get(userId) {
    const me = requireUser(['ADMIN']);
    const x = T.users.find(userId);
    if (!x) throw new AppError('Customer not found');
    logAccess(me, 'VIEW', 'KYC', x.customerCode, x.id);
    return publicUser(x);
  },

  /** decision: VERIFY or REJECT. Rejections need a reason the customer will see. */
  review(userId, decision, remarks) {
    const me = requireUser(['ADMIN']);
    const x = T.users.find(userId);
    if (!x || x.role !== 'CUSTOMER') throw new AppError('Customer not found');
    if (decision === 'REJECT' && (!remarks || remarks.trim().length < 10)) {
      throw new AppError('Tell the customer why (at least 10 characters)');
    }
    const status = decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED';
    const out = setKycStatus(userId, status, { reviewedBy: me.id, reviewedAt: now(), remarks: (remarks || '').trim() }, me, remarks || 'Verified by KYC officer');
    logAccess(me, 'UPDATE', 'KYC', x.customerCode, x.id, 'ALLOWED', `KYC ${status.toLowerCase()}`);
    notify(userId, 'ACCOUNT', status === 'VERIFIED' ? 'KYC verified' : 'KYC not accepted',
      status === 'VERIFIED' ? 'Your identity documents have been verified.' : `Please upload your KYC document again. Reason: ${remarks.trim()}`);
    return publicUser(out);
  },
};

// =====================================================================================
// AI agents: data operations behind the agents' tools (src/data/agents.js). Each one checks the role of the
// logged-in user, so an agent can never do more than the person who started it. Every write is logged.
// =====================================================================================

const AGENT_RUNS_MAX = 200;
const OPEN_FOR_DOCS = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED'];

function claimByNumber(number) {
  const n = String(number || '').trim();
  const c = T.claims.where((x) => x.claimNumber === n || String(x.id) === n)[0];
  if (!c) throw new AppError(`Claim ${n} not found`);
  return c;
}

function policyByNumber(number) {
  const n = String(number || '').trim();
  const p = T.policies.where((x) => x.policyNumber === n || x.applicationNumber === n || String(x.id) === n)[0];
  if (!p) throw new AppError(`Policy ${n} not found`);
  return p;
}

function bankDocStatus(c) {
  const needs = [...c.requiredDocuments, ...c.additionalDocumentsRequested].includes('CANCELLED_CHEQUE');
  const d = c.documents.find((x) => x.documentType === 'CANCELLED_CHEQUE');
  return { required: needs, present: !!d, validation: d?.validation?.result || null };
}

export const agentOps = {
  claimByNumber: (n) => claimByNumber(n),
  policyByNumber: (n) => policyByNumber(n),

  notifyCustomer(agentName, customerId, title, message) {
    const u = requireUser(['ADMIN', 'AGENT']);
    const target = T.users.find(customerId);
    if (!target || target.role !== 'CUSTOMER') throw new AppError('Customer not found');
    const t = String(title || '').trim().slice(0, 120);
    const m = String(message || '').trim().slice(0, 800);
    if (!t || m.length < 10) throw new AppError('A reminder needs a title and a message');
    notify(target.id, 'ACCOUNT', t, m);
    logAccess(u, 'NOTIFY', 'ACCOUNT', target.customerCode, target.id, 'ALLOWED', `${agentName}: ${t}`);
    return { sent: true, to: target.fullName };
  },

  setClaimTriage(agentName, number, { priority, queue, notes }) {
    const u = requireUser(['ADMIN', 'AGENT']);
    const c = claimByNumber(number);
    if (!['LOW', 'NORMAL', 'HIGH', 'URGENT'].includes(priority)) throw new AppError('Priority must be LOW, NORMAL, HIGH or URGENT');
    c.triage = { priority, queue: String(queue || 'standard').slice(0, 60), notes: String(notes || '').slice(0, 600), by: agentName, startedBy: u.fullName, at: now() };
    logAccess(u, 'TRIAGE', 'CLAIM', c.claimNumber, c.customerId, 'ALLOWED', `${agentName}: ${priority} / ${c.triage.queue}`);
    saveClaim(c);
    return { claimNumber: c.claimNumber, triage: c.triage };
  },

  setUnderwritingNote(agentName, number, note) {
    const u = requireUser(['ADMIN']);
    const p = policyByNumber(number);
    p.uwSuggestion = {
      suggestion: note.suggestion, loadingPercent: Number(note.loadingPercent) || 0, exclusions: (note.exclusions || []).slice(0, 6),
      reasons: String(note.reasons || '').slice(0, 1200), by: agentName, at: now(),
    };
    logAccess(u, 'UNDERWRITING_NOTE', 'POLICY', p.applicationNumber, p.customerId, 'ALLOWED', `${agentName}: ${note.suggestion}`);
    savePolicy(p);
    return { number: p.applicationNumber, suggestion: p.uwSuggestion.suggestion };
  },

  setSettlementCheck(agentName, number, { result, reasons }) {
    const u = requireUser(['ADMIN']);
    const c = claimByNumber(number);
    if (!['APPROVED', 'PROCESSING'].includes(c.status)) throw new AppError(`Claim ${c.claimNumber} is not waiting for payment`);
    c.settlementCheck = { result: result === 'OK' ? 'OK' : 'HOLD', reasons: (reasons || []).map((r) => String(r).slice(0, 200)).slice(0, 8), by: agentName, at: now() };
    logAccess(u, 'SETTLEMENT_CHECK', 'CLAIM', c.claimNumber, c.customerId, 'ALLOWED', `${agentName}: ${c.settlementCheck.result}`);
    saveClaim(c);
    return { claimNumber: c.claimNumber, result: c.settlementCheck.result };
  },

  /** Approving a fraud-referral proposal: the claim is flagged for the fraud team (its status does not change). */
  referToFraud(number, { summary, evidence }, agentName) {
    const u = requireUser(['ADMIN']);
    const c = claimByNumber(number);
    c.fraudReview = { status: 'REFERRED', summary: String(summary || '').slice(0, 1000), evidence: (evidence || []).slice(0, 10), proposedBy: agentName, approvedBy: u.fullName, at: now() };
    c.history = [...c.history, { from: c.status, to: c.status, by: u.id, byRole: u.role, remarks: 'Referred to the fraud team for investigation', at: now() }];
    logAccess(u, 'FRAUD_REFERRAL', 'CLAIM', c.claimNumber, c.customerId, 'ALLOWED', summary?.slice(0, 120) || '');
    return saveClaim(c);
  },

  customerSummary(customerId) {
    const u = requireUser(['ADMIN', 'AGENT']);
    const x = T.users.find(customerId);
    if (!x || x.role !== 'CUSTOMER') throw new AppError('Customer not found');
    logAccess(u, 'VIEW', 'CUSTOMER', x.customerCode, x.id);
    return {
      customerId: x.id, customerCode: x.customerCode, name: x.fullName, age: x.dateOfBirth ? ageOn(x.dateOfBirth) : null,
      city: x.city || null, occupation: x.occupation || null, kycStatus: x.kycStatus, customerSince: x.createdAt?.slice(0, 10),
      policies: T.policies.where((p) => p.customerId === x.id).map((p) => ({
        number: p.policyNumber || p.applicationNumber, product: p.productName, category: p.categoryCode, status: p.status,
        sumInsured: p.sumInsured, startDate: p.startDate, endDate: p.endDate, insured: p.insured?.name,
      })),
      claims: T.claims.where((c) => c.customerId === x.id).map((c) => ({
        claimNumber: c.claimNumber, type: claimType(c.claimType)?.label, status: c.status, incidentDate: c.incidentDate,
        claimed: c.claimedAmount, approved: c.approvedAmount, filed: c.createdAt.slice(0, 10), policyNumber: c.policyNumber,
      })),
    };
  },

  documentGaps() {
    requireUser(['ADMIN', 'AGENT']);
    return T.claims.where((c) => OPEN_FOR_DOCS.includes(c.status)).map((c) => ({
      claimNumber: c.claimNumber, customerId: c.customerId, customerName: c.customerName, status: c.status, filed: c.createdAt.slice(0, 10),
      missingDocuments: missingDocuments(c),
      unchecked: c.documents.filter((d) => !d.validation || d.validation.unavailable).map((d) => d.fileName),
      needsReview: c.documents.filter((d) => d.validation?.result === 'REVIEW' && !d.validation.unavailable).map((d) => `${d.fileName}: ${d.validation.summary}`),
      triage: c.triage?.queue || null,
    })).filter((g) => g.missingDocuments.length || g.unchecked.length || g.needsReview.length || g.status === 'DOCUMENTS_SUBMITTED' || !g.triage);
  },

  kycPending() {
    requireUser(['ADMIN', 'AGENT']);
    return T.users.where((x) => x.role === 'CUSTOMER' && x.active && x.kycStatus !== 'VERIFIED').map((x) => ({
      customerId: x.id, name: x.fullName, kycStatus: x.kycStatus || 'PENDING', submitted: x.kyc?.submittedAt?.slice(0, 10) || null,
      remarks: x.kyc?.remarks || null, aiSummary: x.kyc?.ai?.summary || null,
    }));
  },

  duplicateFiles() {
    requireUser(['ADMIN']);
    const groups = {};
    T.documents.where((d) => d.sha256 && d.ownerType === 'CLAIM').forEach((d) => {
      (groups[d.sha256] ||= []).push(d);
    });
    return Object.values(groups).map((docs) => {
      const claimsUsing = [...new Set(docs.map((d) => T.claims.find(d.referenceId)?.claimNumber).filter(Boolean))];
      return { fileName: docs[0].fileName, documentType: docs[0].documentType, claims: claimsUsing,
        customers: [...new Set(docs.map((d) => users.name(d.ownerUserId)))] };
    }).filter((g) => g.claims.length > 1);
  },

  applicationsForReview() {
    requireUser(['ADMIN']);
    return T.policies.where((p) => p.status === 'UNDER_REVIEW').map((p) => ({
      number: p.applicationNumber, customerId: p.customerId, customerName: p.customerName, product: p.productName, productCode: p.productCode,
      category: p.categoryCode, sumInsured: p.sumInsured, insured: p.insured, riskDetails: p.riskDetails, premium: p.premiumAmount,
      referral: p.validation?.warnings || (p.history || []).filter((h) => h.to === 'UNDER_REVIEW').map((h) => h.remarks),
      customerKyc: T.users.find(p.customerId)?.kycStatus, existingNote: p.uwSuggestion || null,
    }));
  },

  renewalsDue() {
    requireUser(['ADMIN', 'AGENT']);
    return T.policies.where((p) => p.status === 'RENEWAL_PENDING' || isRenewable(p)).map((p) => ({
      policyNumber: p.policyNumber, customerId: p.customerId, customerName: p.customerName, product: p.productName, category: p.categoryCode,
      status: p.status, endDate: p.endDate, graceEndsOn: p.endDate ? addDays(p.endDate, GRACE_DAYS) : null,
      premium: p.premiumAmount, frequency: p.paymentFrequency, sumInsured: p.sumInsured,
      remindedRecently: T.notifications.where((n) => n.userId === p.customerId && /renew/i.test(n.title) && n.createdAt >= addDays(today(), -7)).length > 0,
    }));
  },

  settlementQueue() {
    requireUser(['ADMIN']);
    return T.claims.where((c) => ['APPROVED', 'PROCESSING'].includes(c.status)).map((c) => {
      const p = T.policies.find(c.policyId);
      let q = null;
      try { q = p ? quoteFor(p, { claimType: c.claimType, claimedAmount: c.claimedAmount, incidentDate: c.incidentDate, excludeClaimId: c.id }) : null; } catch { /* reported below */ }
      return {
        claimNumber: c.claimNumber, customerName: c.customerName, status: c.status, claimed: c.claimedAmount, approved: c.approvedAmount,
        estimatedPayable: q?.estimatedPayable ?? null, coverAvailable: q?.available ?? null,
        kycStatus: T.users.find(c.customerId)?.kycStatus, bankDocument: bankDocStatus(c),
        duplicateFiles: c.documents.filter((d) => d.duplicateOf).map((d) => `${d.fileName} (also on ${d.duplicateOf})`),
        documentsNeedingReview: c.documents.filter((d) => d.validation?.result === 'REVIEW').map((d) => d.fileName),
        previousCheck: c.settlementCheck || null,
      };
    });
  },

  complianceSnapshot(days = 7) {
    requireUser(['ADMIN']);
    const since = new Date(Date.now() - Math.min(Math.max(Number(days) || 7, 1), 90) * 86400000).toISOString();
    const log = T.accessLog.where((r) => r.at >= since);
    const staffViews = log.filter((r) => ['ADMIN', 'AGENT'].includes(r.actorRole) && r.action === 'VIEW');
    const byActor = {};
    staffViews.forEach((r) => { byActor[r.actorName] = (byActor[r.actorName] || 0) + 1; });
    const hour = (iso) => new Date(iso).getHours();
    const allClaims = T.claims.all();
    const rejected = allClaims.filter((c) => c.status === 'REJECTED' || (c.history || []).some((h) => h.to === 'REJECTED' && h.at >= since));
    const overrides = allClaims.filter((c) => c.aiAssessment && ['APPROVED', 'PROCESSING', 'SETTLED', 'REJECTED'].includes(c.status)
      && ((c.aiAssessment.recommendation === 'REJECT' && c.status !== 'REJECTED') || (c.aiAssessment.recommendation === 'APPROVE' && c.status === 'REJECTED')));
    const stuck = allClaims.filter((c) => OPEN_CLAIM_STATUSES.includes(c.status) && ((c.history || []).at(-1)?.at || c.createdAt) < addDays(today(), -7));
    return {
      period: { from: since.slice(0, 10), to: today() },
      staffRecordViews: { total: staffViews.length, byStaff: byActor, kycDocumentViews: log.filter((r) => r.recordType === 'KYC_DOCUMENT').length,
        outsideOfficeHours: staffViews.filter((r) => hour(r.at) < 8 || hour(r.at) >= 20).map((r) => `${r.actorName} ${r.recordType} ${r.recordId} ${r.at.slice(0, 16)}`).slice(0, 20) },
      refusedAccess: log.filter((r) => r.outcome === 'DENIED' && r.recordType !== 'ACCOUNT').map((r) => `${r.actorName} (${r.actorRole}) ${r.action} ${r.recordType} ${r.recordId || ''}: ${r.detail}`).slice(0, 20),
      securityEvents: {
        failedLogins: log.filter((r) => r.action === 'LOGIN_FAILED').length,
        lockouts: log.filter((r) => r.action === 'ACCOUNT_LOCKED').map((r) => `${r.ownerId ? users.name(r.ownerId) : '-'} at ${r.at.slice(0, 16)}`),
        unlocks: log.filter((r) => r.action === 'UNLOCK').length,
      },
      rejections: rejected.map((c) => ({ claimNumber: c.claimNumber, reason: c.rejectionReason || '(none)', reasonLength: (c.rejectionReason || '').length,
        aiRecommended: c.aiAssessment?.recommendation || null, officerConfirmedReview: !!c.rejectionReview })),
      aiOverrides: overrides.map((c) => ({ claimNumber: c.claimNumber, ai: c.aiAssessment.recommendation, final: c.status })),
      stuckClaims: stuck.map((c) => ({ claimNumber: c.claimNumber, status: c.status, lastChange: ((c.history || []).at(-1)?.at || c.createdAt).slice(0, 10) })),
      kycBacklog: T.users.where((x) => x.kycStatus === 'UNDER_REVIEW').map((x) => ({ name: x.fullName, since: x.kyc?.submittedAt?.slice(0, 10) })),
      agentActions: log.filter((r) => /:/.test(r.detail || '') && ['NOTIFY', 'TRIAGE', 'UNDERWRITING_NOTE', 'SETTLEMENT_CHECK', 'FRAUD_REFERRAL'].includes(r.action)).length,
    };
  },

  pricePlans(category, req) {
    requireUser();
    return catalog.products({ category }).map((p) => {
      const termYears = Math.min(Math.max(Number(req.termYears) || p.minTermYears, p.minTermYears), p.maxTermYears);
      try {
        const q = calculatePremium(p, { sumInsured: req.sumInsured, termYears, age: req.age ?? 35, smoker: !!req.smoker, members: req.members || 1,
          vehicleAge: req.vehicleAge ?? 1, tripDays: req.tripDays ?? 7, paymentFrequency: 'ANNUAL', riders: [] });
        return { productCode: p.code, product: p.name, annualPremium: q.totalAnnualPremium, termYears, features: p.features.slice(0, 4) };
      } catch (e) {
        return { productCode: p.code, product: p.name, notAvailable: e.message };
      }
    }).sort((a, b) => (a.notAvailable ? 1 : 0) - (b.notAvailable ? 1 : 0) || (a.annualPremium || 0) - (b.annualPremium || 0));
  },
};

/** Agent run history: the goal, every tool call, the report and the proposals waiting for a person. */
export const agentRuns = {
  save(run) {
    const u = requireUser();
    const rows = T.agentRuns.all().filter((r) => r.id !== run.id);
    rows.push({ ...run, startedById: run.startedById ?? u.id, startedBy: run.startedBy || u.fullName, startedByRole: run.startedByRole || u.role });
    T.agentRuns.replaceAll(rows.slice(-AGENT_RUNS_MAX));
    return run;
  },
  list({ agent = '' } = {}) {
    const u = requireUser();
    return T.agentRuns.where((r) => (!agent || r.agent === agent) && (u.role === 'ADMIN' || r.startedById === u.id))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  },
  get(id) {
    const u = requireUser();
    const r = T.agentRuns.find(id);
    if (!r || (u.role !== 'ADMIN' && r.startedById !== u.id)) throw new AppError('Agent run not found');
    return r;
  },
  setProposal(runId, proposalId, changes) {
    const r = agentRuns.get(runId);
    r.proposals = r.proposals.map((p) => (p.id === proposalId ? { ...p, ...changes } : p));
    T.agentRuns.update(runId, { proposals: r.proposals });
    return r;
  },
  pendingCount() {
    const u = currentUser();
    if (!u) return 0;
    return T.agentRuns.where((r) => u.role === 'ADMIN' || r.startedById === u.id)
      .reduce((n, r) => n + (r.proposals || []).filter((p) => p.status === 'PENDING').length, 0);
  },
};

// =====================================================================================
// Admin dashboard & reports (replaces the Admin Service)
// =====================================================================================

export const admin = {
  dashboard() {
    requireUser(['ADMIN', 'AGENT']);
    const allUsers = T.users.all();
    const allPolicies = T.policies.all();
    const allPayments = T.payments.all().filter((t) => t.status === 'SUCCESS');
    const allClaims = T.claims.all();
    const months = lastMonths(6);
    const inForce = allPolicies.filter((p) => ['ACTIVE', 'RENEWAL_PENDING'].includes(p.status));
    const sum = (rows, f) => round2(rows.reduce((s, r) => s + Number(f(r) || 0), 0));
    const count = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] || 0) + 1 }), {});

    const premiums = sum(allPayments.filter((t) => ['PREMIUM', 'RENEWAL'].includes(t.paymentType)), (t) => t.amount);
    const settlements = sum(allPayments.filter((t) => t.paymentType === 'CLAIM_SETTLEMENT'), (t) => t.amount);
    const refunds = sum(allPayments.filter((t) => t.paymentType === 'REFUND'), (t) => t.amount);
    const decided = allClaims.filter((c) => c.approvedAmount != null || c.status === 'REJECTED');
    const approved = allClaims.filter((c) => c.approvedAmount != null);
    const settledClaims = allClaims.filter((c) => c.settlement);
    const avgDays = settledClaims.length
      ? round2(settledClaims.reduce((s, c) => s + diffDays(c.createdAt.slice(0, 10), c.settlement.settledAt.slice(0, 10)), 0) / settledClaims.length) : 0;
    const categories = ['LIFE', 'HEALTH', 'VEHICLE', 'HOME', 'TRAVEL'];

    return {
      customers: allUsers.filter((u) => u.role === 'CUSTOMER').length,
      agents: allUsers.filter((u) => u.role === 'AGENT').length,
      newCustomers30: allUsers.filter((u) => u.role === 'CUSTOMER' && u.createdAt.slice(0, 10) >= addDays(today(), -30)).length,
      products: T.products.where((p) => p.active).length,
      policiesByStatus: count(allPolicies, 'status'),
      activePolicies: inForce.length,
      pendingReview: allPolicies.filter((p) => p.status === 'UNDER_REVIEW').length,
      activeAnnualPremium: sum(inForce, (p) => p.annualPremium),
      activeSumInsured: sum(inForce, (p) => p.sumInsured),
      byCategory: categories.map((c) => {
        const ps = inForce.filter((p) => p.categoryCode === c);
        const cs = allClaims.filter((x) => x.categoryCode === c);
        return { category: c, policies: ps.length, premium: sum(ps, (p) => p.annualPremium), sumInsured: sum(ps, (p) => p.sumInsured),
          claims: cs.length, claimed: sum(cs, (x) => x.claimedAmount), settled: sum(cs, (x) => x.settledAmount) };
      }),
      claimsByStatus: count(allClaims, 'status'),
      totalClaims: allClaims.length,
      openClaims: allClaims.filter((c) => OPEN_CLAIM_STATUSES.includes(c.status)).length,
      totalClaimed: sum(allClaims, (c) => c.claimedAmount),
      premiums,
      settlements,
      refunds,
      failedPayments: T.payments.where((t) => t.status === 'FAILED').length,
      byMethod: Object.entries(allPayments.filter((t) => t.direction === 'INBOUND')
        .reduce((m, t) => ({ ...m, [t.paymentMethod]: (m[t.paymentMethod] || 0) + t.amount }), {}))
        .map(([method, amount]) => ({ method, amount: round2(amount) })),
      monthly: months.map((m) => ({
        month: m,
        premiums: sum(allPayments.filter((t) => monthKey(t.createdAt) === m && ['PREMIUM', 'RENEWAL'].includes(t.paymentType)), (t) => t.amount),
        settlements: sum(allPayments.filter((t) => monthKey(t.createdAt) === m && t.paymentType === 'CLAIM_SETTLEMENT'), (t) => t.amount),
        refunds: sum(allPayments.filter((t) => monthKey(t.createdAt) === m && t.paymentType === 'REFUND'), (t) => t.amount),
        issued: allPolicies.filter((p) => p.activatedAt && monthKey(p.activatedAt) === m).length,
      })),
      kpis: {
        netPremium: round2(premiums - refunds),
        lossRatio: premiums - refunds > 0 ? round2((settlements * 100) / (premiums - refunds)) : 0,
        approvalRate: decided.length ? round2((approved.length * 100) / decided.length) : 0,
        claimFrequency: inForce.length ? round2((allClaims.length * 100) / inForce.length) : 0,
        averageSettlementDays: avgDays,
        averagePremium: inForce.length ? round2(sum(inForce, (p) => p.annualPremium) / inForce.length) : 0,
      },
    };
  },

  async resetDemoData() {
    clearAll();
    await initDatabase();
  },
};

// =====================================================================================
// First-run seeding
// =====================================================================================

const SEED_VERSION = 1;

/** Creates the catalog, demo accounts and some sample policies/claims on first run. */
export async function initDatabase() {
  if (read('meta', null)?.version === SEED_VERSION) {
    policies.runLifecycle();
    return;
  }
  clearAll();
  write('categories', SEED_CATEGORIES);
  T.products.replaceAll(SEED_PRODUCTS);
  write('counters', { product: 99 });

  const mkUser = async (fullName, email, password, phone, role, extra = {}) => T.users.insert({
    id: nextSequence('user'), email, passwordHash: await hashPassword(password), fullName, phone, role, active: true,
    createdAt: addDays(today(), -200) + 'T09:00:00.000Z', ...extra,
  });
  await mkUser('System Administrator', 'admin@insurance.com', 'Admin@123', '9876500001', 'ADMIN');
  await mkUser('Rahul Verma', 'agent@insurance.com', 'Agent@123', '9876500002', 'AGENT');
  const arjun = await mkUser('Arjun Mehta', 'customer@insurance.com', 'Customer@123', '9876500003', 'CUSTOMER', {
    customerCode: `CUST${nextSequence('customer', 100001)}`, dateOfBirth: '1990-05-14', gender: 'MALE', occupation: 'Software Engineer',
    addressLine: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', kycStatus: 'VERIFIED',
  });
  const priya = await mkUser('Priya Sharma', 'priya.sharma@example.com', 'Customer@123', '9876500004', 'CUSTOMER', {
    customerCode: `CUST${nextSequence('customer', 100001)}`, dateOfBirth: '1985-11-02', gender: 'FEMALE', occupation: 'Chartered Accountant',
    addressLine: '45 Park Street', city: 'Kolkata', state: 'West Bengal', pincode: '700016', kycStatus: 'VERIFIED',
  });
  seedSamplePolicies(arjun, priya);
  write('meta', { version: SEED_VERSION, seededAt: now() });
  policies.runLifecycle();
}

function seedSamplePolicies(arjun, priya) {
  const product = (code) => SEED_PRODUCTS.find((p) => p.code === code);
  const at = (isoDate) => `${isoDate}T10:30:00.000Z`;

  const issue = (user, code, req, startDate, extra = {}) => {
    const prod = product(code);
    const quote = calculatePremium(prod, { ...req, age: ageOn(req.dob) });
    const p = {
      id: nextSequence('policy', 1001),
      applicationNumber: `APP-${startDate.slice(0, 4)}-${nextSequence('application', 500001)}`,
      policyNumber: `${PREFIX[prod.categoryCode]}-${startDate.slice(0, 4)}-${nextSequence('policyNumber', 10000001)}`,
      customerId: user.id, customerName: user.fullName, productId: prod.id, productCode: code, productName: prod.name,
      categoryCode: prod.categoryCode, sumInsured: quote.sumInsured, termYears: quote.termYears, tripDays: quote.tripDays,
      paymentFrequency: quote.paymentFrequency, premiumAmount: quote.installmentPremium, annualPremium: quote.totalAnnualPremium,
      status: 'ACTIVE', insured: { name: user.fullName, dob: req.dob, gender: user.gender, relation: 'SELF', smoker: false,
        members: req.members || 1, riders: req.riders || [] },
      riskDetails: extra.riskDetails || {}, quote, beneficiaries: extra.beneficiaries || [], renewalCount: 0,
      activatedAt: at(startDate), createdAt: at(addDays(startDate, -1)),
      history: [
        { from: null, to: 'DRAFT', by: user.id, byRole: 'CUSTOMER', remarks: 'Application created', at: at(addDays(startDate, -1)) },
        { from: 'DRAFT', to: 'APPLICATION_SUBMITTED', by: user.id, byRole: 'CUSTOMER', remarks: 'Application submitted', at: at(addDays(startDate, -1)) },
        { from: 'APPLICATION_SUBMITTED', to: 'PAYMENT_PENDING', by: null, byRole: 'SYSTEM', remarks: 'Auto-approved by underwriting rules', at: at(addDays(startDate, -1)) },
        { from: 'PAYMENT_PENDING', to: 'ACTIVE', by: null, byRole: 'SYSTEM', remarks: 'Activated after payment', at: at(startDate) },
      ],
    };
    Object.assign(p, coverDates(p, startDate));
    // premium payments made so far
    let due = startDate;
    while (due && due <= today()) {
      T.payments.insert({
        id: newId(), transactionRef: txnRef('TXN'), customerId: user.id, policyId: p.id, policyNumber: p.policyNumber,
        paymentType: 'PREMIUM', direction: 'INBOUND', amount: p.premiumAmount, paymentMethod: due === startDate ? 'CARD' : 'UPI',
        instrumentMasked: due === startDate ? '**** 1111' : 'auto@upi', status: 'SUCCESS', policyAction: due === startDate ? 'ACTIVATE' : 'INSTALLMENT',
        description: `Premium - ${prod.name}`, createdAt: at(due),
      });
      p.lastPaymentRef = 'seed';
      const next = addMonths(due, PERIOD_MONTHS[p.paymentFrequency]);
      p.nextDueDate = next > p.endDate ? null : next;
      due = p.nextDueDate && p.nextDueDate <= today() ? p.nextDueDate : null;
    }
    return T.policies.insert(p);
  };

  const t = today();
  const health = issue(arjun, 'HEALTH_INDIVIDUAL', { sumInsured: 500000, termYears: 1, dob: '1990-05-14', paymentFrequency: 'ANNUAL' },
    addDays(t, -75), { beneficiaries: [{ id: newId(), fullName: 'Kavya Mehta', relationship: 'SPOUSE', sharePercent: 100 }], riskDetails: { preExistingConditions: 'None' } });
  issue(arjun, 'VEHICLE_FOUR_WHEELER', { sumInsured: 650000, termYears: 1, dob: '1990-05-14', vehicleAge: 3, paymentFrequency: 'ANNUAL' },
    addDays(t, -330), { riskDetails: { registrationNumber: 'KA01MJ4521', make: 'Hyundai', model: 'Creta', fuelType: 'PETROL', vehicleAge: 3 } });
  issue(priya, 'HEALTH_INDIVIDUAL', { sumInsured: 1000000, termYears: 1, dob: '1985-11-02', paymentFrequency: 'ANNUAL' },
    addDays(t, -120), { riskDetails: { preExistingConditions: 'None' } });
  issue(priya, 'LIFE_TERM', { sumInsured: 10000000, termYears: 25, dob: '1985-11-02', paymentFrequency: 'MONTHLY', riders: ['ACCIDENTAL_DEATH'] },
    addDays(t, -140), { beneficiaries: [{ id: newId(), fullName: 'Rohan Sharma', relationship: 'SPOUSE', sharePercent: 60 }, { id: newId(), fullName: 'Anaya Sharma', relationship: 'DAUGHTER', sharePercent: 40 }] });
  const home = issue(priya, 'HOME_COMPREHENSIVE', { sumInsured: 8000000, termYears: 1, dob: '1985-11-02', paymentFrequency: 'ANNUAL' },
    addDays(t, -160), { riskDetails: { propertyAddress: '45 Park Street, Kolkata 700016', propertyType: 'APARTMENT', builtUpAreaSqft: 1450 } });

  // An application waiting for underwriting (admin can approve it)
  const lifeProd = product('LIFE_TERM');
  const bigQuote = calculatePremium(lifeProd, { sumInsured: 30000000, termYears: 30, age: ageOn('1990-05-14'), paymentFrequency: 'ANNUAL' });
  T.policies.insert({
    id: nextSequence('policy', 1001), applicationNumber: `APP-${t.slice(0, 4)}-${nextSequence('application', 500001)}`, policyNumber: null,
    customerId: arjun.id, customerName: arjun.fullName, productId: lifeProd.id, productCode: 'LIFE_TERM', productName: lifeProd.name,
    categoryCode: 'LIFE', sumInsured: 30000000, termYears: 30, tripDays: null, paymentFrequency: 'ANNUAL',
    premiumAmount: bigQuote.installmentPremium, annualPremium: bigQuote.totalAnnualPremium, status: 'UNDER_REVIEW',
    startDate: null, endDate: null, nextDueDate: null,
    insured: { name: arjun.fullName, dob: '1990-05-14', gender: 'MALE', relation: 'SELF', smoker: false, members: 1, riders: [] },
    riskDetails: {}, quote: bigQuote, beneficiaries: [{ id: newId(), fullName: 'Kavya Mehta', relationship: 'SPOUSE', sharePercent: 100 }],
    renewalCount: 0, createdAt: at(addDays(t, -2)),
    history: [
      { from: null, to: 'DRAFT', by: arjun.id, byRole: 'CUSTOMER', remarks: 'Application created', at: at(addDays(t, -2)) },
      { from: 'DRAFT', to: 'APPLICATION_SUBMITTED', by: arjun.id, byRole: 'CUSTOMER', remarks: 'Application submitted', at: at(addDays(t, -2)) },
      { from: 'APPLICATION_SUBMITTED', to: 'UNDER_REVIEW', by: null, byRole: 'SYSTEM', remarks: 'Referred to underwriter: Sum assured above Rs 2 crore', at: at(addDays(t, -2)) },
    ],
  });

  // A new claim waiting for review
  T.claims.insert({
    id: newId(), claimNumber: `CLM-HLT-${t.slice(0, 4)}-${String(nextSequence('claim')).padStart(6, '0')}`,
    customerId: arjun.id, customerName: arjun.fullName, policyId: health.id, policyNumber: health.policyNumber, productName: health.productName,
    categoryCode: 'HEALTH', insuredName: arjun.fullName, sumInsured: health.sumInsured, claimType: 'DAYCARE_TREATMENT', status: 'SUBMITTED',
    incidentDate: addDays(t, -6), incidentLocation: 'Manipal Hospital, Bengaluru', hospitalName: 'Manipal Hospital',
    description: 'Cataract surgery of the left eye done as a daycare procedure under local anaesthesia.',
    claimedAmount: 48000, approvedAmount: null, settledAmount: null, verified: false,
    requiredDocuments: ['HOSPITAL_BILLS', 'DISCHARGE_SUMMARY'], additionalDocumentsRequested: [], documents: [], settlement: null,
    createdAt: at(addDays(t, -5)),
    history: [{ from: null, to: 'SUBMITTED', by: arjun.id, byRole: 'CUSTOMER', remarks: 'Claim submitted by customer', at: at(addDays(t, -5)) }],
  });

  // A settled claim
  const settledOn = addDays(t, -40);
  const claimId = newId();
  const ref = txnRef('STL');
  const claimNumber = `CLM-HOM-${t.slice(0, 4)}-${String(nextSequence('claim')).padStart(6, '0')}`;
  T.payments.insert({
    id: newId(), transactionRef: ref, customerId: priya.id, policyId: home.id, policyNumber: home.policyNumber, claimId, claimNumber,
    paymentType: 'CLAIM_SETTLEMENT', direction: 'OUTBOUND', amount: 62000, paymentMethod: 'BANK_TRANSFER', status: 'SUCCESS',
    description: `Claim settlement for ${claimNumber}`, createdAt: at(settledOn),
  });
  T.claims.insert({
    id: claimId, claimNumber, customerId: priya.id, customerName: priya.fullName, policyId: home.id, policyNumber: home.policyNumber,
    productName: home.productName, categoryCode: 'HOME', insuredName: priya.fullName, sumInsured: home.sumInsured, claimType: 'WATER_LEAKAGE',
    status: 'SETTLED', incidentDate: addDays(t, -55), incidentLocation: '45 Park Street, Kolkata',
    description: 'Burst concealed water pipe in the kitchen wall damaged the flooring and modular cabinets.',
    claimedAmount: 70000, approvedAmount: 62000, settledAmount: 62000, verified: true, verificationNotes: 'Surveyor visit completed',
    requiredDocuments: ['PROPERTY_PHOTOS', 'PLUMBER_REPORT', 'REPAIR_ESTIMATE'], additionalDocumentsRequested: [],
    documents: [], settlement: { amount: 62000, paymentRef: ref, settledBy: 1, settledAt: at(settledOn) },
    createdAt: at(addDays(t, -52)), adminRemarks: 'Rs 8,000 deducted for depreciation on cabinets',
    history: [
      { from: null, to: 'SUBMITTED', by: priya.id, byRole: 'CUSTOMER', remarks: 'Claim submitted by customer', at: at(addDays(t, -52)) },
      { from: 'SUBMITTED', to: 'UNDER_REVIEW', by: 1, byRole: 'ADMIN', remarks: 'Claim taken up for review', at: at(addDays(t, -50)) },
      { from: 'UNDER_REVIEW', to: 'APPROVED', by: 1, byRole: 'ADMIN', remarks: 'Approved for Rs 62,000.00', at: at(addDays(t, -42)) },
      { from: 'APPROVED', to: 'PROCESSING', by: 1, byRole: 'ADMIN', remarks: 'Settlement initiated', at: at(settledOn) },
      { from: 'PROCESSING', to: 'SETTLED', by: 1, byRole: 'ADMIN', remarks: `Settled via payment ${ref}`, at: at(settledOn) },
    ],
  });

  T.contacts.insert({ id: newId(), name: 'Ravi Kumar', email: 'ravi@example.com', phone: '9123456780', subject: 'Family floater for parents',
    message: 'Can I add my parents aged 62 and 58 to the family floater plan?', createdAt: at(addDays(t, -3)) });
  notify(arjun.id, 'POLICY', 'Welcome back', 'Your sample policies are ready. Explore your dashboard!', null, null);
}