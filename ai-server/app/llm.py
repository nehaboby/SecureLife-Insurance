"""Shared helpers for model calls that must return JSON, and for reading an uploaded document for the model."""
from __future__ import annotations

import asyncio
import json

from . import config, guardrails
from .claims_ai import ClaimDocument, MAX_IMAGE_BYTES, _document_bytes, _image_part, _pdf_content


async def structured_call(client, messages: list[dict], schema: dict, name: str, max_tokens: int = 800) -> dict:
    """Asks for JSON matching `schema` (strict structured outputs), falling back to JSON mode on deployments
    that do not support it. Returns {} when the reply is not valid JSON; callers validate every field anyway."""
    try:
        response = await client.chat.completions.create(
            model=config.CHAT_DEPLOYMENT, messages=messages, temperature=0, max_tokens=max_tokens,
            response_format={"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": schema}},
        )
    except Exception as e:  # noqa: BLE001
        if "response_format" not in str(e) and "json_schema" not in str(e):
            raise
        response = await client.chat.completions.create(
            model=config.CHAT_DEPLOYMENT, messages=messages, temperature=0, max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
    try:
        data = json.loads(response.choices[0].message.content or "{}")
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


async def read_document(doc: ClaimDocument, max_images: int = 3) -> tuple[list[dict], bool, str, list[str]]:
    """Returns (content parts for the model, readable, note, injection phrases found in the text)."""
    content: list[dict] = []
    try:
        data = await _document_bytes(doc)
        kind = (doc.contentType or "").lower()
        if kind == "application/pdf" or data[:5] == b"%PDF-":
            text, images, _ = await asyncio.to_thread(_pdf_content, data)
            injection = guardrails.scan_injection(text)
            if text:
                content.append({"type": "text", "text": "Document text:\n" + text})
            content += [_image_part(m, b) for m, b in images[:max_images]]
            if not text and not images:
                raise ValueError("no readable text or images in the PDF")
            return content, True, "", injection
        if kind in ("image/jpeg", "image/png"):
            if len(data) > MAX_IMAGE_BYTES:
                raise ValueError("image is larger than 5 MB")
            return [_image_part(kind, data)], True, "", []
        raise ValueError(f"unsupported file type {kind or 'unknown'}")
    except Exception as e:  # noqa: BLE001
        return [], False, f"Could not read the file: {str(e).splitlines()[0][:160]}", []
