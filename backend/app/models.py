import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime, Text, ForeignKey, JSON, Index
)
from sqlalchemy.orm import relationship
from pgvector.sqlalchemy import Vector
from app.config import settings
from app.database import Base, is_sqlite


EMBEDDING_COLUMN_TYPE = JSON if is_sqlite else Vector(settings.EMBEDDING_DIM)


def utcnow():
    return datetime.now(timezone.utc)


def gen_uuid():
    return str(uuid.uuid4())


class Document(Base):
    __tablename__ = "documents"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    filename = Column(String(255), nullable=False)
    file_type = Column(String(20), nullable=False)  # pdf, image, excel, csv
    mime_type = Column(String(100), nullable=True)
    file_size_bytes = Column(Integer, default=0)
    file_hash = Column(String(64), index=True, nullable=False)
    storage_path = Column(String(512), nullable=False)
    page_count = Column(Integer, default=1)
    status = Column(String(32), default="queued", index=True)  # queued, processing, completed, needs_review, failed
    progress = Column(Float, default=0.0)
    error_message = Column(Text, nullable=True)
    extracted_text = Column(Text, nullable=True)
    embedding = Column(EMBEDDING_COLUMN_TYPE, nullable=True)  # pgvector Vector(256) in PostgreSQL, JSON in SQLite
    processing_time_ms = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    extractions = relationship("ExtractionResult", back_populates="document", cascade="all, delete-orphan")
    validation_issues = relationship("ValidationIssue", back_populates="document", cascade="all, delete-orphan")
    history = relationship("ProcessingHistory", back_populates="document", cascade="all, delete-orphan")


class ExtractionResult(Base):
    __tablename__ = "extraction_results"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False)
    chunk_index = Column(Integer, default=0)  # Supports multi-invoice 1000-page PDFs & multi-row spreadsheets
    source_location = Column(String(120), nullable=True)  # e.g., "Pages 1-2" or "Sheet1 Row 4"

    invoice_number = Column(String(120), index=True, nullable=True)
    invoice_date = Column(String(50), nullable=True)
    supplier_name = Column(String(255), index=True, nullable=True)
    customer_name = Column(String(255), index=True, nullable=True)
    subtotal = Column(Float, nullable=True)
    tax = Column(Float, nullable=True)
    total = Column(Float, nullable=True)
    currency = Column(String(16), nullable=True)
    line_items = Column(JSON, default=list)
    confidence_score = Column(Float, default=0.0)
    raw_json = Column(JSON, default=dict)
    is_manually_corrected = Column(Boolean, default=False)
    needs_review = Column(Boolean, default=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    document = relationship("Document", back_populates="extractions")


class ValidationIssue(Base):
    __tablename__ = "validation_issues"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False)
    extraction_id = Column(String(36), ForeignKey("extraction_results.id", ondelete="CASCADE"), nullable=True)
    severity = Column(String(20), default="error")  # error | warning
    code = Column(String(64), nullable=False)  # MISSING_FIELD, MATH_MISMATCH, DUPLICATE_INVOICE, CROSS_VERIFY_MISMATCH
    field = Column(String(64), nullable=True)
    message = Column(Text, nullable=False)
    resolved = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    document = relationship("Document", back_populates="validation_issues")


class ProcessingHistory(Base):
    __tablename__ = "processing_history"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False)
    stage = Column(String(64), nullable=False)  # upload, parse, ocr, extract, validate, manual_edit, reprocess
    status = Column(String(32), nullable=False)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    document = relationship("Document", back_populates="history")


Index("idx_extraction_inv_supplier", ExtractionResult.invoice_number, ExtractionResult.supplier_name)
