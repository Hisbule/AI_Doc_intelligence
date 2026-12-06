import json
import re
from typing import Any, Dict, List, Optional
import httpx
from app.config import settings
from app.schemas import ExtractedInvoiceSchema, LineItemSchema

EXTRACTION_SYSTEM_PROMPT = """You are a strict financial document information extraction engine.
Extract invoice fields from the provided document text and return ONLY valid JSON matching this schema:
{
  "invoice_number": string | null,
  "invoice_date": string | null,
  "supplier_name": string | null,
  "customer_name": string | null,
  "subtotal": number | null,
  "tax": number | null,
  "total": number | null,
  "currency": string | null,
  "line_items": [
    {"description": string | null, "quantity": number | null, "unit_price": number | null, "amount": number | null}
  ],
  "confidence_score": number (0.0 to 1.0)
}
CRITICAL RULES:
1. NEVER invent, guess, or hallucinate missing or uncertain values. Return null for any field not explicitly present.
2. Parse numeric amounts as pure floats without currency symbols or commas.
3. Normalize currency to ISO 4217 codes when clear (e.g., USD, EUR, GBP, BDT).
"""


def _to_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return round(float(val), 2)
    cleaned = re.sub(r"[^0-9.\-]", "", str(val).replace(",", ""))
    if not cleaned or cleaned in {"-", "."}:
        return None
    try:
        return round(float(cleaned), 2)
    except ValueError:
        return None


def extract_from_structured_row(row: Dict[str, Any]) -> ExtractedInvoiceSchema:
    def pick(*keys):
        for k in keys:
            for rk, rv in row.items():
                if rk == k:
                    return rv
        for k in keys:
            for rk, rv in row.items():
                if k in rk:
                    return rv
        return None

    inv_no = pick("invoice_number", "invoice_no", "inv_no", "invoice_id", "inv_number")
    inv_date = pick("invoice_date", "date", "issue_date")
    supplier = pick("supplier_name", "supplier", "vendor", "seller", "from")
    customer = pick("customer_name", "customer", "client", "buyer", "bill_to")
    subtotal = _to_float(pick("subtotal", "sub_total", "net_amount"))
    tax = _to_float(pick("tax", "vat", "gst", "tax_amount"))
    total = _to_float(pick("total", "grand_total", "total_amount", "amount"))
    currency = pick("currency", "curr")
    raw_items = pick("line_items", "items")
    line_items: List[LineItemSchema] = []
    if isinstance(raw_items, str) and raw_items.strip().startswith("["):
        try:
            parsed_items = json.loads(raw_items)
            for item in parsed_items:
                if isinstance(item, dict):
                    line_items.append(LineItemSchema.model_validate(item))
        except Exception:
            pass
    elif isinstance(raw_items, list):
        for item in raw_items:
            if isinstance(item, dict):
                try:
                    line_items.append(LineItemSchema.model_validate(item))
                except Exception:
                    pass

    present = sum(
        1 for v in [inv_no, inv_date, supplier, customer, subtotal, tax, total, currency] if v is not None
    )
    return ExtractedInvoiceSchema(
        invoice_number=str(inv_no).strip() if inv_no is not None else None,
        invoice_date=str(inv_date).strip() if inv_date is not None else None,
        supplier_name=str(supplier).strip() if supplier is not None else None,
        customer_name=str(customer).strip() if customer is not None else None,
        subtotal=subtotal,
        tax=tax,
        total=total,
        currency=str(currency).strip().upper() if currency is not None else None,
        line_items=line_items,
        confidence_score=round(min(1.0, 0.5 + (present / 16.0)), 2),
    )


