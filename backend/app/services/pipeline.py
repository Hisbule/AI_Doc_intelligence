import time
from app.database import SessionLocal
from app.models import Document, ExtractionResult, ProcessingHistory
from app.services.processor import process_document, CorruptedFileError
from app.services.extractor import extract_invoice_data
from app.services.validator import run_validation_for_document
from app.services.search import compute_embedding


def log_stage(db, document_id: str, stage: str, status: str, details: str = ""):
    db.add(
        ProcessingHistory(
            document_id=document_id,
            stage=stage,
            status=status,
            details=details,
        )
    )
    db.commit()


def run_document_pipeline(document_id: str) -> str:
    start_time = time.perf_counter()
    db = SessionLocal()
    try:
        doc = db.query(Document).filter(Document.id == document_id).first()
        if not doc:
            return "not_found"

        doc.status = "processing"
        doc.progress = 5.0
        doc.error_message = None
        db.commit()
        log_stage(db, doc.id, "parse", "started", f"Processing {doc.filename} ({doc.file_type})")

        def on_progress(pct: float):
            doc.progress = pct
            db.commit()

        # Task 1: Parse / OCR / Spreadsheet
        processed = process_document(doc.storage_path, doc.file_type, progress_cb=on_progress)
        doc.page_count = processed.page_count
        doc.extracted_text = processed.full_text
        doc.embedding = compute_embedding(processed.full_text[:20000])
        doc.progress = 55.0
        db.commit()
        log_stage(
            db,
            doc.id,
            "parse",
            "completed",
            f"Extracted {processed.page_count} page(s)/sheet(s), {len(processed.chunks)} chunk(s)."
            + (f" Warnings: {'; '.join(processed.warnings[:5])}" if processed.warnings else ""),
        )

        # Clear previous extractions if reprocessing
        db.query(ExtractionResult).filter(ExtractionResult.document_id == doc.id).delete()
        db.commit()

        # Task 2: AI Information Extraction
        log_stage(db, doc.id, "extract", "started", f"Extracting structured data for {len(processed.chunks)} chunk(s)")
        total_chunks = max(len(processed.chunks), 1)
        extract_warnings = []
        for idx, chunk in enumerate(processed.chunks):
            extracted = extract_invoice_data(
                chunk.text, structured_row=chunk.structured_row, warnings_out=extract_warnings
            )
            db.add(
                ExtractionResult(
                    document_id=doc.id,
                    chunk_index=chunk.chunk_index,
                    source_location=chunk.source_location,
                    invoice_number=extracted.invoice_number,
                    invoice_date=extracted.invoice_date,
                    supplier_name=extracted.supplier_name,
                    customer_name=extracted.customer_name,
                    subtotal=extracted.subtotal,
                    tax=extracted.tax,
                    total=extracted.total,
                    currency=extracted.currency,
                    line_items=[item.model_dump() for item in extracted.line_items],
                    confidence_score=extracted.confidence_score,
                    raw_json=extracted.model_dump(),
                )
            )
            doc.progress = round(55.0 + ((idx + 1) / total_chunks) * 30.0, 2)
            if idx % 20 == 0 or idx == total_chunks - 1:
                db.commit()

        db.commit()
        db.refresh(doc)
        log_stage(
            db,
            doc.id,
            "extract",
            "completed",
            f"Created {len(doc.extractions)} extraction record(s)."
            + (f" Notes: {'; '.join(extract_warnings[:3])}" if extract_warnings else ""),
        )

        # Task 3: Validation
        issue_count, needs_review = run_validation_for_document(db, doc)
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        doc.processing_time_ms = elapsed_ms
        doc.progress = 100.0
        doc.status = "needs_review" if needs_review else "completed"
        db.commit()
        log_stage(
            db,
            doc.id,
            "validate",
            "completed",
            f"Validation finished with {issue_count} issue(s) in {elapsed_ms} ms.",
        )
        return doc.status

    except CorruptedFileError as exc:
        db.rollback()
        doc = db.query(Document).filter(Document.id == document_id).first()
        if doc:
            doc.status = "failed"
            doc.error_message = str(exc)
            doc.processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            db.commit()
            log_stage(db, doc.id, "parse", "failed", str(exc))
        return "failed"
    except Exception as exc:
        db.rollback()
        doc = db.query(Document).filter(Document.id == document_id).first()
        if doc:
            doc.status = "failed"
            doc.error_message = f"Unexpected error: {exc}"
            doc.processing_time_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            db.commit()
            log_stage(db, doc.id, "pipeline", "failed", str(exc))
        return "failed"
    finally:
        db.close()
