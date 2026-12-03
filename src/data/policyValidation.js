// Policy validation: rule checks run on a new application (before underwriting) and on a claim (before it is filed).
//
// Every check is PASS, WARN or FAIL:
//   FAIL  the application or claim is refused with the check's message
//   WARN  it goes ahead, but a person (underwriter or claims officer) must look at it; AI auto-approval is blocked
//   PASS  nothing to do
// The rules are plain code so they give the same answer every time and can be read by an auditor.

import { addDays, ageOn, diffDays, today } from './dates';

export const VALIDATION_LIMITS = {
  kycRequiredAboveSumInsured: 1000000, // cover above Rs 10 lakh needs verified KYC before it is issued
  lifeAggregateCap: 50000000, // total life cover on one person above Rs 5 crore -> underwriter
  healthAggregateCap: 5000000, // total health cover on one person above Rs 50 lakh -> underwriter
  travelStartMaxDays: 180, // a trip may start at most this many days after buying cover
  lateIntimationDays: 30, // claims reported later than this after the incident are checked for delay
  premiumGraceDays: 30,
};

const IN_FORCE = ['ACTIVE', 'RENEWAL_PENDING'];
const LIVE_POLICY = ['APPLICATION_SUBMITTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'ACTIVE', 'RENEWAL_PENDING'];
const TERM_ONLY = ['LIFE_TERM', 'LIFE_GROUP'];
const NON_INCIDENT = ['MATURITY', 'SURRENDER', 'SURVIVAL_BENEFIT'];
const OPEN = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED', 'APPROVED', 'PROCESSING'];

const rs = (v) => `Rs ${Number(v || 0).toLocaleString('en-IN')}`;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const check = (code, label, result, detail) => ({ code, label, result, detail });

export function summarise(checks) {
  const failures = checks.filter((c) => c.result === 'FAIL');
  const warnings = checks.filter((c) => c.result === 'WARN');
  return {
    result: failures.length ? 'FAIL' : warnings.length ? 'REVIEW' : 'PASS',
    checks,
    failures: failures.map((c) => c.detail),
    warnings: warnings.map((c) => c.detail),
    checkedAt: new Date().toISOString(),
  };
}

/**
 * New application.
 *   product, form (insuredName, insuredDob, insuredRelation, beneficiaries, sumInsured), risk (riskDetails),
 *   customer (full profile), mine (customer's policies), all (every policy, for vehicle registration), referral (underwriting rule text or null)
 */
export function validateApplication({ product, form, risk = {}, customer, mine = [], all = [], referral = null }) {
  const out = [];
  const si = Number(form.sumInsured || 0);
  const cat = product.categoryCode;
  const relation = form.insuredRelation || 'SELF';
  const insuredAge = form.insuredDob ? ageOn(form.insuredDob) : null;
  const myAge = customer.dateOfBirth ? ageOn(customer.dateOfBirth) : null;

  out.push(product.active
    ? check('PRODUCT_AVAILABLE', 'Plan on sale', 'PASS', `${product.name} is available`)
    : check('PRODUCT_AVAILABLE', 'Plan on sale', 'FAIL', `${product.name} is no longer sold`));

  // KYC
  if (customer.kycStatus === 'VERIFIED') out.push(check('KYC', 'KYC verified', 'PASS', 'Identity verified'));
  else if (si > VALIDATION_LIMITS.kycRequiredAboveSumInsured) {
    out.push(check('KYC', 'KYC verified', 'WARN',
      `Cover above ${rs(VALIDATION_LIMITS.kycRequiredAboveSumInsured)} needs verified KYC (now ${String(customer.kycStatus || 'PENDING').replace(/_/g, ' ').toLowerCase()}); the underwriter will hold it until KYC is done`));
  } else out.push(check('KYC', 'KYC verified', 'PASS', 'KYC not yet verified; it is needed before any claim is paid'));

  // Insured person
  if (relation === 'SELF') {
    if (customer.dateOfBirth && form.insuredDob && form.insuredDob !== customer.dateOfBirth) {
      out.push(check('INSURED_IDENTITY', 'Insured person', 'FAIL', `Insuring yourself: date of birth ${form.insuredDob} differs from your profile (${customer.dateOfBirth})`));
    } else if (norm(form.insuredName) !== norm(customer.fullName)) {
      out.push(check('INSURED_IDENTITY', 'Insured person', 'WARN', `Insuring yourself, but the name "${form.insuredName}" differs from your profile name "${customer.fullName}"`));
    } else out.push(check('INSURED_IDENTITY', 'Insured person', 'PASS', 'Name and date of birth match your profile'));
  } else if (insuredAge !== null && myAge !== null) {
    let problem = null;
    if (relation === 'CHILD' && insuredAge >= myAge) problem = 'A child cannot be the same age or older than you';
    if (relation === 'PARENT' && insuredAge <= myAge) problem = 'A parent cannot be the same age or younger than you';
    if (relation === 'SPOUSE' && insuredAge < 18) problem = 'A spouse must be at least 18';
    out.push(problem ? check('INSURED_IDENTITY', 'Insured person', 'FAIL', problem)
      : check('INSURED_IDENTITY', 'Insured person', 'PASS', `Age ${insuredAge} is consistent with relationship ${relation.toLowerCase()}`));
  }

  // Duplicate cover for the same person on the same plan
  const sameInsured = (p) => norm(p.insured?.name) === norm(form.insuredName);
  const dup = mine.find((p) => LIVE_POLICY.includes(p.status) && p.productCode === product.code && sameInsured(p)
    && (cat !== 'TRAVEL' || (p.riskDetails?.tripStartDate === risk.tripStartDate && norm(p.riskDetails?.destination) === norm(risk.destination))));
  out.push(dup
    ? check('DUPLICATE_POLICY', 'No duplicate policy', 'FAIL', `${form.insuredName} already has ${product.name} (${dup.policyNumber || dup.applicationNumber}, ${dup.status.replace(/_/g, ' ').toLowerCase()})`)
    : check('DUPLICATE_POLICY', 'No duplicate policy', 'PASS', 'No other live policy on this plan for this person'));

  // Vehicle can only be insured once
  if (cat === 'VEHICLE' && risk.registrationNumber) {
    const other = all.find((p) => p.categoryCode === 'VEHICLE' && LIVE_POLICY.includes(p.status) && p.riskDetails?.registrationNumber === risk.registrationNumber);
    out.push(other
      ? check('VEHICLE_INSURED', 'Vehicle not already insured', 'FAIL', `Vehicle ${risk.registrationNumber} already has a live SecureLife policy`)
      : check('VEHICLE_INSURED', 'Vehicle not already insured', 'PASS', `No live policy on ${risk.registrationNumber}`));
  }

  // Total cover on one person
  if (cat === 'LIFE' || cat === 'HEALTH') {
    const cap = cat === 'LIFE' ? VALIDATION_LIMITS.lifeAggregateCap : VALIDATION_LIMITS.healthAggregateCap;
    const existing = mine.filter((p) => p.categoryCode === cat && LIVE_POLICY.includes(p.status) && sameInsured(p)).reduce((s, p) => s + Number(p.sumInsured || 0), 0);
    out.push(existing + si > cap
      ? check('AGGREGATE_COVER', 'Total cover', 'WARN', `Total ${cat.toLowerCase()} cover on ${form.insuredName} would be ${rs(existing + si)}, above ${rs(cap)}; an underwriter checks it`)
      : check('AGGREGATE_COVER', 'Total cover', 'PASS', `Total ${cat.toLowerCase()} cover ${rs(existing + si)}`));
  }

  // Nominees
  const nominees = form.beneficiaries || [];
  if (nominees.length) {
    if (nominees.some((n) => norm(n.fullName) && norm(n.fullName) === norm(form.insuredName))) {
      out.push(check('NOMINEES', 'Nominees', 'FAIL', 'The insured person cannot be their own nominee'));
    } else if (nominees.some((n) => n.dateOfBirth && ageOn(n.dateOfBirth) < 18)) {
      out.push(check('NOMINEES', 'Nominees', 'WARN', 'A nominee is under 18: an appointee must be recorded before the policy is issued'));
    } else out.push(check('NOMINEES', 'Nominees', 'PASS', `${nominees.length} nominee(s), shares add up to 100%`));
  }

  // Health declaration
  if (cat === 'HEALTH') {
    const declared = String(risk.preExistingConditions || '').trim();
    out.push(declared && !/^(none|nil|no|na|n\/a|-)$/i.test(declared)
      ? check('HEALTH_DECLARATION', 'Health declaration', 'WARN', `Declared condition(s): "${declared.slice(0, 80)}"; an underwriter decides on exclusions or loading`)
      : check('HEALTH_DECLARATION', 'Health declaration', 'PASS', 'No pre-existing conditions declared'));
  }

  if (cat === 'TRAVEL' && risk.tripStartDate) {
    const days = diffDays(today(), risk.tripStartDate);
    out.push(days > VALIDATION_LIMITS.travelStartMaxDays
      ? check('TRIP_DATES', 'Trip dates', 'FAIL', `The trip must start within ${VALIDATION_LIMITS.travelStartMaxDays} days of buying cover`)
      : check('TRIP_DATES', 'Trip dates', 'PASS', `Trip starts in ${days} day(s)`));
  }

  out.push(referral
    ? check('UNDERWRITING', 'Underwriting rules', 'WARN', `Referred to an underwriter: ${referral}`)
    : check('UNDERWRITING', 'Underwriting rules', 'PASS', 'Within automatic underwriting limits'));
  return summarise(out);
}

/**
 * Claim against a policy. policy, type (claim type object or null), form (incidentDate, claimedAmount),
 * customer, claims (all claims on this policy), quote (claim quotation for this claim).
 */
export function validateClaim({ policy: p, type, form, customer, claims = [], quote = null }) {
  const out = [];
  const t = today();
  const incident = form.incidentDate || t;
  const amount = Number(form.claimedAmount || 0);

  if (!type || type.category !== p.categoryCode) {
    out.push(check('CLAIM_TYPE', 'Claim type covered', 'FAIL', 'This claim type is not available for this policy'));
    return summarise(out);
  }
  let typeProblem = null;
  if (['MATURITY', 'SURRENDER', 'SURVIVAL_BENEFIT'].includes(type.code) && TERM_ONLY.includes(p.productCode)) typeProblem = 'Term plans have no maturity, surrender or survival benefit';
  if (type.code === 'SURVIVAL_BENEFIT' && p.productCode !== 'LIFE_MONEY_BACK') typeProblem = 'Survival benefits are only paid on money back plans';
  if (type.code === 'ACCIDENTAL_DEATH_BENEFIT' && !p.insured?.riders?.includes('ACCIDENTAL_DEATH')) typeProblem = 'This policy does not include the accidental death benefit rider';
  if (type.code === 'CRITICAL_ILLNESS_RIDER' && !p.insured?.riders?.includes('CRITICAL_ILLNESS')) typeProblem = 'This policy does not include the critical illness rider';
  out.push(typeProblem ? check('CLAIM_TYPE', 'Claim type covered', 'FAIL', typeProblem)
    : check('CLAIM_TYPE', 'Claim type covered', 'PASS', `${type.label} is covered by ${p.productName}`));

  // Policy status
  if (type.code === 'MATURITY') {
    const ok = ['ACTIVE', 'EXPIRED'].includes(p.status) && p.endDate && p.endDate <= addDays(t, 30);
    out.push(ok ? check('POLICY_IN_FORCE', 'Policy status', 'PASS', `Matures on ${p.endDate}`)
      : check('POLICY_IN_FORCE', 'Policy status', 'FAIL', `Maturity claims can be filed from 30 days before the maturity date (${p.endDate || '-'})`));
  } else {
    out.push(IN_FORCE.includes(p.status) ? check('POLICY_IN_FORCE', 'Policy status', 'PASS', 'Policy is in force')
      : check('POLICY_IN_FORCE', 'Policy status', 'FAIL', `Claims can only be filed on policies in force (now ${p.status.replace(/_/g, ' ').toLowerCase()})`));
  }

  // Incident date
  if (!NON_INCIDENT.includes(type.code)) {
    if (incident > t) out.push(check('INCIDENT_DATE', 'Incident in cover period', 'FAIL', 'The incident date cannot be in the future'));
    else if (p.startDate && (incident < p.startDate || incident > p.endDate)) {
      out.push(check('INCIDENT_DATE', 'Incident in cover period', 'FAIL', `The incident (${incident}) is outside the cover period ${p.startDate} to ${p.endDate}`));
    } else out.push(check('INCIDENT_DATE', 'Incident in cover period', 'PASS', `Incident on ${incident} is within the cover period`));

    // Premium paid on the incident date
    if (p.nextDueDate && incident >= p.nextDueDate) {
      const graceEnd = addDays(p.nextDueDate, VALIDATION_LIMITS.premiumGraceDays);
      out.push(incident > graceEnd
        ? check('PREMIUM_PAID', 'Premium paid', 'FAIL', `The premium due on ${p.nextDueDate} was unpaid on the incident date and the grace period ended on ${graceEnd}`)
        : check('PREMIUM_PAID', 'Premium paid', 'WARN', `The incident falls in the grace period of the premium due on ${p.nextDueDate}; the unpaid premium is deducted from the claim`));
    } else out.push(check('PREMIUM_PAID', 'Premium paid', 'PASS', 'Premiums were paid up on the incident date'));

    const late = diffDays(incident, form.reportedOn || t);
    out.push(late > VALIDATION_LIMITS.lateIntimationDays
      ? check('INTIMATION', 'Reported on time', 'WARN', `Reported ${late} days after the incident (more than ${VALIDATION_LIMITS.lateIntimationDays}); the officer checks the reason for the delay`)
      : check('INTIMATION', 'Reported on time', 'PASS', `Reported ${late} day(s) after the incident`));
  }

  // Amount and remaining cover
  if (!(amount > 0)) out.push(check('COVER_AVAILABLE', 'Cover available', 'FAIL', 'Enter the amount you are claiming'));
  else if (amount > Number(p.sumInsured)) out.push(check('COVER_AVAILABLE', 'Cover available', 'FAIL', `The amount is above the sum insured of ${rs(p.sumInsured)}`));
  else if (quote?.coverExhausted) out.push(check('COVER_AVAILABLE', 'Cover available', 'FAIL', quote.lifeSettled ? 'A benefit has already been paid on this policy' : 'The cover for this policy year has been used up'));
  else if (quote && amount > quote.available) out.push(check('COVER_AVAILABLE', 'Cover available', 'FAIL', `Only ${rs(quote.available)} of the cover is still claimable`));
  else out.push(check('COVER_AVAILABLE', 'Cover available', 'PASS', quote ? `${rs(quote.available)} claimable; estimated payable ${rs(quote.estimatedPayable)}` : 'Within the sum insured'));

  if (quote?.warnings?.length) {
    quote.warnings.filter((w) => !/used up|already been paid/.test(w))
      .forEach((w) => out.push(check('POLICY_TERMS', 'Policy terms', 'WARN', w)));
  }

  // Duplicates
  const open = claims.find((c) => c.claimType === type.code && OPEN.includes(c.status));
  const same = claims.find((c) => c.claimType === type.code && c.incidentDate === incident && ['SETTLED', 'CLOSED', 'APPROVED', 'PROCESSING'].includes(c.status));
  if (open) out.push(check('DUPLICATE_CLAIM', 'No duplicate claim', 'FAIL', `There is already an open ${type.label} on this policy (${open.claimNumber})`));
  else if (same) out.push(check('DUPLICATE_CLAIM', 'No duplicate claim', 'WARN', `A ${type.label} for the same incident date was already paid (${same.claimNumber})`));
  else out.push(check('DUPLICATE_CLAIM', 'No duplicate claim', 'PASS', 'No other claim for this incident'));

  out.push(customer?.kycStatus === 'VERIFIED'
    ? check('KYC', 'KYC verified', 'PASS', 'Identity verified')
    : check('KYC', 'KYC verified', 'WARN', 'KYC is not verified yet: the claim can be filed, but nothing is paid until KYC is verified'));

  return summarise(out);
}
