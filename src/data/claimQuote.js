// Claim quotation: how much of a customer's cover is still claimable, and an estimate of what a claim would pay.
//
// The rules below come from the product wordings in ai-server/knowledge/products. The estimate is indicative:
// the final amount is set by a Claims Officer (or by the AI assessment within its guardrails) from the documents.

import { addDays, addYears, diffDays, today } from './dates';
import { round2 } from './premium';

const PAID_STATUSES = ['APPROVED', 'PROCESSING', 'SETTLED', 'CLOSED'];
const OPEN_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED'];

/** Claim types that are not affected by the initial waiting period (accidents are covered from day one). */
const ACCIDENT_TYPES = ['ACCIDENTAL_INJURY', 'ACCIDENTAL_DEATH_BENEFIT', 'TRAVEL_PERSONAL_ACCIDENT', 'ACCIDENT_DAMAGE',
  'THIRD_PARTY_LIABILITY', 'EMERGENCY_EVACUATION'];
const TRAVEL_MEDICAL = ['TRAVEL_MEDICAL_EMERGENCY', 'EMERGENCY_EVACUATION', 'TRAVEL_PERSONAL_ACCIDENT'];
const LIFE_ONE_TIME = ['DEATH', 'ACCIDENTAL_DEATH_BENEFIT', 'MATURITY', 'SURRENDER'];
const TERM_ONLY = ['LIFE_TERM', 'LIFE_GROUP'];

/** Per-product rules taken from the policy wordings. */
export const PRODUCT_CLAIM_RULES = {
  HEALTH_SENIOR: { copayPct: 20, note: '20% co-payment on every claim' },
  TRAVEL_SENIOR: { copayPct: 10, copayOn: TRAVEL_MEDICAL, note: '10% co-payment on medical claims' },
  HEALTH_FAMILY_FLOATER: { restoration: true, note: '100% restoration once the sum insured is used up in a year' },
  HEALTH_GROUP: { subLimits: { MATERNITY: 50000 }, note: 'Maternity up to Rs 50,000' },
  VEHICLE_THIRD_PARTY: { subLimits: { THIRD_PARTY_LIABILITY: 750000 }, note: 'Third-party property damage up to Rs 7.5 lakh' },
  VEHICLE_FOUR_WHEELER: { deductible: 1000, note: 'Compulsory deductible Rs 1,000 on own-damage claims' },
  VEHICLE_TWO_WHEELER: { deductible: 100, note: 'Compulsory deductible Rs 100 on own-damage claims' },
  VEHICLE_ELECTRIC: { deductible: 1000, note: 'Compulsory deductible Rs 1,000 on own-damage claims' },
  VEHICLE_COMMERCIAL: { deductible: 2000, note: 'Compulsory deductible Rs 2,000 on own-damage claims' },
};
const OWN_DAMAGE = ['ACCIDENT_DAMAGE', 'VEHICLE_FIRE_DAMAGE', 'NATURAL_DISASTER', 'WINDSHIELD_DAMAGE', 'TOTAL_LOSS'];

/** Start and end of the policy year an incident date falls in (health and general cover resets every year). */
export function policyYear(policy, onDate = today()) {
  if (!policy.startDate) return { from: null, to: null };
  let from = policy.startDate;
  while (addYears(from, 1) <= onDate && addYears(from, 1) <= (policy.endDate || onDate)) from = addYears(from, 1);
  const to = addDays(addYears(from, 1), -1);
  return { from, to: policy.endDate && policy.endDate < to ? policy.endDate : to };
}

/**
 * How much of the policy's cover is left.
 * claims: every claim on this policy. excludeClaimId: leave one claim out (to quote that claim itself).
 */
export function coverBalance(policy, claims, { onDate = today(), excludeClaimId = null } = {}) {
  const si = Number(policy.sumInsured) || 0;
  const life = policy.categoryCode === 'LIFE';
  const year = life ? { from: null, to: null } : policyYear(policy, onDate);
  const inYear = (c) => life || !year.from || (c.incidentDate >= year.from && c.incidentDate <= year.to);
  const others = claims.filter((c) => c.policyId === policy.id && c.id !== excludeClaimId && inYear(c));
  const paidOut = round2(others.filter((c) => PAID_STATUSES.includes(c.status))
    .reduce((s, c) => s + Number(c.settledAmount ?? c.approvedAmount ?? 0), 0));
  const reserved = round2(others.filter((c) => OPEN_STATUSES.includes(c.status))
    .reduce((s, c) => s + Number(c.claimedAmount || 0), 0));
  const rules = PRODUCT_CLAIM_RULES[policy.productCode] || {};
  // Restoration: the sum insured is refilled once a year after it has been used up (each claim is still capped at SI).
  const annualLimit = rules.restoration ? si * 2 : si;
  const lifeSettled = life && others.some((c) => PAID_STATUSES.includes(c.status) && LIFE_ONE_TIME.includes(c.claimType));
  const available = lifeSettled ? 0 : round2(Math.max(0, annualLimit - paidOut - reserved));
  return {
    sumInsured: si, annualLimit, paidOut, reserved, available,
    perClaimLimit: Math.min(si, available), periodFrom: year.from, periodTo: year.to,
    restoration: !!rules.restoration, coverExhausted: available <= 0, lifeSettled,
    openClaims: others.filter((c) => OPEN_STATUSES.includes(c.status)).length,
  };
}

