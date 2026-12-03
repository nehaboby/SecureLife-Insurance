"""RAG building blocks: load documents, chunk them, embed them, store the index and search it.

The index is a JSON file of chunks and their embedding vectors. Search is hybrid:
vector similarity (meaning) plus keyword overlap (exact words), with a category filter.
For a few hundred chunks this runs in milliseconds; for thousands of documents move the
same chunks into Azure AI Search (see README).
"""
from __future__ import annotations

import hashlib
import json
import math
import re
from collections import Counter
from dataclasses import dataclass, field

import numpy as np
from openai import AsyncOpenAI, OpenAI

from . import config

EMBED_BATCH = 64
STOPWORDS = set(
    "a an and are as at be by can do does for from has have how i if in is it its my of on or our "
    "the this to was what when where which who why will with you your me we they them there".split()
)


# ----------------------------------------------------------------------------- documents and chunks

@dataclass
class Chunk:
    id: str
    text: str
    meta: dict
    hash: str = ""
    vector: list[float] = field(default_factory=list)


def _frontmatter(raw: str) -> tuple[dict, str]:
    meta: dict = {}
    if raw.startswith("---"):
        _, head, body = raw.split("---", 2)
        for line in head.strip().splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        return meta, body.strip()
    return meta, raw.strip()


def _make_chunk(chunk_id: str, title: str, heading: str, content: str, meta: dict) -> Chunk:
    # Title and heading are repeated in the text so every chunk makes sense on its own.
    text = f"{title}\n{heading}\n{content}"
    return Chunk(
        id=chunk_id,
        text=text,
        meta={**meta, "title": title, "section": heading},
        hash=hashlib.sha256(text.encode("utf-8")).hexdigest()[:16],
    )


def _chunk_markdown(raw: str, source: str, default_title: str, extra: dict | None = None) -> list[Chunk]:
    """Splits Markdown at its '## ' headings, so each chunk is one whole section."""
    meta, body = _frontmatter(raw)
    meta = {**(extra or {}), **{k: v for k, v in meta.items() if v}}
    title = meta.get("title", default_title)
    base = {"source": source, "category": meta.get("category"), "product": meta.get("product"), "type": meta.get("type", "doc")}
    out = []
    for n, section in enumerate(re.split(r"\n(?=## )", body)):
        lines = section.strip().splitlines()
        if not lines:
            continue
        has_heading = lines[0].startswith("#")
        heading = lines[0].lstrip("#").strip() if has_heading else title
        content = "\n".join(lines[1:] if has_heading else lines).strip()
        if content:
            out.append(_make_chunk(f"{source}#{n}", title, heading, content, base))
    return out


def _windows(text: str, size: int = 1200, overlap: int = 150) -> list[str]:
    """Splits long plain text into overlapping pieces, breaking at paragraph or sentence ends where possible."""
    text = re.sub(r"[ \t]+", " ", text).strip()
    pieces, start = [], 0
    while start < len(text):
        end = min(len(text), start + size)
        if end < len(text):
            cut = max(text.rfind("\n\n", start, end), text.rfind(". ", start, end))
            if cut > start + size // 2:
                end = cut + 1
        pieces.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return [p for p in pieces if p]


def _chunk_pdf(data: bytes, source: str, title: str, base: dict) -> list[Chunk]:
    """Extracts text page by page, so every chunk can be cited with its page number."""
    from io import BytesIO

    from pypdf import PdfReader

    out = []
    for page_no, page in enumerate(PdfReader(BytesIO(data)).pages, 1):
        text = (page.extract_text() or "").strip()
        for i, piece in enumerate(_windows(text)):
            out.append(_make_chunk(f"{source}#p{page_no}-{i}", title, f"Page {page_no}", piece, {**base, "page": page_no}))
    return out


def load_local_chunks() -> list[Chunk]:
    chunks: list[Chunk] = []
    for path in sorted(config.KNOWLEDGE_DIR.rglob("*.md")):
        source = path.relative_to(config.KNOWLEDGE_DIR).as_posix()
        chunks += _chunk_markdown(path.read_text(encoding="utf-8"), source, path.stem)
    return chunks


def load_blob_chunks(verbose: bool = True) -> list[Chunk]:
    """Reads every PDF, Markdown and text file in the policy-knowledge container.
    A folder prefix sets the category (HEALTH/careshield-wording.pdf); blob metadata 'title' sets the title."""
    from . import storage

    chunks: list[Chunk] = []
    for item in storage.list_knowledge():
        name = item["name"]
        parts = name.split("/")
        category = parts[0].upper() if len(parts) > 1 and parts[0].upper() in {"LIFE", "HEALTH", "VEHICLE", "HOME", "TRAVEL"} else None
        title = item["metadata"].get("title") or re.sub(r"[-_]+", " ", parts[-1].rsplit(".", 1)[0]).strip().title()
        source = f"blob:{config.BLOB_KNOWLEDGE_CONTAINER}/{name}"
        base = {"source": source, "category": category, "product": None, "type": "blob"}
        data = storage.download_knowledge(name)
        try:
            if name.lower().endswith(".pdf"):
                found = _chunk_pdf(data, source, title, base)
            elif name.lower().endswith(".md"):
                found = _chunk_markdown(data.decode("utf-8", "replace"), source, title, {"category": category, "title": title})
            else:
                found = [_make_chunk(f"{source}#{i}", title, title, piece, base)
                         for i, piece in enumerate(_windows(data.decode("utf-8", "replace")))]
        except Exception as e:  # noqa: BLE001 - one broken file should not stop the whole ingest
            print(f"  skipped {name}: {e}")
            continue
        if verbose:
            note = "" if found else "  (no text found - scanned PDF? see README)"
            print(f"  blob {name}: {len(found)} chunks{note}")
        chunks += found
    return chunks


