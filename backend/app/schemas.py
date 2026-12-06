from datetime import datetime
from typing import Any, List, Optional
from pydantic import BaseModel, Field, ConfigDict


class LineItemSchema(BaseModel):
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    amount: Optional[float] = None


class ExtractedInvoiceSchema(BaseModel):
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    supplier_name: Optional[str] = None
    customer_name: Optional[str] = None
    subtotal: Optional[float] = None
    tax: Optional[float] = None
    total: Optional[float] = None
    currency: Optional[str] = None
    line_items: List[LineItemSchema] = Field(default_factory=list)
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)


class ExtractionOut(ExtractedInvoiceSchema):
    model_config = ConfigDict(from_attributes=True)
    id: str
    document_id: str
    chunk_index: int
    source_location: Optional[str] = None
    is_manually_corrected: bool
    needs_review: bool


class ValidationIssueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    extraction_id: Optional[str] = None
    severity: str
    code: str
    field: Optional[str] = None
    message: str
    resolved: bool


class ProcessingHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    stage: str
    status: str
    details: Optional[str] = None
    created_at: datetime


class DocumentSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    filename: str
    file_type: str
    file_size_bytes: int
    page_count: int
    status: str
    progress: float
    error_message: Optional[str] = None
    processing_time_ms: Optional[float] = None
    created_at: datetime
    extraction_count: int = 0
    issue_count: int = 0


class DocumentDetailOut(DocumentSummaryOut):
    extracted_text: Optional[str] = None
    extractions: List[ExtractionOut] = Field(default_factory=list)
    validation_issues: List[ValidationIssueOut] = Field(default_factory=list)
    history: List[ProcessingHistoryOut] = Field(default_factory=list)


class ManualCorrectionRequest(BaseModel):
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    supplier_name: Optional[str] = None
    customer_name: Optional[str] = None
    subtotal: Optional[float] = None
    tax: Optional[float] = None
    total: Optional[float] = None
    currency: Optional[str] = None
    line_items: Optional[List[LineItemSchema]] = None


class SearchRequest(BaseModel):
    query: str = ""
    mode: str = "hybrid"  # keyword | semantic | hybrid
    supplier: Optional[str] = None
    status: Optional[str] = None
    min_total: Optional[float] = None
    max_total: Optional[float] = None
    limit: int = Field(default=20, ge=1, le=100)


class SearchResultItem(BaseModel):
    document_id: str
    filename: str
    file_type: str
    status: str
    score: float
    invoice_number: Optional[str] = None
    supplier_name: Optional[str] = None
    total: Optional[float] = None
    currency: Optional[str] = None
    snippet: str = ""


class CrossVerifyRequest(BaseModel):
    source_document_id: str
    target_document_id: str
    tolerance: float = 0.05


class CrossVerifyDiscrepancy(BaseModel):
    invoice_number: str
    status: str  # MATCH | AMOUNT_MISMATCH | MISSING_IN_TARGET | MISSING_IN_SOURCE
    source_total: Optional[float] = None
    target_total: Optional[float] = None
    source_supplier: Optional[str] = None
    target_supplier: Optional[str] = None
    details: str


class CrossVerifyResponse(BaseModel):
    source_filename: str
    target_filename: str
    comparison_type: str  # pdf_vs_pdf | pdf_vs_excel | spreadsheet_vs_spreadsheet
    total_checked: int
    matched: int
    mismatched: int
    discrepancies: List[CrossVerifyDiscrepancy]