def _heuristic_extract(text: str) -> ExtractedInvoiceSchema:
    def find_first(patterns: List[str]) -> Optional[str]:
        for pat in patterns:
            m = re.search(pat, text, re.IGNORECASE | re.MULTILINE)
            if m:
                val = m.group(1).strip()
                if val:
                    return val
        return None

    inv_no = find_first([
        r"Invoice\s*(?:Number|No\.?|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-_/]+)",
        r"Inv\.?\s*#?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-_/]+)",
    ])
    inv_date = find_first([
        r"Invoice\s*Date\s*[:]?\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4}|[A-Za-z]{3,9}\s+[0-9]{1,2},?\s+[0-9]{4})",
        r"Date\s*[:]?\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4})",
    ])
    supplier = find_first([
        r"(?:Supplier|Vendor|From|Seller)\s*[:]\s*([^\n;]+)",
    ])
    customer = find_first([
        r"(?:Bill\s*To|Customer|Client|Buyer)\s*[:]\s*([^\n;]+)",
    ])
    subtotal = _to_float(find_first([r"Sub\s*-?\s*total\s*[:]?\s*(?:[A-Z]{3}\s*)?[\$€£৳]?\s*([0-9,]+(?:\.[0-9]{1,2})?)"]))
    tax = _to_float(find_first([r"(?:Tax|VAT|GST)(?:\s*\([^)]*\))?\s*[:]?\s*(?:[A-Z]{3}\s*)?[\$€£৳]?\s*([0-9,]+(?:\.[0-9]{1,2})?)"]))
    total = _to_float(find_first([r"(?:Grand\s*Total|Total\s*Amount|Total\s*Due|(?<!Sub)Total)\s*[:]?\s*(?:[A-Z]{3}\s*)?[\$€£৳]?\s*([0-9,]+(?:\.[0-9]{1,2})?)"]))

    currency = find_first([r"Currency\s*[:]?\s*([A-Z]{3})"])
    if not currency:
        if "$" in text or "USD" in text.upper():
            currency = "USD"
        elif "€" in text or "EUR" in text.upper():
            currency = "EUR"
        elif "£" in text or "GBP" in text.upper():
            currency = "GBP"
        elif "৳" in text or "BDT" in text.upper():
            currency = "BDT"

    # Extract line items: "Item Name | qty | unit_price | amount" or "Item Name   2   150.00   300.00"
    line_items: List[LineItemSchema] = []
    for line in text.splitlines():
        m = re.match(
            r"^\s*(?:[-*]\s*)?([A-Za-z0-9][A-Za-z0-9\s\-_/]{2,60})\s*[|]\s*([0-9.]+)\s*[|]\s*[\$€£৳]?\s*([0-9.,]+)\s*[|]\s*[\$€£৳]?\s*([0-9.,]+)\s*$",
            line,
        )
        if not m:
            m = re.match(
                r"^\s*(?:[-*]\s*)?([A-Za-z][A-Za-z0-9\s\-_/]{2,50}?)\s{2,}([0-9]+(?:\.[0-9]+)?)\s{2,}[\$€£৳]?\s*([0-9,]+\.[0-9]{2})\s{2,}[\$€£৳]?\s*([0-9,]+\.[0-9]{2})\s*$",
                line,
            )
        if m:
            line_items.append(
                LineItemSchema(
                    description=m.group(1).strip(),
                    quantity=_to_float(m.group(2)),
                    unit_price=_to_float(m.group(3)),
                    amount=_to_float(m.group(4)),
                )
            )

    present = sum(
        1 for v in [inv_no, inv_date, supplier, customer, subtotal, tax, total, currency] if v is not None
    )
    confidence = round(present / 8.0, 2) if present else 0.0
    return ExtractedInvoiceSchema(
        invoice_number=inv_no,
        invoice_date=inv_date,
        supplier_name=supplier,
        customer_name=customer,
        subtotal=subtotal,
        tax=tax,
        total=total,
        currency=currency,
        line_items=line_items,
        confidence_score=confidence,
    )


def _call_gemini(text: str) -> Optional[Dict[str, Any]]:
    if not settings.GEMINI_API_KEY:
        return None
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
    )
    payload = {
        "system_instruction": {"parts": [{"text": EXTRACTION_SYSTEM_PROMPT}]},
        "contents": [{"parts": [{"text": f"DOCUMENT TEXT:\n{text[:15000]}"}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.0},
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(raw_text)


def _call_openai_compatible(base_url: str, api_key: str, model: str, text: str) -> Optional[Dict[str, Any]]:
    if not api_key:
        return None
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "temperature": 0.0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": EXTRACTION_SYSTEM_PROMPT},
            {"role": "user", "content": f"DOCUMENT TEXT:\n{text[:15000]}"},
        ],
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
        resp.raise_for_status()
        raw_text = resp.json()["choices"][0]["message"]["content"]
        return json.loads(raw_text)


def extract_invoice_data(
    text: str,
    structured_row: Optional[Dict[str, Any]] = None,
    warnings_out: Optional[List[str]] = None,
) -> ExtractedInvoiceSchema:
    if structured_row:
        return extract_from_structured_row(structured_row)

    provider = (settings.LLM_PROVIDER or "heuristic").lower()
    raw_json: Optional[Dict[str, Any]] = None
    try:
        if provider == "gemini" and settings.GEMINI_API_KEY and "your_" not in settings.GEMINI_API_KEY:
            raw_json = _call_gemini(text)
        elif provider == "openai" and settings.OPENAI_API_KEY:
            raw_json = _call_openai_compatible(
                "https://api.openai.com/v1", settings.OPENAI_API_KEY, settings.OPENAI_MODEL, text
            )
        elif provider == "groq" and settings.GROQ_API_KEY:
            raw_json = _call_openai_compatible(
                "https://api.groq.com/openai/v1", settings.GROQ_API_KEY, settings.GROQ_MODEL, text
            )
    except Exception as exc:
        if warnings_out is not None:
            warnings_out.append(f"LLM provider '{provider}' failed ({exc}); fell back to heuristic extraction.")
        raw_json = None

    if raw_json:
        try:
            return ExtractedInvoiceSchema.model_validate(raw_json)
        except Exception as exc:
            if warnings_out is not None:
                warnings_out.append(f"LLM JSON validation failed ({exc}); fell back to heuristic extraction.")

    return _heuristic_extract(text)
