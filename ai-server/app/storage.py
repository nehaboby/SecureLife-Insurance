"""Azure Blob Storage: customer/claim uploads and the AI knowledge documents.

Two private containers (created automatically if missing):
  claim-documents   files customers upload (KYC, claim evidence). Opened through short-lived SAS links.
  policy-knowledge  policy wordings, T&Cs, guidelines (PDF, Markdown, TXT) that ingest.py adds to the RAG index.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone

from azure.storage.blob import BlobSasPermissions, BlobServiceClient, ContentSettings, generate_blob_sas

from . import config

ALLOWED_TYPES = {"application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png"}
BLOB_NAME = re.compile(r"^[A-Za-z0-9_\-]+/[0-9a-f]{32}-[\w.\- ]{1,120}$")

_service: BlobServiceClient | None = None
_ready: set[str] = set()


def is_configured() -> bool:
    return bool(config.AZURE_STORAGE_CONNECTION_STRING)


def service() -> BlobServiceClient:
    global _service
    if _service is None:
        _service = BlobServiceClient.from_connection_string(config.AZURE_STORAGE_CONNECTION_STRING)
    return _service


def container(name: str):
    client = service().get_container_client(name)
    if name not in _ready:
        if not client.exists():
            client.create_container()  # private by default: no anonymous access
        _ready.add(name)
    return client


def check() -> dict:
    """Used by /api/health: can we reach the account and both containers?"""
    if not is_configured():
        return {"configured": False}
    try:
        container(config.BLOB_UPLOADS_CONTAINER)
        container(config.BLOB_KNOWLEDGE_CONTAINER)
        return {"configured": True, "ok": True, "account": service().account_name, "max_upload_mb": config.MAX_UPLOAD_MB}
    except Exception as e:  # noqa: BLE001
        return {"configured": True, "ok": False, "error": str(e).splitlines()[0][:200]}


# ----------------------------------------------------------------------------- customer uploads

def safe_file_name(name: str) -> str:
    cleaned = re.sub(r"[^\w.\- ]", "_", name or "file").strip() or "file"
    return cleaned[-120:]


def upload_customer_file(data: bytes, file_name: str, content_type: str, owner_id: str, metadata: dict) -> dict:
    owner = re.sub(r"[^A-Za-z0-9_\-]", "_", owner_id or "anonymous")[:64]
    name = f"{owner}/{uuid.uuid4().hex}-{safe_file_name(file_name)}"
    container(config.BLOB_UPLOADS_CONTAINER).upload_blob(
        name,
        data,
        content_settings=ContentSettings(content_type=content_type),
        metadata={k: re.sub(r"[^\x20-\x7e]", "_", str(v))[:200] for k, v in metadata.items() if v is not None},
    )
    return {"blobName": name, "container": config.BLOB_UPLOADS_CONTAINER, "size": len(data)}


def valid_blob_name(name: str) -> bool:
    return bool(BLOB_NAME.match(name or "")) and ".." not in name


def link(blob_name: str, file_name: str, download: bool, minutes: int = 10) -> str:
    """Short-lived read-only SAS link to one file. The container itself stays private."""
    svc = service()
    disposition = f'{"attachment" if download else "inline"}; filename="{safe_file_name(file_name)}"'
    sas = generate_blob_sas(
        account_name=svc.account_name,
        container_name=config.BLOB_UPLOADS_CONTAINER,
        blob_name=blob_name,
        account_key=svc.credential.account_key,
        permission=BlobSasPermissions(read=True),
        expiry=datetime.now(timezone.utc) + timedelta(minutes=minutes),
        start=datetime.now(timezone.utc) - timedelta(minutes=2),
        content_disposition=disposition,
    )
    return f"{container(config.BLOB_UPLOADS_CONTAINER).get_blob_client(blob_name).url}?{sas}"


def download_customer_file(blob_name: str) -> bytes:
    """Used by the AI claim assessment to read an uploaded claim document."""
    return container(config.BLOB_UPLOADS_CONTAINER).download_blob(blob_name).readall()


def delete_customer_file(blob_name: str) -> None:
    container(config.BLOB_UPLOADS_CONTAINER).delete_blob(blob_name, delete_snapshots="include")


# ----------------------------------------------------------------------------- knowledge documents

def list_knowledge() -> list[dict]:
    c = container(config.BLOB_KNOWLEDGE_CONTAINER)
    out = []
    for b in c.list_blobs(include=["metadata"]):
        if b.name.lower().endswith((".pdf", ".md", ".txt")):
            out.append({"name": b.name, "etag": b.etag, "size": b.size, "metadata": b.metadata or {}})
    return out


def download_knowledge(name: str) -> bytes:
    return container(config.BLOB_KNOWLEDGE_CONTAINER).download_blob(name).readall()


def upload_knowledge(path, category: str | None = None, title: str | None = None) -> str:
    """Uploads one local file to the knowledge container. Folder prefix = category (e.g. HEALTH/plan.pdf)."""
    name = f"{category.upper()}/{path.name}" if category else path.name
    types = {".pdf": "application/pdf", ".md": "text/markdown", ".txt": "text/plain"}
    meta = {"title": title} if title else {}
    container(config.BLOB_KNOWLEDGE_CONTAINER).upload_blob(
        name, path.read_bytes(), overwrite=True,
        content_settings=ContentSettings(content_type=types.get(path.suffix.lower(), "application/octet-stream")),
        metadata=meta,
    )
    return name