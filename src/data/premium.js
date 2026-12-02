// Premium rating engine.
//
// base premium = sumInsured / 1000 x product.baseRate  (annual, or per trip for travel)
// Loadings by category:
//   LIFE    : +6% per year of age above 25, tobacco +60%, term (term plan), riders
//   HEALTH  : age band, family floater / group size, tobacco +25%
//   VEHICLE : -3% per year of vehicle age (max 10) except third-party only
//   HOME    : base rate only
//   TRAVEL  : trip length, age over 60, family members
// GST 18% is added. Instalment loadings: half-yearly 2%, quarterly 3%, monthly 5%.

import { AppError } from './storage';

export const GST_RATE = 0.18;
const MIN_PREMIUM = 500;
export const RIDER_LOADING = { ACCIDENTAL_DEATH: 0.1, CRITICAL_ILLNESS: 0.15, WAIVER_OF_PREMIUM: 0.05 };
const INSTALMENTS = { ANNUAL: 1, HALF_YEARLY: 2, QUARTERLY: 4, MONTHLY: 12, SINGLE: 1 };
const MODAL_LOADING = { ANNUAL: 1, HALF_YEARLY: 1.02, QUARTERLY: 1.03, MONTHLY: 1.05, SINGLE: 1 };

export const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

const label = (code) => {
  const s = code.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function validate(p, req) {
  const cat = p.categoryCode;
  if (!p.active) throw new AppError('This product is not currently available');
  const si = Number(req.sumInsured);
  if (!si || si < p.minSumInsured || si > p.maxSumInsured) {
    throw new AppError(`Sum insured must be between ${p.minSumInsured.toLocaleString('en-IN')} and ${p.maxSumInsured.toLocaleString('en-IN')}`);
  }
  if (cat !== 'TRAVEL') {
    const t = Number(req.termYears);
    if (!t || t < p.minTermYears || t > p.maxTermYears) {
      throw new AppError(`Policy term must be between ${p.minTermYears} and ${p.maxTermYears} years`);
    }
  }
  if (['LIFE', 'HEALTH', 'TRAVEL'].includes(cat) && (req.age === null || req.age === undefined || req.age === '')) {
    throw new AppError('Age of the insured person is required');
  }
  if (req.age !== null && req.age !== undefined && req.age !== '' && (req.age < p.minEntryAge || req.age > p.maxEntryAge)) {
    throw new AppError(`Entry age for this plan is ${p.minEntryAge} to ${p.maxEntryAge} years`);
  }
  if (cat === 'TRAVEL') {
    const max = p.code === 'TRAVEL_STUDENT' ? 730 : p.code === 'TRAVEL_BUSINESS' ? 365 : 180;
    if (!req.tripDays || req.tripDays < 1 || req.tripDays > max) throw new AppError(`Trip duration must be 1 to ${max} days`);
  }
  if (req.riders?.length && cat !== 'LIFE') throw new AppError('Riders are only available on life insurance plans');
}

/** Returns a full premium quote with a line-by-line breakdown. */
export function calculatePremium(product, req) {
  validate(product, req);
  const cat = product.categoryCode;
  const code = product.code;
  const travel = cat === 'TRAVEL';
  const term = travel ? 1 : Number(req.termYears);
  const frequency = travel ? 'SINGLE' : req.paymentFrequency || 'ANNUAL';
  const members = Number(req.members || 1);
  const lines = [];

  const base = (Number(req.sumInsured) / 1000) * product.baseRate;
  lines.push({ label: 'Base premium', amount: round2(base) });
  let premium = base;
  const load = (factor, text) => {
    const updated = premium * factor;
    if (round2(updated - premium) !== 0) lines.push({ label: text, amount: round2(updated - premium) });
    premium = updated;
  };

  if (cat === 'LIFE') {
    load(1 + Math.max(0, req.age - 25) * 0.06, `Age loading (${req.age} yrs)`);
    if (req.smoker) load(1.6, 'Tobacco user loading');
    if (code === 'LIFE_TERM') load(1 + (term - 10) * 0.01, `Policy term loading (${term} yrs)`);
    if (code.includes('GROUP')) load(members * 0.85, `Group size (${members} members)`);
    const beforeRiders = premium;
    (req.riders || []).forEach((r) => {
      const add = beforeRiders * (RIDER_LOADING[r] || 0);
      lines.push({ label: `${label(r)} rider`, amount: round2(add) });
      premium += add;
    });
  } else if (cat === 'HEALTH') {
    const a = req.age;
    const band = a <= 35 ? 1 : a <= 45 ? 1.35 : a <= 55 ? 1.8 : a <= 65 ? 2.6 : 3.4;
    load(band, `Age band loading (${a} yrs)`);
    if (code.includes('GROUP')) load(members * 0.85, `Group size (${members} members)`);
    else if (code.includes('FLOATER') && members > 1) load(1 + (members - 1) * 0.4, `Family floater (${members} members)`);
    if (req.smoker) load(1.25, 'Tobacco user loading');
  } else if (cat === 'VEHICLE') {
    if (code !== 'VEHICLE_THIRD_PARTY') {
      const va = Number(req.vehicleAge || 0);
      load(1 - Math.min(va, 10) * 0.03, `Vehicle age adjustment (${va} yrs)`);
    }
  } else if (cat === 'TRAVEL') {
    load(Math.pow(Math.max(req.tripDays, 1) / 7, 0.8), `Trip duration (${req.tripDays} days)`);
    if (req.age > 60 && code !== 'TRAVEL_SENIOR') load(1.8, 'Senior traveller loading');
    if (code === 'TRAVEL_FAMILY' && members > 1) load(1 + (members - 1) * 0.5, `Family members (${members})`);
  }

  if (premium < MIN_PREMIUM) {
    lines.push({ label: 'Minimum premium adjustment', amount: round2(MIN_PREMIUM - premium) });
    premium = MIN_PREMIUM;
  }
  const net = round2(premium);
  const gst = round2(net * GST_RATE);
  const total = round2(net + gst);
  lines.push({ label: 'Net premium', amount: net });
  lines.push({ label: 'GST @ 18%', amount: gst });
  const perYear = INSTALMENTS[frequency];
  const installment = round2((total * MODAL_LOADING[frequency]) / perYear);

  return {
    productId: product.id,
    productCode: code,
    productName: product.name,
    categoryCode: cat,
    sumInsured: Number(req.sumInsured),
    termYears: term,
    tripDays: travel ? Number(req.tripDays) : null,
    paymentFrequency: frequency,
    basePremium: round2(base),
    netAnnualPremium: net,
    gst,
    totalAnnualPremium: total,
    installmentPremium: installment,
    installmentsPerYear: perYear,
    breakdown: lines,
  };
}
