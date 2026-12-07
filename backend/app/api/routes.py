import mimetypes
import os
import shutil
import subprocess
import sys
from typing import List, Optional
import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Document, ExtractionResult, ProcessingHistory
from app.schemas import (
    CrossVerifyRequest,
    CrossVerifyResponse,
    DocumentDetailOut,
    DocumentSummaryOut,
    ExtractionOut,
    ManualCorrectionRequest,
    SearchRequest,
    SearchResultItem,
)
from app.services.pipeline import run_document_pipeline
from app.services.search import search_documents
from app.services.storage import detect_file_type, save_uploaded_bytes
from app.services.validator import cross_verify_documents, run_validation_for_document

router = APIRouter(prefix="/api/v1", tags=["documents"])


def verify_api_key(x_api_key: Optional[str] = Header(default=None)):
    if settings.API_KEY and x_api_key != settings.API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key.")


def _enqueue_job(document_id: str, background_tasks: BackgroundTasks):
    if settings.USE_CELERY:
        from app.workers.celery_app import process_document_task
        process_document_task.delay(document_id)
    else:
        background_tasks.add_task(run_document_pipeline, document_id)


def _to_summary(doc: Document) -> DocumentSummaryOut:
    return DocumentSummaryOut(
        id=doc.id,
        filename=doc.filename,
        file_type=doc.file_type,
        file_size_bytes=doc.file_size_bytes,
        page_count=doc.page_count,
        status=doc.status,
        progress=doc.progress,
        error_message=doc.error_message,
        processing_time_ms=doc.processing_time_ms,
        created_at=doc.created_at,
        extraction_count=len(doc.extractions),
        issue_count=len(doc.validation_issues),
    )


@router.post("/documents/upload", response_model=List[DocumentSummaryOut], dependencies=[Depends(verify_api_key)])
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    created_docs: List[DocumentSummaryOut] = []
    for upload in files:
        raw_bytes = await upload.read()
        try:
            file_type = detect_file_type(upload.filename or "file.bin")
            storage_path, file_hash, size = save_uploaded_bytes(upload.filename or "file.bin", raw_bytes)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"{upload.filename}: {exc}") from exc

        doc = Document(
            filename=upload.filename or "unnamed",
            file_type=file_type,
            mime_type=upload.content_type,
            file_size_bytes=size,
            file_hash=file_hash,
            storage_path=storage_path,
            status="queued",
            progress=0.0,
        )
        db.add(doc)
        db.flush()
        db.add(
            ProcessingHistory(
                document_id=doc.id,
                stage="upload",
                status="completed",
                details=f"Uploaded {size} bytes (SHA-256: {file_hash[:12]}...)",
            )
        )
        db.commit()
        db.refresh(doc)

        _enqueue_job(doc.id, background_tasks)
        created_docs.append(_to_summary(doc))

    return created_docs


