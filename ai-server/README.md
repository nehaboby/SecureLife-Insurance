# SecureLife AI server (Microsoft Foundry + RAG)

A small Python FastAPI server that powers the **AI Assistant** page in the React app.
It keeps your Foundry API key on the server (never in the browser), searches the policy
knowledge base, and streams answers from your Foundry chat model with citations.

```
React page  ->  Vite proxy /api  ->  this server (port 8000)  ->  Microsoft Foundry
                                       |  1. embed the question   (embedding model)
                                       |  2. hybrid search index/index.json  (top 5 sections)
                                       |  3. answer from those sections + the customer's policies/claims (chat model, streamed)
```

## 1. In the Foundry portal (ai.azure.com)

1. Open your Foundry resource / project.
2. Go to **Models + endpoints** (or **Model catalog**) and deploy two models:
   - a chat model, for example `gpt-4.1-mini` (or any GPT model available in your region)
   - an embedding model: `text-embedding-3-small`
3. Note the **deployment name** of each one (you choose it while deploying).
4. Copy the **endpoint** and **API key** (project Overview page, or the deployment's details page).

## 2. Set up and index (Windows, VS Code terminal, inside the project folder)

```powershell
cd ai-server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
notepad .env          # paste endpoint, key and the two deployment names, save
python ingest.py      # builds index/index.json from the knowledge/ folder
```

## 3. Run (two terminals)

Terminal 1 (AI server):
```powershell
cd ai-server
.venv\Scripts\activate
python -m uvicorn app.main:app --port 8000 --reload
```

Terminal 2 (React app, from the project root):
```powershell
npm run dev
```

Log in as `customer@insurance.com` / `Customer@123` and open **AI Assistant** in the sidebar.
Check the server alone at http://localhost:8000/api/health or http://localhost:8000/docs.

## Run with Docker Compose

From the project root, optionally copy `ai-server/.env.example` to `ai-server/.env` and add
your Foundry settings, then build and start both containers:

```powershell
docker login
docker compose build
docker compose push
docker compose up --build -d
```

Open http://localhost:8080. The web container proxies `/api` to the AI server, which is not
published directly to the host. Check status with `docker compose ps` and stop both services
with `docker compose down`. The AI endpoints also start without Foundry credentials, but
model-backed features require a valid `ai-server/.env`. The Compose images are published under
the `nehaboby123` Docker Hub namespace.

The generated RAG index is git-ignored and is not copied into the image. After setting Foundry
credentials, build it in the running container with
`docker compose exec ai-server python ingest.py --local-only`. This embeds the checked-in
`knowledge/` documents and saves the index in the container. Re-run the command when those
documents change; recreating the container requires rebuilding the index.

## Adding or changing documents

- Put Markdown files in `knowledge/` (sections start with `## `). Optional frontmatter: `title`, `category` (LIFE, HEALTH, VEHICLE, HOME, TRAVEL), `type`.
- If you change the plan catalog in the React app, regenerate the plan files from the project root: `node ai-server/scripts/export_knowledge.mjs`
- Then run `python ingest.py` again. Only changed sections are re-embedded. Restart the server (or POST /api/reload).

## AI claim assessment

On an admin claim page, **Run AI assessment** sends the claim to `POST /api/claims/assess` (code in `app/claims_ai.py`).
The model gets the customer profile (no email, phone or street address), the policy and its status history, the
customer's previous claims, the matching policy passages from the RAG index, and the uploaded documents: PDF text,
scanned PDF page images and photos. `CHAT_DEPLOYMENT` must be a vision-capable model such as gpt-4.1-mini.

It returns APPROVE, REJECT or NEEDS_MORE_INFO, with a confidence, a payable amount, a finding for each area
(customer, policy, medical, incident reports, claim history, amount), red flags and the documents it could not read.
The server only recommends. The app (`AI_AUTO_APPROVE` in `src/data/api.js`) applies an approval automatically
only when it is for the full claimed amount, at or below the limit (default Rs 1,00,000), with confidence of at least 85%,
every required document present and readable, and no concerns or red flags. **The AI never rejects a claim.**
Rejections, partial payments and anything uncertain wait for a Claims Officer, who must confirm they checked the
documents before rejecting a claim the AI recommended rejecting. Set `enabled: false` to make every result a recommendation only.

## Claim quotation, KYC, guardrails and record access

| Feature | Where | How it works |
|---|---|---|
| Claim quotation | Customer: **Claim Quotation**, Submit a Claim, claim page. Admin: **Claim Entitlements**, claim review | `src/data/claimQuote.js`: sum insured minus paid and open claims in the policy year = claimable. The estimate applies co-pay, sub-limits, deductibles, waiting period and restoration from the product wordings. Claims above the claimable balance are refused, and AI auto-approval is blocked above the quotation. |
| KYC | Customer: **KYC Verification**. Admin: Customers, then **KYC** | The number format is checked first (Aadhaar check digit, PAN, passport, DL, voter ID), and the same ID can't be used on two accounts. `app/kyc_ai.py`: the AI only extracts what is printed, and code compares name, DOB, number and expiry. Verified automatically only if every check passes; otherwise a KYC officer decides. Never rejected by AI. Only the last 4 characters are stored. |
| Prompt validation | `app/guardrails.py` (and a first check in the browser) | Refuses injection and jailbreak attempts, long or repeated text. Removes card, Aadhaar, PAN, OTP/password, email and phone before the model sees the question. Rate limits: chat 20/min, assessment 10/min, KYC 6/min per client. |
| LLM response validation | `guardrails.OutputFilter`, `validate_answer`, `claims_ai.validate_assessment` | Chat: PII, other customers' policy and claim numbers, and invalid citations are removed while streaming. A leaked system prompt is withheld; promises about claim decisions get a disclaimer. Claims: the decision must agree with the checks (APPROVE with a FAIL, or REJECT with no FAIL, is downgraded). Confidence is calibrated. Injection in documents becomes a red flag. The customer wording is cleaned. Any "block" issue stops auto-approval. |
| Record access | `src/data/api.js` (`requireOwnerOrStaff`, `audit`) | Customers only see their own records. Agents see masked email and phone and can't open ID documents. Every staff view and every refused attempt goes to **Access Log** (admin), and customers see "Who opened my records" in My Profile. |

Test: `$env:AI_SERVER="http://localhost:8000"; .\.venv\Scripts\python scripts\test_sample_claims.py` prints the response validation for each sample claim. Sample KYC cards are in `sample-kyc-docs/`.

## Policy quotes, policy validation, document validation and the KYC RAG pipeline

| Feature | Where | How it works |
|---|---|---|
| Policy quotes | Customer: **Get a Quote** | Prices every plan in a category for the same cover (cheapest first). A saved quote (`QTE-...`) holds its premium for 30 days; **Apply** opens the application with the quote, and the held price is used if the cover details and age are unchanged. `quotes` in `src/data/api.js`. |
| Policy validation (applications) | Apply page (live), policy page | `src/data/policyValidation.js` `validateApplication`: plan on sale, KYC (cover above Rs 10 lakh needs verified KYC; the underwriter cannot approve before it), insured person vs profile and relationship ages, duplicate policy, vehicle already insured, total cover per person, nominees, health declaration, trip dates, underwriting limits. FAIL refuses the application; WARN sends it to an underwriter. |
| Policy validation (claims) | Submit a Claim (live), claim page, officer review | `validateClaim`: claim type covered (riders, term plans), policy in force, incident in the cover period, premium paid on the incident date (grace period), reported on time, cover available, duplicate claim, KYC. FAIL refuses the claim; WARN blocks AI auto-approval. |
| Document validation | Runs after each claim upload; officer: **Check documents** | Browser: real file type, SHA-256 fingerprint; the same file twice on one claim is refused, a file already used on another claim is flagged. AI server `POST /api/documents/validate` (`app/document_ai.py`): the model reads type, name, date, issuer and total; code checks type match, name vs insured, date vs incident, bill total vs claimed, issuer vs hospital, specimen/editing/injection. Result VALID or REVIEW, never a refusal. Unchecked or REVIEW documents block AI auto-approval. |
| KYC RAG pipeline | KYC officer: Customers → KYC; customer: KYC page | `knowledge/kyc/kyc-policy.md` is indexed with `category: KYC`. After the document checks, `kyc_ai.policy_guidance` turns the checks that need attention into a query, retrieves only KYC policy passages (`strict` category filter), and the model writes cited guidance for the officer, a suggested next step and a message for the customer. `validate_guidance` keeps only real checks and real citations, removes PII, and replaces customer wording that mentions rejection, fraud or the AI. The guidance never changes the VERIFY/REVIEW result. |

After changing `knowledge/kyc/`, run `python ingest.py` again.

## Security guardrails (app-wide)

| Area | Rule | Code |
|---|---|---|
| Passwords | Stored as PBKDF2-SHA256 (210,000 iterations, random salt per user). Old SHA-256 hashes are upgraded at the next login. 8+ characters with upper, lower, digit and symbol; common passwords, the user's name or email, and the last 3 passwords are refused. | `src/data/security.js`, `auth` in `src/data/api.js` |
| Login lockout | 5 wrong passwords in a row lock the account for 15 minutes and notify the customer. An admin can unlock it under **Customers**. Unknown emails get the same message, so the form does not reveal who has an account. | `auth.login`, `users.unlock` |
| Sessions | Signed out after 15 minutes without activity (warning 60 s before) or 8 hours in total. Changing the password or deactivating the account signs out every other session. The login page says why you were signed out. | `sessionState`, `session`, `useSessionGuard` in `Layouts.jsx` |
| Security log | Logins, failed attempts, lockouts, unlocks, logouts, password changes, session ends and refused uploads go to **Access Log**. Customers see their own under **My Profile → Sign-in & security activity**. | `logAccess`, `audit.mySecurityActivity` |
| Uploads | The first bytes must really be PDF, PNG or JPEG (a renamed .exe or .html is refused), file names are cleaned, empty files are refused. Checked in the browser and again on the server. | `sniffFileType`, `POST /api/files` |
| AI server | CORS limited to the app's origin and its methods/headers; security headers on every response (nosniff, DENY framing, no-referrer, CSP, no-store); requests above `MAX_REQUEST_MB` (40) refused; rate limits on uploads, file links and checks; `/api/reload` only from this machine or with `X-Admin-Token` = `ADMIN_TOKEN`. | `security_guard` in `app/main.py` |
| Web app | Security headers in dev; a strict Content-Security-Policy for the built app (`npm run build`, `npm run preview`). No source maps in the build. | `vite.config.js` |

## Troubleshooting

| Message | Fix |
|---|---|
| Model deployment not found | `CHAT_DEPLOYMENT` / `EMBEDDING_DEPLOYMENT` must equal the deployment names in Foundry exactly |
| Foundry rejected the API key | Re-copy `FOUNDRY_API_KEY`; make sure the endpoint belongs to the same resource |
| Cannot reach the AI server | Terminal 1 is not running, or not on port 8000 |
| Knowledge index is empty | Run `python ingest.py` |
| 429 Too Many Requests | Raise the deployment's tokens-per-minute quota in Foundry |

## Moving to production later

- Replace `index/index.json` with **Azure AI Search** (same chunks, same metadata) when documents grow into the thousands.
- Use **Microsoft Entra ID** (managed identity) instead of an API key, and keep secrets in **Key Vault**.
- Host this server on Azure Container Apps or AKS and the React build on Static Web Apps.
