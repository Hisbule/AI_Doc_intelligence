# AI-Powered Document Intelligence System

A full-stack, asynchronous document intelligence platform for automating ingestion, OCR, structured AI information extraction, financial validation, PDF/Excel cross-verification, and hybrid search across invoices, receipts, multi-page PDFs (up to 1,000+ pages), images, Excel workbooks, and CSV files.

## Architecture Diagram

```mermaid
flowchart LR
    UI[React + TypeScript + Tailwind UI] -->|REST API| API[FastAPI Backend]
    API -->|Enqueue Job| REDIS[(Redis Broker)]
    REDIS --> WORKER[Celery Worker]
    WORKER -->|1. Stream PDF / OCR / Excel| PROC[Document Processor]
    PROC -->|2. Strict JSON Schema| LLM[LLM Extractor: Gemini / OpenAI / Groq / Fallback]
    LLM -->|3. Math, Duplicates & Cross-Verify| VAL[Validation Engine]
    VAL -->|Store Results + Embeddings| DB[(PostgreSQL + pgvector)]
    API -->|Keyword + Semantic Search| DB
```

## Database Schema

* **`documents`**: Document metadata (`id`, `filename`, `file_type`, `file_hash`, `page_count`, `status`, `progress`, `extracted_text`, `embedding`, `processing_time_ms`).
* **`extraction_results`**: Structured invoice records (`invoice_number`, `invoice_date`, `supplier_name`, `customer_name`, `subtotal`, `tax`, `total`, `currency`, `line_items`, `confidence_score`, `is_manually_corrected`, `needs_review`). Supports multiple chunks/rows per document.
* **`validation_issues`**: Flagged errors and warnings (`severity`, `code`, `field`, `message`, `resolved`).
* **`processing_history`**: Full audit trail (`stage`, `status`, `details`, `created_at`).

## Quick Start (Docker Compose)

1. Copy the environment file and add your LLM API key (optional—runs with deterministic fallback if left blank):
   ```bash
   cp .env.example .env
   ```
2. Start all services (PostgreSQL + pgvector, Redis, FastAPI, Celery Worker, React Frontend):
   ```bash
   docker compose up --build
   ```
3. Access the apps:
   * **Frontend UI:** `http://localhost:3000`
   * **Backend Swagger Docs:** `http://localhost:8000/docs`

## Local Development (Without Docker)

```bash
# Backend
cd backend
python -m venv venv && source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload

# Frontend
cd frontend
npm install
npm run dev
```

## Running Automated Tests & Evaluation

```bash
cd backend
pytest -v
python evaluation/run_eval.py
```

* **Test Results:** See [backend/tests/TEST_RESULTS.md](backend/tests/TEST_RESULTS.md) (14/14 automated tests passing across document processing, OCR, spreadsheets, extraction, validation, cross-verification, API, and failure scenarios).
* **Evaluation Report:** See [backend/evaluation/EVALUATION_REPORT.md](backend/evaluation/EVALUATION_REPORT.md) for measured accuracy, latency, success rate, and failure rate across CSV, Excel, PDF, OCR images, and corrupted inputs.
* **AI Prompts & Disclosure:** See [AI_DISCLOSURE.md](AI_DISCLOSURE.md).

## Key Design Decisions

* **Unified Python Backend (FastAPI + Celery):** Eliminates cross-runtime overhead between API, PyMuPDF/OpenCV OCR, `pandas`, and LLM SDKs.
* **Memory-Safe 1,000-Page PDF Streaming & Dual-Engine OCR:** `PyMuPDF` loads one page at a time, triggers OpenCV preprocessing + Tesseract OCR (with automatic RapidOCR ONNX fallback when Tesseract is unavailable locally) on scanned/image-only pages and multi-page TIFFs, and splits multi-invoice PDFs on invoice headers.
* **Zero-Hallucination Extraction:** Strict Pydantic v2 schema + system prompt forcing `null` for missing/uncertain fields, with deterministic heuristic fallback and warning logging.
* **PostgreSQL + `pgvector`:** Single operational database storing document metadata, extracted text, structured extraction records, validation issues, processing history, and `Vector(256)` embeddings for SQL-level cosine similarity search (with SQLite fallback for local testing).
