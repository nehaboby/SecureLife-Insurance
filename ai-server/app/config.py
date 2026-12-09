"""Settings for the AI server, read from the .env file next to this folder."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _endpoint(raw: str) -> str:
    """Accepts the endpoint in any of the forms the Foundry portal shows and returns the /openai/v1/ URL."""
    url = raw.strip().rstrip("/")
    if not url:
        return ""
    for suffix in ("/openai/v1", "/openai", "/models"):
        if url.endswith(suffix):
            url = url[: -len(suffix)]
    # A project endpoint looks like https://<resource>.services.ai.azure.com/api/projects/<name>
    if "/api/projects/" in url:
        url = url.split("/api/projects/")[0]
    return url + "/openai/v1/"


FOUNDRY_ENDPOINT = _endpoint(os.getenv("FOUNDRY_ENDPOINT", ""))
FOUNDRY_API_KEY = os.getenv("FOUNDRY_API_KEY", "").strip()
CHAT_DEPLOYMENT = os.getenv("CHAT_DEPLOYMENT", "gpt-4.1-mini").strip()
EMBEDDING_DEPLOYMENT = os.getenv("EMBEDDING_DEPLOYMENT", "text-embedding-3-small").strip()

TOP_K = int(os.getenv("TOP_K", "5"))
MIN_SCORE = float(os.getenv("MIN_SCORE", "0.25"))
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
# Azure Blob Storage (optional). Without it uploads stay in the browser and only knowledge/ is indexed.
AZURE_STORAGE_CONNECTION_STRING = os.getenv("AZURE_STORAGE_CONNECTION_STRING", "").strip()
BLOB_UPLOADS_CONTAINER = os.getenv("BLOB_UPLOADS_CONTAINER", "claim-documents").strip()
BLOB_KNOWLEDGE_CONTAINER = os.getenv("BLOB_KNOWLEDGE_CONTAINER", "policy-knowledge").strip()
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
# Largest request body accepted (claim assessments carry their documents, so this is above MAX_UPLOAD_MB).
MAX_REQUEST_MB = int(os.getenv("MAX_REQUEST_MB", "40"))
# Optional: required in the X-Admin-Token header for /api/reload. Without it, /api/reload works only from this machine.
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "").strip()
KNOWLEDGE_DIR = BASE_DIR / "knowledge"
INDEX_FILE = BASE_DIR / "index" / "index.json"
# LangGraph checkpoints of agent runs that are waiting for the browser
AGENT_STATE_DB = Path(os.getenv("AGENT_STATE_DB", str(BASE_DIR / "state" / "agents.sqlite")))


def is_configured() -> bool:
    return bool(FOUNDRY_ENDPOINT and FOUNDRY_API_KEY)
