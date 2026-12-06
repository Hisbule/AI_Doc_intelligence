from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.database import Base
from app.models import Document, ExtractionResult
from app.services.validator import run_validation_for_document, cross_verify_documents


def _make_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    return sessionmaker(bind=engine)()


def test_math_mismatch_and_missing_fields():
    db = _make_session()
    doc = Document(
        filename="bad_math.pdf",
        file_type="pdf",
        file_hash="abc123",
        storage_path="/tmp/bad_math.pdf",
    )
    db.add(doc)
    db.flush()
    ext = ExtractionResult(
        document_id=doc.id,
        invoice_number="INV-500",
        invoice_date="not-a-valid-date",
        supplier_name="Alpha Inc",
        subtotal=100.0,
        tax=-5.0,  # Negative tax!
        total=125.0,  # Wrong total! Should be 95.0
        currency=None,  # Missing required field
        line_items=[{"description": "Item A", "quantity": 2, "unit_price": 40.0, "amount": 90.0}],
    )
    db.add(ext)
    db.commit()
    db.refresh(doc)

    count, needs_review = run_validation_for_document(db, doc)
    assert needs_review is True
    assert count >= 5
    codes = {i.code for i in doc.validation_issues}
    assert "TOTAL_MISMATCH" in codes
    assert "MISSING_FIELD" in codes
    assert "LINE_ITEM_MISMATCH" in codes
    assert "INVALID_NUMERIC" in codes
    assert "INVALID_DATE_FORMAT" in codes


def test_duplicate_and_pdf_excel_cross_verification():
    db = _make_session()
    pdf_doc = Document(filename="batch.pdf", file_type="pdf", file_hash="h1", storage_path="/tmp/1.pdf")
    xls_doc = Document(filename="ledger.xlsx", file_type="excel", file_hash="h2", storage_path="/tmp/2.xlsx")
    db.add_all([pdf_doc, xls_doc])
    db.flush()

    db.add_all([
        ExtractionResult(
            document_id=pdf_doc.id, invoice_number="INV-1", invoice_date="2026-10-01",
            supplier_name="Acme", subtotal=100.0, tax=10.0, total=110.0, currency="USD"
        ),
        ExtractionResult(
            document_id=pdf_doc.id, invoice_number="INV-2", invoice_date="2026-10-02",
            supplier_name="Acme", subtotal=200.0, tax=20.0, total=220.0, currency="USD"
        ),
        ExtractionResult(
            document_id=xls_doc.id, invoice_number="INV-1", invoice_date="2026-10-01",
            supplier_name="Acme", subtotal=100.0, tax=10.0, total=110.0, currency="USD"
        ),
        ExtractionResult(
            document_id=xls_doc.id, invoice_number="INV-2", invoice_date="2026-10-02",
            supplier_name="Acme", subtotal=200.0, tax=20.0, total=250.0, currency="USD"  # Mismatch
        ),
    ])
    db.commit()
    db.refresh(pdf_doc)
    db.refresh(xls_doc)

    # Duplicate check triggers on pdf_doc because INV-1 & INV-2 also exist in xls_doc
    _, needs_review = run_validation_for_document(db, pdf_doc)
    assert needs_review is True
    assert any(i.code == "DUPLICATE_INVOICE" for i in pdf_doc.validation_issues)

    # Cross-verification PDF vs Excel
    report = cross_verify_documents(pdf_doc, xls_doc)
    assert report.comparison_type == "pdf_vs_excel"
    assert report.matched == 1
    assert report.mismatched == 1