/** Indicative surrender value: 30% of premiums paid once two full policy years have been paid, otherwise nil. */
function surrenderValue(policy, premiumsPaid) {
  if (!policy.startDate || diffDays(policy.startDate, today()) < 730) return { amount: 0, note: 'Surrender value is available after 2 full policy years' };
  return { amount: round2(premiumsPaid * 0.3), note: `Indicative: 30% of premiums paid (${premiumsPaid.toLocaleString('en-IN')})` };
}

/**
 * The quotation for one claim (or, with no claimType, just the balance).
 * input: { policy, claims, claimType, claimedAmount, incidentDate, premiumsPaid, waitingPeriodDays, excludeClaimId }
 */
export function claimQuote({ policy, claims, claimType = null, claimedAmount = 0, incidentDate = today(),
  premiumsPaid = 0, waitingPeriodDays = 0, excludeClaimId = null }) {
  const balance = coverBalance(policy, claims, { onDate: incidentDate || today(), excludeClaimId });
  const rules = PRODUCT_CLAIM_RULES[policy.productCode] || {};
  const claimed = Math.max(0, Number(claimedAmount) || 0);
  const lines = [];
  const warnings = [];
  const notes = rules.note ? [rules.note] : [];

  // What this kind of claim can pay at most.
  let cap = balance.perClaimLimit;
  let capLabel = 'Claimable balance';
  if (policy.categoryCode === 'LIFE') {
    if (claimType === 'SURRENDER') {
      const sv = surrenderValue(policy, premiumsPaid);
      cap = sv.amount;
      capLabel = 'Surrender value';
      notes.push(sv.note);
    } else if (claimType === 'SURVIVAL_BENEFIT') {
      cap = round2(balance.sumInsured * 0.2);
      capLabel = 'Survival benefit (20% of sum assured)';
    } else if (claimType === 'MATURITY' && TERM_ONLY.includes(policy.productCode)) {
      cap = 0;
      capLabel = 'Maturity benefit';
      warnings.push('Pure term plans have no maturity benefit');
    } else if (claimType) {
      capLabel = claimType === 'MATURITY' ? 'Maturity benefit' : 'Death benefit / rider';
    }
  }
  const subLimit = claimType && rules.subLimits?.[claimType];
  if (subLimit && subLimit < cap) {
    cap = subLimit;
    capLabel = `Sub-limit for this claim type`;
  }
  cap = round2(Math.max(0, Math.min(cap, balance.available)));

  // Waiting period in the first policy year (accidents are covered from day one).
  const start = policy.startDate;
  const inWaiting = claimType && start && waitingPeriodDays > 0 && !(policy.renewalCount > 0)
    && !ACCIDENT_TYPES.includes(claimType) && incidentDate && diffDays(start, incidentDate) < waitingPeriodDays;
  if (inWaiting) warnings.push(`The incident is within the ${waitingPeriodDays}-day waiting period that started on ${start}; only accident claims are paid in this period`);
  if (balance.coverExhausted) warnings.push(balance.lifeSettled ? 'A benefit has already been paid on this policy' : 'The cover for this policy year has been used up');

  let payable = Math.min(claimed, cap);
  if (claimed > cap && claimType) {
    lines.push({ label: `Above the ${capLabel.toLowerCase()}`, amount: -round2(claimed - cap) });
  }
  if (rules.deductible && OWN_DAMAGE.includes(claimType) && payable > 0) {
    const d = Math.min(rules.deductible, payable);
    lines.push({ label: 'Compulsory deductible', amount: -d });
    payable -= d;
  }
  if (rules.copayPct && payable > 0 && (!rules.copayOn || rules.copayOn.includes(claimType))) {
    const cp = round2((payable * rules.copayPct) / 100);
    lines.push({ label: `Co-payment ${rules.copayPct}%`, amount: -cp });
    payable -= cp;
  }
  if (inWaiting && payable > 0) {
    lines.push({ label: 'Waiting period', amount: -round2(payable) });
    payable = 0;
  }

  return {
    ...balance,
    claimType,
    claimedAmount: claimed,
    maxPayable: cap,
    capLabel,
    deductions: lines,
    estimatedPayable: round2(Math.max(0, payable)),
    redeemableNow: policy.categoryCode === 'LIFE' ? cap : balance.perClaimLimit,
    eligible: cap > 0 && !inWaiting,
    warnings,
    notes,
    quotedAt: new Date().toISOString(),
  };
}
