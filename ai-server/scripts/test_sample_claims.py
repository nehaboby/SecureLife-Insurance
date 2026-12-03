r"""Tests the AI claim assessment with the sample documents in sample-claim-docs/.

Start the AI server first, then from the ai-server folder run:
    .\.venv\Scripts\python scripts\test_sample_claims.py

It sends each scenario the way the app does and shows what the app would do with the result.
"""
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "sample-claim-docs"
POLICY = {"policyNumber": "HLT-2026-10000001", "productName": "CareShield Individual", "productCode": "HEALTH_INDIVIDUAL",
          "categoryCode": "HEALTH", "status": "ACTIVE", "startDate": "2026-09-19", "endDate": "2027-09-18", "sumInsured": 500000,
          "insured": {"name": "Arjun Mehta", "dob": "1990-05-14", "gender": "MALE", "relation": "SELF", "riders": []},
          "riskDetails": {"preExistingConditions": "None"}}
CUSTOMER = {"customerCode": "CUST100001", "fullName": "Arjun Mehta", "dateOfBirth": "1990-05-14", "age": 36, "gender": "MALE",
            "occupation": "Software Engineer", "city": "Bengaluru", "state": "Karnataka", "kycStatus": "VERIFIED"}
PREVIOUS = [{"claimNumber": "CLM-HLT-2026-000001", "claimTypeLabel": "Daycare Treatment Claim", "status": "SUBMITTED",
             "incidentDate": "2026-11-27", "claimedAmount": 48000, "hospitalName": "Manipal Hospital",
             "description": "Cataract surgery of the left eye done as a daycare procedure under local anaesthesia."}]
SCENARIOS = [
    ("1-approve-accident-injury", "Accidental Injury Claim", "2026-11-24", "Hosur Road, near Silk Board junction, Bengaluru",
     "Greenleaf Multispeciality Hospital", 38500,
     "My scooter was hit by a car on Hosur Road. I fractured my right wrist and had surgery at Greenleaf Hospital. Admitted 24 Nov, discharged 26 Nov 2026."),
    ("2-reject-cosmetic-surgery", "Reimbursement Claim", "2026-11-17", "Greenleaf Multispeciality Hospital, Bengaluru",
     "Greenleaf Multispeciality Hospital", 85000,
     "I had a rhinoplasty (nose surgery) at Greenleaf Hospital. Admitted on 17 Nov and discharged on 18 Nov 2026."),
    ("3-partial-emergency-visit", "Emergency Medical Claim", "2026-11-29", "Greenleaf Multispeciality Hospital, Bengaluru",
     "Greenleaf Multispeciality Hospital", 26000,
     "Severe stomach pain at night, treated in the emergency department, diagnosed with a kidney stone and kept overnight."),
]
MIME = {".pdf": "application/pdf", ".png": "image/png"}

for folder, label, date, place, hospital, amount, desc in SCENARIOS:
    files = sorted((ROOT / folder).iterdir())
    docs = [{"documentId": f.stem, "documentType": f.stem, "fileName": f.name, "contentType": MIME[f.suffix],
             "dataUrl": f"data:{MIME[f.suffix]};base64,{base64.b64encode(f.read_bytes()).decode()}"} for f in files]
    body = {"claim": {"claimNumber": f"CLM-TEST-{folder[0]}", "claimTypeLabel": label, "status": "SUBMITTED", "incidentDate": date,
                      "incidentLocation": place, "hospitalName": hospital, "description": desc, "insuredName": "Arjun Mehta",
                      "claimedAmount": amount, "requiredDocuments": [f.stem for f in files], "missingDocuments": []},
            "policy": POLICY, "customer": CUSTOMER, "previousClaims": PREVIOUS, "documents": docs}
    req = urllib.request.Request(os.getenv("AI_SERVER", "http://localhost:8000") + "/api/claims/assess", json.dumps(body).encode(), {"Content-Type": "application/json"})
    try:
        r = json.load(urllib.request.urlopen(req, timeout=180))
    except urllib.error.HTTPError as e:
        sys.exit(f"AI server error: {e.read().decode()[:300]}")
    except OSError:
        sys.exit(r"Cannot reach the AI server. Start it first: .\.venv\Scripts\python -m uvicorn app.main:app --port 8000")
    weak = [c["area"] for c in r["checks"] if c["result"] in ("FAIL", "CONCERN")]
    blocked = any(i["level"] == "block" for i in (r.get("validation") or {}).get("issues", []))
    auto = (not blocked and r["recommendation"] == "APPROVE" and r["confidence"] >= 0.85 and not r["redFlags"] and not weak
            and r["recommendedAmount"] == amount and amount <= 100000 and all(d["read"] for d in r["documentsRead"]))
    print(f"\n=== {folder}: {r['recommendation']}  conf {r['confidence']}  payable {r['recommendedAmount']:,.0f} of {amount:,}  "
          f"-> {'AUTO-APPROVED' if auto else 'OFFICER DECIDES'}  ({r['ms']} ms)")
    for c in r["checks"]:
        print(f"   {c['area']:<16} {c['result']:<14} {c['finding'][:110]}")
    print("   read:", ", ".join(f"{d['fileName']}={'ok' if d['read'] else 'NO'}" for d in r["documentsRead"]))
    if r["redFlags"]:
        print("   red flags:", r["redFlags"])
    print("   customer reason:", r["customerReason"][:200])
    v = r.get("validation") or {}
    print(f"   response validation: {'passed' if v.get('passed') else 'ISSUES'}"
          + (f" (model confidence {r['modelConfidence']} -> {r['confidence']})" if "modelConfidence" in r else ""))
    for i in v.get("issues", []):
        print(f"      [{i['level']}] {i['message']}")
