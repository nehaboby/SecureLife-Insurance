// Service layer of the app. It plays the role of the backend "microservices"
// (users, catalog, policies, payments, claims, documents, notifications, admin)
// but stores everything in the browser's localStorage.

import { AppError, clearAll, newId, nextSequence, read, table, write } from './storage';
import { blobLink, deleteBlob, storageStatus, uploadToBlob } from './fileStore';
import { assessClaimWithAi } from './aiClient';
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
};

const now = () => new Date().toISOString();
const SESSION_HOURS = 24;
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

async function hashPassword(email, password) {
  const text = `securelife:${email.trim().toLowerCase()}:${password}`;
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0; // fallback for very old browsers
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `x${h}`;
}

const publicUser = (u) => {
  if (!u) return null;
  const { passwordHash, ...rest } = u;
  return rest;
};

export function currentUser() {
  const s = read('session', null);
  if (!s || s.expiresAt < Date.now()) return null;
  const u = T.users.find(s.userId);
  return u && u.active ? publicUser(u) : null;
}

function requireUser(roles) {
  const u = currentUser();
  if (!u) throw new AppError('Please log in to continue');
  if (roles && !roles.includes(u.role)) throw new AppError('You do not have permission to do this');
  return u;
}

const isStaff = (u) => u.role === 'ADMIN' || u.role === 'AGENT';

function requireOwnerOrStaff(ownerId) {
  const u = requireUser();
  if (!isStaff(u) && u.id !== ownerId) throw new AppError('You do not have access to this record');
  return u;
}

