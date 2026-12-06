# Evaluation Report — AI-Powered Document Intelligence System

## Summary of Measured Metrics

| Metric | Measured Value |
| :--- | :--- |
| **Total Labeled Documents Tested** | 17 (15 valid + 2 corrupted) |
| **Field-Level Extraction Accuracy** | 100.00% (120/120 fields) |
| **Valid Document Success Rate** | 100.00% (15/15) |
| **Unexpected Failure Rate** | 0.00% (0/17) |
| **Corrupted Files Gracefully Caught** | 2/2 (100.00%) |
| **Average Processing Time / Document** | 168.77 ms |

## Per-Format Breakdown

| Format | Documents | Field Accuracy | Avg Processing Time |
| :--- | :--- | :--- | :--- |
| CSV | 5 | 100.00% (40/40) | 1.93 ms |
| EXCEL | 3 | 100.00% (24/24) | 14.77 ms |
| PDF | 4 | 100.00% (32/32) | 9.88 ms |
| IMAGE | 3 | 100.00% (24/24) | 924.43 ms |

## Notes
- Executed locally via `backend/evaluation/run_eval.py` against a labeled dataset spanning CSV, multi-sheet XLSX, digital PDF, OCR images (PNG & TIFF), and intentionally corrupted inputs.
- When configured with a live LLM provider (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or `GROQ_API_KEY`), unstructured scanned PDFs and varied vendor layouts benefit from LLM semantic extraction while preserving the exact same strict JSON schema and validation rules.
