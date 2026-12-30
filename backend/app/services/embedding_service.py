from __future__ import annotations

import hashlib
import math
import re
from typing import List, Sequence, Tuple

from app.core.config import get_settings

DEFAULT_CLICHES = [
    "delighted to announce",
    "thrilled to share",
    "humbled and honored",
    "game-changer",
    "in today's fast-paced world",
    "testament to",
    "synergy",
    "tapestry",
    "delve into",
    "unlock the power",
]


def _local_hash_embedding(text: str, dims: int = 128) -> List[float]:
    """Deterministic normalized bag-of-ngrams embedding for offline semantic retrieval."""
    vec = [0.0] * dims
    tokens = re.findall(r"[a-z0-9_+#.-]{2,}", text.lower())
    if not tokens:
        return vec
    ngrams = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for gram in ngrams:
        digest = hashlib.blake2b(gram.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % dims
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def embed_text(text: str) -> List[float]:
    settings = get_settings()
    cleaned = (text or "").strip()
    if not cleaned:
        return [0.0] * 128

    if settings.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            result = client.models.embed_content(
                model=settings.gemini_embedding_model,
                contents=cleaned,
            )
            if result and getattr(result, "embeddings", None):
                values = list(result.embeddings[0].values)
                if values:
                    return values
        except Exception:
            pass

    return _local_hash_embedding(cleaned)


def cosine_similarity(a: OptionalList, b: OptionalList) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


OptionalList = Sequence[float] | None


def top_k_similar(
    query: str,
    candidates: Sequence[Tuple[object, OptionalList, str]],
    k: int = 3,
) -> List[object]:
    """Rank candidate objects by embedding cosine similarity with lexical fallback."""
    q_vec = embed_text(query)
    scored = []
    q_words = set(re.findall(r"[a-z0-9]+", query.lower()))
    for item, emb, fallback_text in candidates:
        sim = cosine_similarity(q_vec, emb)
        if sim == 0.0 and fallback_text:
            c_words = set(re.findall(r"[a-z0-9]+", fallback_text.lower()))
            overlap = len(q_words & c_words)
            sim = overlap / max(len(q_words), 1)
        scored.append((sim, item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:k]]