function startSession(user) {
  write('session', { userId: user.id, expiresAt: Date.now() + SESSION_HOURS * 3600 * 1000 });
}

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
    if (!PASSWORD_RULE.test(form.password || '')) throw new AppError(PASSWORD_MSG);
    if (!form.dateOfBirth) throw new AppError('Date of birth is required');
    if (ageOn(form.dateOfBirth) < 18) throw new AppError('You must be at least 18 years old to register');
    if (T.users.where((u) => u.email === email).length) throw new AppError('An account with this email already exists');
    const user = T.users.insert({
      id: nextSequence('user'),
      email,
      passwordHash: await hashPassword(email, form.password),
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

  async login(email, password) {
    const e = (email || '').trim().toLowerCase();
    const user = T.users.where((u) => u.email === e)[0];
    if (!user || user.passwordHash !== (await hashPassword(e, password || ''))) {
      throw new AppError('Invalid email or password');
    }
    if (!user.active) throw new AppError('Your account is deactivated. Please contact support.');
    T.users.update(user.id, { lastLoginAt: now() });
    startSession(user);
    return publicUser(user);
  },

  logout() {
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
    if (full.passwordHash !== (await hashPassword(full.email, currentPassword))) {
      throw new AppError('Current password is incorrect');
    }
    if (!PASSWORD_RULE.test(newPassword || '')) throw new AppError(PASSWORD_MSG);
    T.users.update(u.id, { passwordHash: await hashPassword(full.email, newPassword) });
  },
};

export const users = {
  list({ role = 'CUSTOMER', search = '' } = {}) {
    requireUser(['ADMIN', 'AGENT']);
    const s = search.trim().toLowerCase();
    return T.users
      .where((u) => (!role || u.role === role) && (!s || u.fullName.toLowerCase().includes(s) || u.email.includes(s)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(publicUser);
  },
  setActive(id, active) {
    const me = requireUser(['ADMIN']);
    if (me.id === id && !active) throw new AppError('You cannot deactivate your own account');
    return publicUser(T.users.update(id, { active }));
  },
  setKyc(id, kycStatus) {
    requireUser(['ADMIN']);
    return publicUser(T.users.update(id, { kycStatus }));
  },
  async createStaff(form) {
    requireUser(['ADMIN']);
    const email = (form.email || '').trim().toLowerCase();
    if (!form.fullName?.trim()) throw new AppError('Name is required');
    if (!EMAIL_RULE.test(email)) throw new AppError('Please enter a valid email address');
    if (!PHONE_RULE.test(form.phone || '')) throw new AppError('Phone must be a valid 10-digit Indian mobile number');
    if (!PASSWORD_RULE.test(form.password || '')) throw new AppError(PASSWORD_MSG);
    if (T.users.where((u) => u.email === email).length) throw new AppError('An account with this email already exists');
    const user = T.users.insert({
      id: nextSequence('user'), email, passwordHash: await hashPassword(email, form.password), fullName: form.fullName.trim(),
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
  return { ...p, renewable: isRenewable(p), claimable: ['ACTIVE', 'RENEWAL_PENDING'].includes(p.status) };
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

export const policies = {
  /** Purchase steps 5-7: application form, nominees, server-side pricing, auto underwriting. */
  apply(form) {
    const u = requireUser(['CUSTOMER']);
    const product = catalog.product(form.productId);
    const age = ageOn(form.insuredDob || today());
    const risk = { ...(form.riskDetails || {}) };
    if (product.categoryCode === 'VEHICLE') risk.vehicleAge = Number(form.vehicleAge || 0);
    validateApplication(product.categoryCode, form, risk);
    const quote = calculatePremium(product, {
      sumInsured: form.sumInsured, termYears: form.termYears, age, smoker: form.smoker, members: form.members,
      vehicleAge: form.vehicleAge, tripDays: form.tripDays, paymentFrequency: form.paymentFrequency, riders: form.riders || [],
    });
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
      beneficiaries: (form.beneficiaries || []).map((b) => ({ ...b, id: newId(), sharePercent: Number(b.sharePercent) })),
      renewalCount: 0,
      history: [{ from: null, to: 'DRAFT', by: u.id, byRole: u.role, remarks: 'Application created', at: now() }],
      createdAt: now(),
    });
    if (!form.saveAsDraft) return policies.submit(p.id);
    return decoratePolicy(p);
  },

  submit(id) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(id);
    if (!p || p.customerId !== u.id) throw new AppError('Policy not found');
    if (p.status !== 'DRAFT') throw new AppError('Only draft applications can be submitted');
    p.submittedAt = now();
    movePolicy(p, 'APPLICATION_SUBMITTED', u, 'Application submitted');
    const reason = underwritingReferral(p);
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
    requireOwnerOrStaff(p.customerId);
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
  return b;
}

function saveClaim(c) {
  return decorateClaim(T.claims.update(c.id, c));
}

function findClaim(id) {
  const c = T.claims.find(id);
  if (!c) throw new AppError('Claim not found');
  return c;
}

export const claims = {
  types: (category) => claimTypesFor(category),

  /** Claim workflow steps 2-7. */
  submit(form) {
    const u = requireUser(['CUSTOMER']);
    const p = T.policies.find(form.policyId);
    if (!p || p.customerId !== u.id) throw new AppError('Please choose one of your policies');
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
    requireOwnerOrStaff(c.customerId);
    return decorateClaim(c);
  },

  attachDocument(id, document) {
    const c = findClaim(id);
    const u = requireOwnerOrStaff(c.customerId);
    if (['SETTLED', 'REJECTED', 'CLOSED'].includes(c.status)) throw new AppError('This claim is closed for new documents');
    c.documents = [...c.documents, { documentId: document.id, documentType: document.documentType, fileName: document.fileName, uploadedBy: u.id, uploadedAt: now() }];
    return saveClaim(c);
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
    const store = await storageStatus();
    const maxBytes = store.blob ? store.maxMb * 1024 * 1024 : MAX_UPLOAD_BYTES;
    if (file.size > maxBytes) {
      throw new AppError(store.blob ? `File is too large. Maximum ${store.maxMb} MB.` : 'File is too large. Maximum 1.5 MB (browser storage limit).');
    }
    const record = {
      id: newId(), ownerUserId: u.id, ownerType, referenceId, documentType: documentType || 'OTHER',
      fileName: file.name.replace(/[^\w.\- ]/g, '_'), contentType: file.type, size: file.size, uploadedAt: now(),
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
    T.documents.delete(id);
    if (d.blobName) deleteBlob(d.blobName);
  },
  /** mode: "download" saves the file, "view" opens it in a new tab. */
  async open(id, mode = 'download') {
    const d = T.documents.find(id);
    if (!d) throw new AppError('Document not found');
    requireOwnerOrStaff(d.ownerUserId);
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
    id: nextSequence('user'), email, passwordHash: await hashPassword(email, password), fullName, phone, role, active: true,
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