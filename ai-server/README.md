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
