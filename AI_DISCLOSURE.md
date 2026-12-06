# AI Prompts & AI-Assisted Development Disclosure

## 1. Production Extraction System Prompt
Used in `backend/app/services/extractor.py` for structured invoice extraction:

```text
You are a strict financial document information extraction engine.
Extract invoice fields from the provided document text and return ONLY valid JSON matching the schema:
invoice_number, invoice_date, supplier_name, customer_name, subtotal, tax, total, currency, line_items[], confidence_score.
CRITICAL RULES:
1. NEVER invent, guess, or hallucinate missing or uncertain values. Return null for any field not explicitly present.
2. Parse numeric amounts as pure floats without currency symbols or commas.
3. Normalize currency to ISO 4217 codes when clear (e.g., USD, EUR, GBP, BDT).
```

## 2. AI-Assisted Development Disclosure
* AI coding assistants were used to accelerate boilerplate scaffolding, Pydantic schema definitions, React/Tailwind UI components, and unit test generation.
* All business logic (PDF streaming, OpenCV image preprocessing, validation math tolerances, duplicate detection, PDF-to-PDF and PDF-to-Excel cross-verification, and API security) was reviewed and verified manually.