# ----------------------------------------------------------------------------- Foundry clients

def sync_client() -> OpenAI:
    return OpenAI(base_url=config.FOUNDRY_ENDPOINT, api_key=config.FOUNDRY_API_KEY)


def async_client() -> AsyncOpenAI:
    return AsyncOpenAI(base_url=config.FOUNDRY_ENDPOINT, api_key=config.FOUNDRY_API_KEY)


# ----------------------------------------------------------------------------- indexing

def build_index(verbose: bool = True, include_blob: bool = True) -> dict:
    """Embeds new or changed chunks only; unchanged chunks keep their stored vectors."""
    from . import storage

    chunks = load_local_chunks()
    blob_count = 0
    if include_blob and storage.is_configured():
        blob_chunks = load_blob_chunks(verbose)
        blob_count = len(blob_chunks)
        chunks += blob_chunks
    old: dict[str, list[float]] = {}
    if config.INDEX_FILE.exists():
        stored = json.loads(config.INDEX_FILE.read_text(encoding="utf-8"))
        if stored.get("embedding_model") == config.EMBEDDING_DEPLOYMENT:
            old = {c["hash"]: c["vector"] for c in stored["chunks"]}

    todo = [c for c in chunks if c.hash not in old]
    for c in chunks:
        if c.hash in old:
            c.vector = old[c.hash]

    if todo:
        client = sync_client()
        for i in range(0, len(todo), EMBED_BATCH):
            batch = todo[i : i + EMBED_BATCH]
            res = client.embeddings.create(model=config.EMBEDDING_DEPLOYMENT, input=[c.text for c in batch])
            for c, item in zip(batch, res.data):
                c.vector = item.embedding
            if verbose:
                print(f"  embedded {min(i + EMBED_BATCH, len(todo))}/{len(todo)} chunks")

    config.INDEX_FILE.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "embedding_model": config.EMBEDDING_DEPLOYMENT,
        "chunks": [{"id": c.id, "hash": c.hash, "text": c.text, "meta": c.meta, "vector": c.vector} for c in chunks],
    }
    config.INDEX_FILE.write_text(json.dumps(data), encoding="utf-8")
    return {"chunks": len(chunks), "embedded": len(todo), "reused": len(chunks) - len(todo), "from_blob": blob_count}


# ----------------------------------------------------------------------------- retrieval

def _tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS and len(t) > 1]


class Retriever:
    def __init__(self) -> None:
        self.chunks: list[dict] = []
        self.matrix = np.zeros((0, 1), dtype=np.float32)
        self.df: Counter = Counter()
        self.token_sets: list[Counter] = []
        self.load()

    @property
    def ready(self) -> bool:
        return len(self.chunks) > 0

    def load(self) -> None:
        if not config.INDEX_FILE.exists():
            return
        data = json.loads(config.INDEX_FILE.read_text(encoding="utf-8"))
        self.chunks = data["chunks"]
        m = np.array([c["vector"] for c in self.chunks], dtype=np.float32)
        self.matrix = m / np.linalg.norm(m, axis=1, keepdims=True)
        self.token_sets = [Counter(_tokens(c["text"])) for c in self.chunks]
        self.df = Counter(t for ts in self.token_sets for t in ts)

    def _keyword_scores(self, query: str) -> np.ndarray:
        q = set(_tokens(query))
        n = len(self.chunks)
        scores = np.zeros(n, dtype=np.float32)
        for i, ts in enumerate(self.token_sets):
            scores[i] = sum(math.log(1 + n / self.df[t]) for t in q if t in ts)
        top = scores.max()
        return scores / top if top > 0 else scores

    def search(self, query: str, query_vector: list[float], k: int, category: str | None = None,
               strict: bool = False) -> list[dict]:
        """strict=True keeps only chunks of that category (e.g. only the KYC policy for the KYC pipeline)."""
        if not self.ready:
            return []
        v = np.array(query_vector, dtype=np.float32)
        v = v / np.linalg.norm(v)
        vector_scores = self.matrix @ v
        scores = 0.75 * vector_scores + 0.25 * self._keyword_scores(query)
        if category:
            # Metadata filter: keep that category's products plus (unless strict) the general rules, claims guide and FAQ.
            allowed = (category,) if strict else (None, category)
            mask = np.array([c["meta"].get("category") in allowed for c in self.chunks])
            scores = np.where(mask, scores, -1.0)
        order = np.argsort(-scores)[:k]
        return [
            {**self.chunks[i]["meta"], "text": self.chunks[i]["text"], "score": round(float(scores[i]), 3)}
            for i in order
            if scores[i] >= config.MIN_SCORE
        ]