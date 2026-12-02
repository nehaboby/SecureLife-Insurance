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


def load_chunks() -> list[Chunk]:
    """Splits every Markdown file in knowledge/ at its '## ' headings, so each chunk is one whole section."""
    chunks: list[Chunk] = []
    for path in sorted(config.KNOWLEDGE_DIR.rglob("*.md")):
        meta, body = _frontmatter(path.read_text(encoding="utf-8"))
        title = meta.get("title", path.stem)
        source = path.relative_to(config.KNOWLEDGE_DIR).as_posix()
        sections = re.split(r"\n(?=## )", body)
        for n, section in enumerate(sections):
            lines = section.strip().splitlines()
            if not lines:
                continue
            heading = lines[0].lstrip("#").strip() if lines[0].startswith("#") else title
            content = "\n".join(lines[1:] if lines[0].startswith("#") else lines).strip()
            if not content:
                continue
            # Title and heading are repeated in the text so every chunk makes sense on its own.
            text = f"{title}\n{heading}\n{content}"
            chunks.append(Chunk(
                id=f"{source}#{n}",
                text=text,
                meta={
                    "source": source,
                    "title": title,
                    "section": heading,
                    "category": meta.get("category"),
                    "product": meta.get("product"),
                    "type": meta.get("type", "doc"),
                },
                hash=hashlib.sha256(text.encode("utf-8")).hexdigest()[:16],
            ))
    return chunks


# ----------------------------------------------------------------------------- Foundry clients

def sync_client() -> OpenAI:
    return OpenAI(base_url=config.FOUNDRY_ENDPOINT, api_key=config.FOUNDRY_API_KEY)


def async_client() -> AsyncOpenAI:
    return AsyncOpenAI(base_url=config.FOUNDRY_ENDPOINT, api_key=config.FOUNDRY_API_KEY)


# ----------------------------------------------------------------------------- indexing

def build_index(verbose: bool = True) -> dict:
    """Embeds new or changed chunks only; unchanged chunks keep their stored vectors."""
    chunks = load_chunks()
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
    return {"chunks": len(chunks), "embedded": len(todo), "reused": len(chunks) - len(todo)}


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

    def search(self, query: str, query_vector: list[float], k: int, category: str | None = None) -> list[dict]:
        if not self.ready:
            return []
        v = np.array(query_vector, dtype=np.float32)
        v = v / np.linalg.norm(v)
        vector_scores = self.matrix @ v
        scores = 0.75 * vector_scores + 0.25 * self._keyword_scores(query)
        if category:
            # Metadata filter: keep that category's products plus the general rules, claims guide and FAQ.
            mask = np.array([c["meta"].get("category") in (None, category) for c in self.chunks])
            scores = np.where(mask, scores, -1.0)
        order = np.argsort(-scores)[:k]
        return [
            {**self.chunks[i]["meta"], "text": self.chunks[i]["text"], "score": round(float(scores[i]), 3)}
            for i in order
            if scores[i] >= config.MIN_SCORE
        ]
