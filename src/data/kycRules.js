// KYC document rules: which identity documents are accepted and how their numbers are checked
// before anything is uploaded or sent to the AI.

// Verhoeff checksum tables (the last digit of an Aadhaar number is a Verhoeff check digit).
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function verhoeffValid(num) {
  let c = 0;
  const digits = String(num).split('').reverse().map(Number);
  digits.forEach((d, i) => { c = D[c][P[i % 8][d]]; });
  return c === 0;
}

export const KYC_DOCUMENTS = {
  AADHAAR: {
    label: 'Aadhaar card', hint: '12 digits, e.g. 2345 6789 0124', expires: false,
    normalise: (v) => v.replace(/[\s-]/g, ''),
    check: (n) => (!/^[2-9]\d{11}$/.test(n) ? 'Aadhaar must be 12 digits and cannot start with 0 or 1'
      : !verhoeffValid(n) ? 'This is not a valid Aadhaar number (check digit does not match)' : null),
  },
  PAN: {
    label: 'PAN card', hint: '10 characters, e.g. ABCPM1234K', expires: false,
    normalise: (v) => v.replace(/\s/g, '').toUpperCase(),
    check: (n) => (!/^[A-Z]{5}\d{4}[A-Z]$/.test(n) ? 'PAN must be 5 letters, 4 digits and 1 letter (e.g. ABCPM1234K)'
      : n[3] !== 'P' ? 'The 4th character of an individual PAN must be P' : null),
  },
  PASSPORT: {
    label: 'Passport', hint: '1 letter and 7 digits, e.g. K1234567', expires: true,
    normalise: (v) => v.replace(/\s/g, '').toUpperCase(),
    check: (n) => (/^[A-PR-WY][1-9]\d{6}$/.test(n) ? null : 'Passport number must be 1 letter followed by 7 digits'),
  },
  DRIVING_LICENCE: {
    label: 'Driving licence', hint: 'State code + RTO + year + number, e.g. KA0120150012345', expires: true,
    normalise: (v) => v.replace(/[\s-]/g, '').toUpperCase(),
    check: (n) => (/^[A-Z]{2}\d{2}(19|20)\d{2}\d{7}$/.test(n) ? null : 'Driving licence must look like KA0120150012345 (15 characters)'),
  },
  VOTER_ID: {
    label: 'Voter ID (EPIC)', hint: '3 letters and 7 digits, e.g. ABC1234567', expires: false,
    normalise: (v) => v.replace(/\s/g, '').toUpperCase(),
    check: (n) => (/^[A-Z]{3}\d{7}$/.test(n) ? null : 'Voter ID must be 3 letters followed by 7 digits'),
  },
};

/** Returns { number, error } with the number in its normal form. */
export function validateKycNumber(type, raw) {
  const rule = KYC_DOCUMENTS[type];
  if (!rule) return { number: '', error: 'Choose a document type' };
  const number = rule.normalise(String(raw || ''));
  if (!number) return { number, error: 'Enter the document number' };
  return { number, error: rule.check(number) };
}

export const maskNumber = (n) => (n ? `${'•'.repeat(Math.max(0, n.length - 4))}${n.slice(-4)}` : '');