@router.get("/documents", response_model=List[DocumentSummaryOut], dependencies=[Depends(verify_api_key)])
def list_documents(
    status: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    q = db.query(Document).order_by(Document.created_at.desc())
    if status:
        q = q.filter(Document.status == status)
    return [_to_summary(d) for d in q.offset(max(offset, 0)).limit(min(max(limit, 1), 200)).all()]


@router.get("/documents/{document_id}/status", dependencies=[Depends(verify_api_key)])
def get_document_status(document_id: str, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {
        "id": doc.id,
        "filename": doc.filename,
        "status": doc.status,
        "progress": doc.progress,
        "error_message": doc.error_message,
        "processing_time_ms": doc.processing_time_ms,
    }


@router.get("/documents/{document_id}", response_model=DocumentDetailOut, dependencies=[Depends(verify_api_key)])
def get_document_detail(document_id: str, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    summary = _to_summary(doc).model_dump()
    return DocumentDetailOut(
        **summary,
        extracted_text=doc.extracted_text,
        extractions=doc.extractions,
        validation_issues=doc.validation_issues,
        history=doc.history,
    )


@router.get("/documents/{document_id}/file", dependencies=[Depends(verify_api_key)])
def get_document_file(document_id: str, download: bool = False, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if not doc.storage_path or not os.path.exists(doc.storage_path):
        raise HTTPException(status_code=404, detail="Original file not found on disk.")

    guessed_type, _ = mimetypes.guess_type(doc.filename)
    media_type = guessed_type or doc.mime_type or "application/octet-stream"
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=doc.storage_path,
        media_type=media_type,
        filename=doc.filename,
        content_disposition_type=disposition,
    )


@router.get("/documents/{document_id}/spreadsheet", dependencies=[Depends(verify_api_key)])
def get_spreadsheet_preview(document_id: str, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if doc.file_type not in {"excel", "csv"}:
        raise HTTPException(status_code=400, detail="Document is not a spreadsheet.")
    if not doc.storage_path or not os.path.exists(doc.storage_path):
        raise HTTPException(status_code=404, detail="Original file not found on disk.")

    try:
        if doc.file_type == "csv":
            try:
                sheets_dict = {"CSV": pd.read_csv(doc.storage_path, encoding="utf-8-sig")}
            except UnicodeDecodeError:
                sheets_dict = {"CSV": pd.read_csv(doc.storage_path, encoding="latin-1")}
        else:
            sheets_dict = pd.read_excel(doc.storage_path, sheet_name=None)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read spreadsheet: {exc}") from exc

    sheets = []
    for name, df in sheets_dict.items():
        clean_df = df.head(200).fillna("")
        columns = [str(c) for c in clean_df.columns]
        rows = [[("" if v is None else str(v)) for v in row] for row in clean_df.itertuples(index=False, name=None)]
        sheets.append({"name": str(name), "columns": columns, "rows": rows})
    return {"filename": doc.filename, "sheets": sheets}


def _find_excel_executable() -> Optional[str]:
    which_excel = shutil.which("excel") or shutil.which("EXCEL.EXE")
    if which_excel and os.path.exists(which_excel):
        return which_excel

    if sys.platform.startswith("win"):
        try:
            import winreg
            for root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                try:
                    with winreg.OpenKey(
                        root, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\excel.exe"
                    ) as key:
                        val, _ = winreg.QueryValueEx(key, None)
                        if val and os.path.exists(val):
                            return val
                except OSError:
                    continue
        except ImportError:
            pass

        for candidate in (
            r"C:\Program Files\Microsoft Office\Root\Office16\EXCEL.EXE",
            r"C:\Program Files (x86)\Microsoft Office\Root\Office16\EXCEL.EXE",
            r"C:\Program Files\Microsoft Office\Office16\EXCEL.EXE",
            r"C:\Program Files (x86)\Microsoft Office\Office16\EXCEL.EXE",
        ):
            if os.path.exists(candidate):
                return candidate
    return None


@router.post("/documents/{document_id}/open-local", dependencies=[Depends(verify_api_key)])
def open_document_locally(document_id: str, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if not doc.storage_path or not os.path.exists(doc.storage_path):
        raise HTTPException(status_code=404, detail="Original file not found on disk.")

    abs_path = os.path.abspath(doc.storage_path)
    upload_root = os.path.abspath(settings.UPLOAD_DIR)
    if os.path.commonpath([abs_path, upload_root]) != upload_root:
        raise HTTPException(status_code=400, detail="Invalid file path.")

    try:
        if sys.platform.startswith("win"):
            si = subprocess.STARTUPINFO()
            si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
            si.wShowWindow = 1  # SW_SHOWNORMAL
            excel_exe = _find_excel_executable() if doc.file_type in {"excel", "csv"} else None
            if excel_exe:
                subprocess.Popen(
                    [excel_exe, abs_path],
                    startupinfo=si,
                    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
                )
                return {"opened_locally": True, "filename": doc.filename, "app": "Microsoft Excel"}
            if hasattr(os, "startfile"):
                os.startfile(abs_path)
                return {"opened_locally": True, "filename": doc.filename}
        if sys.platform == "darwin":
            subprocess.Popen(["open", abs_path])
            return {"opened_locally": True, "filename": doc.filename}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to launch local app: {exc}") from exc

    return {"opened_locally": False, "filename": doc.filename}


@router.patch(
    "/documents/{document_id}/extractions/{extraction_id}",
    response_model=ExtractionOut,
    dependencies=[Depends(verify_api_key)],
)
def correct_extraction(
    document_id: str,
    extraction_id: str,
    payload: ManualCorrectionRequest,
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    ext = (
        db.query(ExtractionResult)
        .filter(ExtractionResult.id == extraction_id, ExtractionResult.document_id == document_id)
        .first()
    )
    if not ext:
        raise HTTPException(status_code=404, detail="Extraction record not found.")

    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        if k == "line_items" and v is not None:
            setattr(ext, k, v)
        else:
            setattr(ext, k, v)
    ext.is_manually_corrected = True
    db.flush()

    _, needs_review = run_validation_for_document(db, doc)
    doc.status = "needs_review" if needs_review else "completed"
    db.add(
        ProcessingHistory(
            document_id=doc.id,
            stage="manual_edit",
            status="completed",
            details=f"Updated fields: {', '.join(updates.keys())}",
        )
    )
    db.commit()
    db.refresh(ext)
    return ext


@router.post("/documents/{document_id}/reprocess", response_model=DocumentSummaryOut, dependencies=[Depends(verify_api_key)])
def reprocess_document(
    document_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    doc.status = "queued"
    doc.progress = 0.0
    doc.error_message = None
    db.add(
        ProcessingHistory(
            document_id=doc.id,
            stage="reprocess",
            status="queued",
            details="Manual reprocessing triggered.",
        )
    )
    db.commit()
    db.refresh(doc)
    _enqueue_job(doc.id, background_tasks)
    return _to_summary(doc)


@router.post("/documents/reprocess-failed", response_model=List[DocumentSummaryOut], dependencies=[Depends(verify_api_key)])
def reprocess_failed_documents(background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    failed_docs = db.query(Document).filter(Document.status == "failed").all()
    summaries: List[DocumentSummaryOut] = []
    for doc in failed_docs:
        doc.status = "queued"
        doc.progress = 0.0
        doc.error_message = None
        db.add(
            ProcessingHistory(
                document_id=doc.id,
                stage="reprocess",
                status="queued",
                details="Batch failed-job reprocessing triggered.",
            )
        )
        db.commit()
        db.refresh(doc)
        _enqueue_job(doc.id, background_tasks)
        summaries.append(_to_summary(doc))
    return summaries


@router.delete("/documents", dependencies=[Depends(verify_api_key)])
def clear_documents(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Document)
    if status:
        q = q.filter(Document.status == status)
    docs = q.all()
    count = len(docs)
    for doc in docs:
        if doc.storage_path and os.path.exists(doc.storage_path):
            try:
                os.remove(doc.storage_path)
            except OSError:
                pass
        db.delete(doc)
    db.commit()
    return {"deleted_count": count}


@router.delete("/documents/{document_id}", dependencies=[Depends(verify_api_key)])
def delete_document(document_id: str, db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if doc.storage_path and os.path.exists(doc.storage_path):
        try:
            os.remove(doc.storage_path)
        except OSError:
            pass
    db.delete(doc)
    db.commit()
    return {"deleted": True, "id": document_id}


@router.post("/search", response_model=List[SearchResultItem], dependencies=[Depends(verify_api_key)])
def search_endpoint(payload: SearchRequest, db: Session = Depends(get_db)):
    return search_documents(db, payload)


@router.post("/cross-verify", response_model=CrossVerifyResponse, dependencies=[Depends(verify_api_key)])
def cross_verify_endpoint(payload: CrossVerifyRequest, db: Session = Depends(get_db)):
    src = db.query(Document).filter(Document.id == payload.source_document_id).first()
    tgt = db.query(Document).filter(Document.id == payload.target_document_id).first()
    if not src or not tgt:
        raise HTTPException(status_code=404, detail="One or both documents were not found.")
    return cross_verify_documents(src, tgt, tolerance=payload.tolerance)
