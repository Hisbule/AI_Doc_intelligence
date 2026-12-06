import hashlib
import math
import re
from typing import List, Optional
from sqlalchemy.orm import Session
from app.config import settings
from app.database import is_sqlite
from app.models import Document, ExtractionResult
from app.schemas import SearchRequest, SearchResultItem

TOKEN_RE = re.compile(r"[a-z0-9]+")

# Domain synonym clusters so offline semantic search maps related financial terms
CONCEPT_CLUSTERS = {
    "invoice": "doc_invoice",
    "bill": "doc_invoice",
    "receipt": "doc_invoice",
    "statement": "doc_invoice",
    "supplier": "party_vendor",
    "vendor": "party_vendor",
    "seller": "party_vendor",
    "provider": "party_vendor",
    "customer": "party_client",
    "client": "party_client",
    "buyer": "party_client",
    "tax": "money_tax",
    "vat": "money_tax",
    "gst": "money_tax",
    "total": "money_total",
    "amount": "money_total",
    "subtotal": "money_subtotal",
    "cloud": "tech_hosting",
    "hosting": "tech_hosting",
    "server": "tech_hosting",
    "software": "tech_software",
    "license": "tech_software",
    "freight": "logistics",
    "shipping": "logistics",
    "logistics": "logistics",
}


def compute_embedding(text: str, dim: int = settings.EMBEDDING_DIM) -> List[float]:
    """Deterministic lightweight semantic embedding combining tokens, domain concept
    clusters, and character 3-grams. Compatible with pgvector Vector(256) in PostgreSQL."""
    vec = [0.0] * dim
    if not text:
        return vec
    tokens = TOKEN_RE.findall(text.lower())
    features = list(tokens)
    for tok in tokens:
        if tok in CONCEPT_CLUSTERS:
            features.append(CONCEPT_CLUSTERS[tok])
            features.append(CONCEPT_CLUSTERS[tok])  # weight concept match slightly higher
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                features.append(tok[i : i + 3])
    for feat in features:
        h = int(hashlib.md5(feat.encode("utf-8")).hexdigest(), 16)
        idx = h % dim
        sign = 1.0 if (h >> 8) & 1 else -1.0
        vec[idx] += sign

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


def cosine_similarity(a: Optional[List[float]], b: Optional[List[float]]) -> float:
    if a is None or b is None or len(a) != len(b):
        return 0.0
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    return max(0.0, min(1.0, dot))


def search_documents(db: Session, req: SearchRequest) -> List[SearchResultItem]:
    query_str = (req.query or "").strip()
    q_lower = query_str.lower()
    q_vec = compute_embedding(query_str) if query_str else None

    q = db.query(Document)
    if req.status:
        q = q.filter(Document.status == req.status)

    if req.supplier or req.min_total is not None or req.max_total is not None:
        q = q.join(Document.extractions)
        if req.supplier:
            q = q.filter(ExtractionResult.supplier_name.ilike(f"%{req.supplier}%"))
        if req.min_total is not None:
            q = q.filter(ExtractionResult.total >= req.min_total)
        if req.max_total is not None:
            q = q.filter(ExtractionResult.total <= req.max_total)
        q = q.distinct()

    # Use pgvector SQL-side cosine distance ordering on PostgreSQL when semantic vector applies
    if not is_sqlite and q_vec is not None and req.mode in ("semantic", "hybrid"):
        q = q.filter(Document.embedding.isnot(None)).order_by(Document.embedding.cosine_distance(q_vec))
        docs = q.limit(max(req.limit * 3, 50)).all()
    else:
        docs = q.order_by(Document.created_at.desc()).limit(500).all()

    results: List[SearchResultItem] = []

    for doc in docs:
        primary_ext: Optional[ExtractionResult] = doc.extractions[0] if doc.extractions else None

        haystack = " ".join(
            filter(
                None,
                [
                    doc.filename,
                    doc.extracted_text or "",
                    " ".join(
                        f"{e.invoice_number or ''} {e.supplier_name or ''} {e.customer_name or ''}"
                        for e in doc.extractions
                    ),
                ],
            )
        )

        kw_score = 0.0
        if q_lower:
            tokens = TOKEN_RE.findall(q_lower)
            if tokens:
                hits = sum(1 for t in tokens if t in haystack.lower())
                kw_score = hits / len(tokens)
        else:
            kw_score = 1.0

        emb_list = list(doc.embedding) if doc.embedding is not None else None
        sem_score = cosine_similarity(q_vec, emb_list) if q_vec else 0.0

        if req.mode == "keyword":
            final_score = kw_score
        elif req.mode == "semantic":
            final_score = sem_score
        else:
            final_score = round(0.6 * kw_score + 0.4 * sem_score, 4) if q_lower else 1.0

        if q_lower and final_score <= 0.05:
            continue

        snippet = (doc.extracted_text or "")[:200].replace("\n", " ")
        results.append(
            SearchResultItem(
                document_id=doc.id,
                filename=doc.filename,
                file_type=doc.file_type,
                status=doc.status,
                score=round(final_score, 4),
                invoice_number=primary_ext.invoice_number if primary_ext else None,
                supplier_name=primary_ext.supplier_name if primary_ext else None,
                total=primary_ext.total if primary_ext else None,
                currency=primary_ext.currency if primary_ext else None,
                snippet=snippet,
            )
        )

    results.sort(key=lambda r: r.score, reverse=True)
    return results[: req.limit]
