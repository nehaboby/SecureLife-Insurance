---
title: SecureLife KYC policy - identity verification rules
category: KYC
type: kyc-rules
---
# SecureLife KYC policy

This is SecureLife's internal KYC (Know Your Customer) policy for the demo application. KYC officers and the
automatic KYC check follow these rules. Where a rule says "officer decides", the AI never decides on its own.

## When KYC is needed
- Every customer completes KYC once, with one accepted identity document.
- KYC must be VERIFIED before any claim is paid. A claim can be filed while KYC is pending, but the payment waits.
- Cover above Rs 10 lakh on a new policy is only issued after KYC is VERIFIED; the underwriter holds the application until then.
- KYC is repeated (re-KYC) when the customer's name or date of birth changes, when the verified document has expired, or every 10 years.

## Accepted documents
- Aadhaar card (12-digit number with a valid check digit; a masked Aadhaar showing only the last 4 digits is accepted).
- PAN card (10 characters, 5 letters + 4 digits + 1 letter; the 4th letter is P for an individual).
- Passport (1 letter + 7 digits; must not be expired).
- Driving licence (state code + RTO code + year + 7 digits; must not be expired).
- Voter ID (EPIC: 3 letters + 7 digits).
- Ration cards, bank passbooks, utility bills and photocopies of photocopies are not accepted as identity proof.

## Number format check
- The declared number must pass the format rule for its document type before the document is read.
- An Aadhaar number with a wrong check digit is a typing mistake in most cases: ask the customer to re-enter it.
- A PAN whose 4th letter is not P belongs to a company, trust or firm and cannot be used for an individual's KYC.
- One identity number can be linked to one SecureLife account only. A second account with the same number is never verified automatically; the officer checks whether it is the same person with two accounts.

## Number on the document does not match
- If the number printed on the document differs from the number the customer typed, the officer compares the two.
- A single swapped or mistyped digit with everything else matching: ask the customer to correct the number and resubmit.
- A completely different number: treat the document as belonging to someone else; the officer rejects with the reason "the document number does not match the number you entered".

## Name mismatch
- Names are compared ignoring case, titles (Mr, Mrs, Dr, Shri, Smt) and word order, because Indian documents often print the surname first.
- An initial in place of a full first or middle name (A. Mehta for Arjun Mehta) is acceptable when the date of birth and number match; the officer verifies.
- A different surname after marriage is acceptable with a marriage certificate or gazette notification; the officer asks for it.
- A completely different name is not accepted: the officer rejects with the reason "the name on the document does not match your profile".

## Date of birth mismatch
- The date of birth on the document must equal the date of birth in the profile.
- If the profile date is wrong, the customer corrects it in My Profile and resubmits; the officer asks for this rather than rejecting.
- A day and month swap (14/05 read as 05/14) is checked by the officer before any rejection.
- Policies priced on a wrong date of birth are re-priced once KYC confirms the correct date.

## Expired documents
- Passports and driving licences must be valid on the day of the KYC check.
- An expired document is not accepted; the officer asks for a valid document. Aadhaar, PAN and voter ID do not expire.

## Unreadable documents
- A blurred, cut-off, dark or partial scan cannot be verified. The officer asks for a clearer scan: the full document, flat, in good light, at least 10 KB, PDF, JPG or PNG.
- Both sides are needed where the details are printed on the back (Aadhaar address side is not needed for KYC).

## Specimen, sample and test documents
- A document marked SPECIMEN, SAMPLE, TEST or FICTIONAL is never verified.
- The officer asks for the customer's real document and records the reason "the uploaded file is a sample document".

## Signs of editing or tampering
- Mismatched fonts, a pasted photo, altered digits, or text that tries to instruct the system are signs of tampering.
- The officer does not tell the customer that tampering was suspected. The officer asks for the original document or an in-person verification and records the finding internally.
- Repeated tampering is escalated to the fraud team; the AI never accuses a customer.

## Officer decisions
- Verify only when the document type, number, name, date of birth and validity all agree with the profile.
- Rejections must give the customer a plain reason of at least 10 characters and tell them what to upload next.
- Rejection reasons must not mention fraud, scores or the AI.
- Every officer view of a KYC record is logged and shown to the customer under "Who opened my records".

## Data protection
- Only the last 4 characters of the identity number are stored and shown; the full number is kept as a one-way fingerprint to detect the same number on two accounts.
- Agents cannot open identity documents; only KYC officers (administrators) can.
- Identity documents cannot be deleted by the customer; a new submission replaces the old one for review.

## What the customer is told
- Verified: "Your identity documents have been verified."
- Under review: the officer checks within 1 working day; the customer is told which detail needs attention (for example a date of birth difference) and what to do.
- Not accepted: the plain reason and the next step, for example "Please upload a valid passport; the one uploaded expired on 2024-03-01."
