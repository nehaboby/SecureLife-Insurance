# SecureLife Insurance - React app (no backend)

Insurance management system built with **React 19 + Vite 7 + plain CSS**.
All data (users, policies, payments, claims, documents, notifications) is saved in the
browser's **localStorage**, so there is no Java, Python, database or Docker to install.

## Run it in VS Code (Windows)

You only need **Node.js 20.19 or newer** (22 LTS recommended).

1. Open the `securelife-insurance` folder in VS Code (File → Open Folder).
2. Open the terminal: **Terminal → New Terminal**.
3. Check Node:
   ```powershell
   node -v
   ```
   If it is missing or older than v20.19:
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
   Then close and reopen VS Code.
4. Install packages (first time only):
   ```powershell
   npm install
   ```
5. Start the app:
   ```powershell
   npm run dev
   ```
6. The browser opens **http://localhost:5173**. To stop, press `Ctrl + C` in the terminal.

## Demo accounts

| Role | Email | Password |
|------|-------|----------|
| Customer | customer@insurance.com | Customer@123 |
| Customer | priya.sharma@example.com | Customer@123 |
| Admin | admin@insurance.com | Admin@123 |
| Agent | agent@insurance.com | Agent@123 |

The login page has buttons that fill these in. Sample policies, payments and claims are created
on first start so the dashboards have data.

## Try the main workflows

**Buy a policy (customer)**
Buy Insurance → Health → *CareShield Individual* → Select plan → Calculate premium →
Submit application & pay → pay with card `4111 1111 1111 1111`, any name, expiry `12/30`, CVV `123`.
The policy becomes ACTIVE with a number like `HLT-2026-10000005`. Open *Policy Documents* to
print / save the policy schedule and certificate as PDF.

Test failures: card `4000 0000 0000 0002`, UPI `fail@upi`, bank "Test bank".

**Claim (customer → admin)**
Submit a Claim → choose the policy → *Daycare Treatment Claim* → upload *Hospital Bills* and
*Discharge Summary* (any small PDF/JPG/PNG) → log out → log in as admin → Claims → open it →
Start review → Verify claim → Approve → Settle. The customer sees each step in the claim
timeline and in Notifications.

**Underwriting (admin)**
Policies → filter *Under Review* → open the ₹3 crore term plan → Underwriting decision → Approve.

## Features

- Public site: Home, About, Insurance Products, Category Details, Policy Comparison, Contact, Login, Register
- Customer: Dashboard, Profile, My Policies, Policy Details, Buy Insurance, Premium Payments, Payment History,
  Renew Policy, Submit Claim, My Claims, Claim Tracking, Upload Documents, Policy Documents, Notifications
- Admin: Overview, Customers (KYC, activate, create agents), Products (create/edit, coverage, exclusions),
  Policies (underwriting, suspend, reinstate, cancel, expiry job), Claims review, Claim Settlement,
  Payments, Reports & Analytics, Contact Messages, Demo Data reset
- 5 categories, 34 plans, every claim type from the specification with required documents
- Premium engine (age, tobacco, term, riders, family size, vehicle age, trip length, GST, instalment loading)
- Policy statuses DRAFT → APPLICATION_SUBMITTED → UNDER_REVIEW → PAYMENT_PENDING → ACTIVE → RENEWAL_PENDING /
  EXPIRED / CANCELLED / SUSPENDED; claim statuses SUBMITTED → … → SETTLED → CLOSED, with full history
- Pro-rata refunds on cancellation (15-day free look), renewal window 60 days, 30-day grace period

## Project structure

```
src/
  data/            "backend" in the browser
    storage.js     localStorage helpers
    api.js         users, catalog, policies, payments, claims, documents, notifications, admin
    premium.js     premium calculation engine
    claimTypes.js  claim types, required documents, status rules
    catalogSeed.js 34 insurance plans
    dates.js       date helpers
  components/      layouts, shared UI, quote calculator, claim progress
  context/         login state
  pages/public | customer | admin
  styles.css       all styling (plain CSS)
```

## Good to know

- Data lives only in this browser. Another browser or an incognito window starts fresh.
- Browsers allow about 5 MB of localStorage, so uploads are limited to 1.5 MB each.
- Admin → *Demo Data* → Reset restores the original sample data.
- Passwords are stored as SHA-256 hashes, but localStorage is not secure storage. This is a demo / learning
  project, not something to put real customer data into.

## Other commands

```powershell
npm run build     # production build in dist\
npm run preview   # serve the production build at http://localhost:4173
```

## Run with Docker

Docker Compose builds and runs the web app and optional AI server as separate containers.
The web app is available at http://localhost:8080; it proxies `/api` requests to the AI server.
The AI server is only reachable inside the Compose network. To enable its Foundry-backed
features, copy `ai-server/.env.example` to `ai-server/.env` and set your Foundry endpoint/key.
The AI image does not include the locally generated, git-ignored RAG index. After configuring
Foundry, create it inside the running container with `docker compose exec ai-server python ingest.py --local-only`.

```powershell
docker login
docker compose build
docker compose push
docker compose up --build -d
docker compose ps
docker compose down
```

