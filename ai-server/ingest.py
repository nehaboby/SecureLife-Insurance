"""Builds the RAG index and saves index/index.json.

Reads knowledge/*.md and, if Blob Storage is configured, every PDF/Markdown/TXT file in the
policy-knowledge container. Run it after setup and whenever documents change:
    python ingest.py               # local files + Blob Storage
    python ingest.py --local-only  # skip Blob Storage
Only new or changed sections are sent to the embedding model.
"""
import sys

from app import config, storage
from app.rag import build_index

if not config.is_configured():
    sys.exit("FOUNDRY_ENDPOINT and FOUNDRY_API_KEY are missing. Copy .env.example to .env and fill them in.")

print(f"Endpoint:        {config.FOUNDRY_ENDPOINT}")
print(f"Embedding model: {config.EMBEDDING_DEPLOYMENT}")
print(f"Reading:         {config.KNOWLEDGE_DIR}")
local_only = "--local-only" in sys.argv
if storage.is_configured() and not local_only:
    print(f"Blob container:  {config.BLOB_KNOWLEDGE_CONTAINER} (account {storage.service().account_name})")
try:
    stats = build_index(include_blob=not local_only)
except Exception as e:  # noqa: BLE001 - show a friendly message for the common setup mistakes
    msg = str(e)
    if "DeploymentNotFound" in msg or "404" in msg:
        msg += f"\n\nCheck that EMBEDDING_DEPLOYMENT in .env matches your deployment name in Foundry exactly."
    elif "blob.core.windows.net" in msg or "AuthenticationFailed" in msg or "ContainerNotFound" in msg:
        msg += "\n\nCheck AZURE_STORAGE_CONNECTION_STRING in .env (Storage account > Access keys), or run: python ingest.py --local-only"
    elif "401" in msg or "Unauthorized" in msg or "Access denied" in msg:
        msg += "\n\nCheck FOUNDRY_API_KEY (Foundry portal > your project > Overview or Models + endpoints)."
    sys.exit(f"Indexing failed: {msg}")
print(f"Done: {stats['chunks']} chunks in the index ({stats['embedded']} embedded now, {stats['reused']} unchanged, "
      f"{stats['from_blob']} from Blob Storage).")
print(f"Saved to {config.INDEX_FILE}")