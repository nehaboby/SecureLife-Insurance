"""Builds the RAG index: reads knowledge/*.md, embeds each section with Azure OpenAI, saves index/index.json.

Run it once after setup, and again whenever you add or change a document:
    python ingest.py
Only new or changed sections are sent to the embedding model.
"""
import sys

from app import config
from app.rag import build_index

if not config.is_configured():
    sys.exit("FOUNDRY_ENDPOINT and FOUNDRY_API_KEY are missing. Copy .env.example to .env and fill them in.")

print(f"Endpoint:        {config.FOUNDRY_ENDPOINT}")
print(f"Embedding model: {config.EMBEDDING_DEPLOYMENT}")
print(f"Reading:         {config.KNOWLEDGE_DIR}")
try:
    stats = build_index()
except Exception as e:  # noqa: BLE001 - show a friendly message for the common setup mistakes
    msg = str(e)
    if "DeploymentNotFound" in msg or "404" in msg:
        msg += f"\n\nCheck that EMBEDDING_DEPLOYMENT in .env matches your deployment name in Foundry exactly."
    elif "401" in msg or "Unauthorized" in msg or "Access denied" in msg:
        msg += "\n\nCheck FOUNDRY_API_KEY (Foundry portal > your project > Overview or Models + endpoints)."
    sys.exit(f"Indexing failed: {msg}")
print(f"Done: {stats['chunks']} chunks in the index ({stats['embedded']} embedded now, {stats['reused']} unchanged).")
print(f"Saved to {config.INDEX_FILE}")
