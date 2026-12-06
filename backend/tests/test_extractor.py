from app.services import extractor
from app.services.extractor import extract_invoice_data


def test_heuristic_extraction_complete_invoice():
    sample_text = """
    TAX INVOICE
    Invoice Number: INV-2026-089
    Invoice Date: 2026-11-15
    Supplier: Global Tech Supplies Ltd
    Customer: Meridian Retail Group
    Currency: USD

    Cloud Hosting Plan | 2 | 150.00 | 300.00
    Support Retainer   1   200.00   200.00

    Subtotal: $500.00
    Tax: $50.00
    Total: $550.00
    """
    res = extract_invoice_data(sample_text)
    assert res.invoice_number == "INV-2026-089"
    assert res.invoice_date == "2026-11-15"
    assert res.supplier_name == "Global Tech Supplies Ltd"
    assert res.customer_name == "Meridian Retail Group"
    assert res.subtotal == 500.0
    assert res.tax == 50.0
    assert res.total == 550.0
    assert res.currency == "USD"
    assert len(res.line_items) == 2


def test_missing_fields_are_null_not_hallucinated():
    sparse_text = "Invoice Number: INV-999\nTotal: 42.00"
    res = extract_invoice_data(sparse_text)
    assert res.invoice_number == "INV-999"
    assert res.total == 42.0
    assert res.supplier_name is None
    assert res.customer_name is None
    assert res.invoice_date is None
    assert res.tax is None


def test_structured_row_with_line_items():
    row = {
        "invoice_number": "INV-ROW-1",
        "invoice_date": "2026-11-01",
        "supplier_name": "Row Vendor",
        "total": "$120.00",
        "currency": "usd",
        "line_items": '[{"description": "License", "quantity": 2, "unit_price": 60, "amount": 120}]',
    }
    res = extract_invoice_data("", structured_row=row)
    assert res.invoice_number == "INV-ROW-1"
    assert res.total == 120.0
    assert res.currency == "USD"
    assert len(res.line_items) == 1
    assert res.line_items[0].description == "License"


def test_llm_provider_mock_and_fallback(monkeypatch):
    monkeypatch.setattr(extractor.settings, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(extractor.settings, "GEMINI_API_KEY", "test-real-key")

    monkeypatch.setattr(
        extractor,
        "_call_gemini",
        lambda text: {
            "invoice_number": "INV-LLM-42",
            "invoice_date": "2026-11-20",
            "supplier_name": "AI Vendor",
            "customer_name": "Client Co",
            "subtotal": 100.0,
            "tax": 10.0,
            "total": 110.0,
            "currency": "USD",
            "line_items": [],
            "confidence_score": 0.98,
        },
    )
    res = extract_invoice_data("unstructured text")
    assert res.invoice_number == "INV-LLM-42"
    assert res.confidence_score == 0.98

    # Now simulate LLM failure -> must log warning and fall back to heuristic
    def _boom(text):
        raise RuntimeError("API timeout")

    monkeypatch.setattr(extractor, "_call_gemini", _boom)
    warnings = []
    fallback = extract_invoice_data("Invoice Number: INV-FALLBACK\nTotal: 55.00", warnings_out=warnings)
    assert fallback.invoice_number == "INV-FALLBACK"
    assert len(warnings) == 1
    assert "API timeout" in warnings[0]
