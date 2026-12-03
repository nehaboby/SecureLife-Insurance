# Sample KYC documents (fictional)

Plain test cards for the demo customer Arjun Mehta (customer@insurance.com / Customer@123, DOB 1990-05-14).
They are not replicas of any government ID and say so on the card, so the AI is expected to flag them and send
them to a KYC officer: a document marked as a test should never be verified automatically.

Arjun is already VERIFIED in the demo data. To test KYC, register a new customer named **Arjun Mehta** with date of
birth **14-05-1990**, then open **KYC Verification**:

| File | Document type | Number | Expected |
|---|---|---|---|
| 1-PAN-arjun-matching.png | PAN card | ABCPM1234K | Name, DOB and number match; flagged as a test document -> KYC officer |
| 2-PAN-arjun-wrong-dob.png | PAN card | ABCPM1234K | Date of birth check FAILS -> KYC officer |

Each PAN-format number can be used by one account only: the second account that submits ABCPM1234K is refused.
Format checks run before upload: try `ABCCM1234K` (4th letter must be P) or Aadhaar `234567890125` (bad check digit).
A valid test Aadhaar number for the format check is `2345 6789 0124`.