The Compose file tags the images as `nehaboby123/securelife-web:latest` and
`nehaboby123/securelife-ai-server:latest`. Run `docker login` with an account that can
publish to that Docker Hub namespace before pushing.

### Build and publish with GitHub Actions

The `.github/workflows/docker-publish.yml` workflow builds the web and AI server images
separately. It builds without publishing on pull requests to `main`, and publishes to Docker
Hub on pushes to `main`, `v*` tags, or a manual run. Add these repository secrets under
**Settings → Secrets and variables → Actions**:

- `DOCKERHUB_USERNAME`: Docker Hub username with permission to publish to the namespace
- `DOCKERHUB_TOKEN`: Docker Hub access token with read/write access

Push or merge to `main`, or push a version tag such as `v1.0.0`, to start the workflow.
The default-branch image is tagged `latest`; version tags and commit SHA tags are also
published. Pull requests only build the images, without Docker Hub login or publishing.

The app's other data/API modules run in the browser and are not separate services or containers.

## AI Policy Assistant (Microsoft Foundry + RAG)

The customer dashboard has an **AI Assistant** page. It needs the small Python server in `ai-server/`,
which holds your Foundry key and runs the RAG search. Full steps are in `ai-server/README.md`. In short:

```powershell
cd ai-server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env      # fill in endpoint, key and deployment names
python ingest.py
python -m uvicorn app.main:app --port 8000 --reload
```

Then run `npm run dev` in a second terminal. The rest of the app still works without the AI server.

## AI agents

Ten agents do multi-step work with the app's own tools. They prepare, check and recommend; people decide.

| Agent | Who | What it does |
|---|---|---|
| Claims intake & triage | Admin, Agent | Checks new claims, runs document checks, sets priority and queue, proposes document requests |
| Fraud investigation | Admin | Finds duplicate files, mismatches and patterns; proposes fraud referrals with evidence |
| Underwriting assistant | Admin | Prepares referred applications and saves a suggestion (accept, loading, exclusions) for the underwriter |
| Renewal & retention | Admin, Agent | Finds policies due for renewal or in grace and sends personal reminders |
| Document follow-up | Admin, Agent | Validates unchecked documents and reminds customers about missing documents and KYC |
| Settlement & reconciliation | Admin | Checks approved claims before payment and records OK or HOLD with reasons |
| Compliance & audit | Admin | Writes a report on staff access, security events, rejections, AI overrides and backlogs |
| Knowledge maintenance | Admin | Checks the RAG index is current, tests retrieval, proposes a rebuild |
| Customer service | Customer | Answers questions about the customer's own policies, claims and KYC; can start a renewal with their OK |
| Product advisor | Customer | Recommends cover, compares real prices and saves a quote |

Staff open them under **AI Agents** (`/admin/agents`), customers under **AI Help Agents** (`/dashboard/agents`).

How it works (LangGraph):

Each agent is a LangGraph `StateGraph` (`ai-server/app/agent_graph.py`); the instructions, tool lists and guardrails are in `ai-server/app/agents.py`. All 10 graphs have this shape:

```mermaid
graph TD
  START([start]) --> agent
  agent -- tool calls --> server_tools
  agent -- no tool calls --> finalize
  server_tools -- browser calls pending --> browser_tools
  server_tools -- all answered --> agent
  browser_tools --> agent
  finalize --> END([end])
```

- **agent** calls the model (LangChain `ChatOpenAI` on the Foundry endpoint) with only that agent's tools. Past its step limit or token budget, the model is called without tools and must write its report.
- **server_tools** answers knowledge search, index status and retrieval tests on the server, and refuses any tool the agent doesn't have.
- **browser_tools** pauses the graph with `interrupt()`. The browser (`src/data/agents.js`) runs those tools as the logged-in user, so the app's normal permission checks apply, and resumes the graph with `Command(resume=…)`. A customer agent cannot read another customer's records, and an Agent-role user cannot run admin-only actions.
- **finalize** runs the report guardrails.
- Run state is checkpointed in SQLite (`ai-server/state/agents.sqlite`, or `AGENT_STATE_DB`). The browser only sends a thread id and tool results, never the conversation, so it cannot change what the model saw. A paused run survives an AI server restart.
- **Reads** run straight away. **Low-risk actions** (reminders, triage notes, document checks, underwriting and settlement notes, saved quotes) run straight away and are written to the Access Log.
- **Proposals** (request documents, fraud referral, rebuild the index, start a renewal) never run on their own. They wait in the run's panel for a person to approve or dismiss.
- Agents never approve, reject or pay a claim, and never decide an application. A report that claims such a decision is flagged and corrected.
- Guardrails: step limit per agent, a token budget per run, rate limiting, prompt-injection scanning of the goal and of every tool result, PII redaction in reports, and only the agent's own tools are offered to the model.
- Every run (goal, steps, report, proposals and who decided them) is kept in the run history.

Endpoints: `GET /api/agents`, `GET /api/agents/graph` (Mermaid drawing of the graph), `POST /api/agents/step` (start with `{agent, role, goal}`, resume with `{agent, role, threadId, results}`), `POST /api/knowledge/reindex` (admin token when `ADMIN_TOKEN` is set).
