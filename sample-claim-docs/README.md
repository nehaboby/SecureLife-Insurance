# Sample claim documents for testing the AI claim assessment

Fictional documents (fictional hospital and police station) for the demo customer Arjun Mehta
(customer@insurance.com / Customer@123) and his **CareShield Individual** health policy.

For each scenario: log in as the customer, go to **Submit a Claim**, pick the CareShield Individual policy,
fill in the form with the values below, then upload every file in the folder with the matching document type
(the file name is the document type).

| | 1-approve-accident-injury | 2-reject-cosmetic-surgery | 3-partial-emergency-visit |
|---|---|---|---|
| Claim type | Accidental Injury Claim | Reimbursement Claim | Emergency Medical Claim |
| Incident date | 24-11-2026 | 17-11-2026 | 29-11-2026 |
| Location | Hosur Road, near Silk Board junction, Bengaluru | Greenleaf Multispeciality Hospital, Bengaluru | Greenleaf Multispeciality Hospital, Bengaluru |
| Hospital | Greenleaf Multispeciality Hospital | Greenleaf Multispeciality Hospital | Greenleaf Multispeciality Hospital |
| Claimed amount | 38500 | 85000 | 26000 |
| Expected AI result | APPROVE, approved automatically | REJECT (cosmetic surgery is excluded), officer decides | APPROVE Rs 18,200 of 26,000 (bill is lower), officer decides |

Descriptions to paste:

1. My scooter was hit by a car on Hosur Road. I fractured my right wrist and had surgery at Greenleaf Hospital. Admitted 24 Nov, discharged 26 Nov 2026.
2. I had a rhinoplasty (nose surgery) at Greenleaf Hospital. Admitted on 17 Nov and discharged on 18 Nov 2026.
3. Severe stomach pain at night, treated in the emergency department, diagnosed with a kidney stone and kept overnight.
