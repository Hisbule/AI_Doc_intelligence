from typing import Dict, List, Tuple
from dateutil import parser as date_parser
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models import Document, ExtractionResult, ValidationIssue
from app.schemas import CrossVerifyDiscrepancy, CrossVerifyResponse

REQUIRED_FIELDS = ["invoice_number", "invoice_date", "supplier_name", "total", "currency"]
MATH_TOLERANCE = 0.05


def validate_extraction(
    db: Session, extraction: ExtractionResult
) -> List[Dict[str, str]]:
    issues: List[Dict[str, str]] = []

    # 1. Missing required fields
    for field_name in REQUIRED_FIELDS:
        val = getattr(extraction, field_name)
        if val is None or (isinstance(val, str) and not val.strip()):
            issues.append({
                "severity": "error",
                "code": "MISSING_FIELD",
                "field": field_name,
                "message": f"Required field '{field_name}' is missing.",
            })

    # 1b. Validate invoice_date format when provided
    if extraction.invoice_date and extraction.invoice_date.strip():
        try:
            date_parser.parse(extraction.invoice_date.strip(), fuzzy=False)
        except Exception:
            issues.append({
                "severity": "warning",
                "code": "INVALID_DATE_FORMAT",
                "field": "invoice_date",
                "message": f"Invoice date '{extraction.invoice_date}' could not be parsed as a valid date.",
            })

    # 2. Invalid negative numeric values
    for num_field in ["subtotal", "tax", "total"]:
        val = getattr(extraction, num_field)
        if val is not None and val < 0:
            issues.append({
                "severity": "error",
                "code": "INVALID_NUMERIC",
                "field": num_field,
                "message": f"Field '{num_field}' cannot be negative ({val}).",
            })

    # 3. Line items numeric checks and sum vs subtotal
    items = extraction.line_items or []
    if items:
        item_sum = 0.0
        has_amounts = False
        for idx, item in enumerate(items):
            qty = item.get("quantity")
            unit_price = item.get("unit_price")
            amount = item.get("amount")
            for sub_k, sub_v in (("quantity", qty), ("unit_price", unit_price), ("amount", amount)):
                if sub_v is not None and sub_v < 0:
                    issues.append({
                        "severity": "error",
                        "code": "INVALID_NUMERIC",
                        "field": f"line_items[{idx}].{sub_k}",
                        "message": f"Line item {idx + 1} '{sub_k}' cannot be negative ({sub_v}).",
                    })
            if qty is not None and unit_price is not None and amount is not None:
                expected = round(qty * unit_price, 2)
                if abs(expected - amount) > MATH_TOLERANCE:
                    issues.append({
                        "severity": "error",
                        "code": "LINE_ITEM_MISMATCH",
                        "field": f"line_items[{idx}]",
                        "message": f"Line item {idx + 1}: qty ({qty}) * unit_price ({unit_price}) = {expected}, but amount is {amount}.",
                    })
            if amount is not None:
                item_sum += float(amount)
                has_amounts = True

        if has_amounts and extraction.subtotal is not None:
            if abs(round(item_sum, 2) - extraction.subtotal) > MATH_TOLERANCE:
                issues.append({
                    "severity": "error",
                    "code": "SUBTOTAL_MISMATCH",
                    "field": "subtotal",
                    "message": f"Sum of line items ({round(item_sum, 2)}) does not match subtotal ({extraction.subtotal}).",
                })

    # 4. Subtotal + Tax vs Total
    if extraction.subtotal is not None and extraction.total is not None:
        tax_val = extraction.tax if extraction.tax is not None else 0.0
        expected_total = round(extraction.subtotal + tax_val, 2)
        if abs(expected_total - extraction.total) > MATH_TOLERANCE:
            issues.append({
                "severity": "error",
                "code": "TOTAL_MISMATCH",
                "field": "total",
                "message": f"Subtotal ({extraction.subtotal}) + Tax ({tax_val}) = {expected_total}, but total is {extraction.total}.",
            })

    # 5. Duplicate invoice check (case-insensitive, trimmed) across other extractions/documents
    if extraction.invoice_number and extraction.invoice_number.strip():
        norm_inv = extraction.invoice_number.strip().upper()
        dup = (
            db.query(ExtractionResult)
            .filter(
                func.upper(func.trim(ExtractionResult.invoice_number)) == norm_inv,
                ExtractionResult.id != extraction.id,
            )
            .first()
        )
        if dup is not None:
            scope = "within the same document" if dup.document_id == extraction.document_id else f"in document {dup.document_id}"
            issues.append({
                "severity": "warning",
                "code": "DUPLICATE_INVOICE",
                "field": "invoice_number",
                "message": f"Duplicate invoice number '{extraction.invoice_number}' also found {scope}.",
            })

    return issues


def run_validation_for_document(db: Session, doc: Document) -> Tuple[int, bool]:
    # Clear unresolved auto-generated issues before re-validating
    db.query(ValidationIssue).filter(ValidationIssue.document_id == doc.id).delete()
    total_issues = 0
    needs_review = False

    for ext in doc.extractions:
        ext_issues = validate_extraction(db, ext)
        ext.needs_review = len(ext_issues) > 0
        if ext.needs_review:
            needs_review = True
        for iss in ext_issues:
            db.add(
                ValidationIssue(
                    document_id=doc.id,
                    extraction_id=ext.id,
                    severity=iss["severity"],
                    code=iss["code"],
                    field=iss["field"],
                    message=iss["message"],
                )
            )
            total_issues += 1

    db.flush()
    return total_issues, needs_review


def cross_verify_documents(
    source_doc: Document, target_doc: Document, tolerance: float = 0.05
) -> CrossVerifyResponse:
    def map_by_invoice(doc: Document) -> Dict[str, ExtractionResult]:
        mapping: Dict[str, ExtractionResult] = {}
        for ext in doc.extractions:
            if ext.invoice_number:
                mapping[ext.invoice_number.strip().upper()] = ext
        return mapping

    src_map = map_by_invoice(source_doc)
    tgt_map = map_by_invoice(target_doc)
    all_keys = sorted(set(src_map.keys()) | set(tgt_map.keys()))

    discrepancies: List[CrossVerifyDiscrepancy] = []
    matched = 0
    mismatched = 0

    for inv_key in all_keys:
        s = src_map.get(inv_key)
        t = tgt_map.get(inv_key)
        if s and not t:
            mismatched += 1
            discrepancies.append(
                CrossVerifyDiscrepancy(
                    invoice_number=inv_key,
                    status="MISSING_IN_TARGET",
                    source_total=s.total,
                    source_supplier=s.supplier_name,
                    details=f"Invoice {inv_key} exists in {source_doc.filename} but is missing in {target_doc.filename}.",
                )
            )
        elif t and not s:
            mismatched += 1
            discrepancies.append(
                CrossVerifyDiscrepancy(
                    invoice_number=inv_key,
                    status="MISSING_IN_SOURCE",
                    target_total=t.total,
                    target_supplier=t.supplier_name,
                    details=f"Invoice {inv_key} exists in {target_doc.filename} but is missing in {source_doc.filename}.",
                )
            )
        else:
            s_tot = s.total if s.total is not None else 0.0
            t_tot = t.total if t.total is not None else 0.0
            if abs(s_tot - t_tot) > tolerance:
                mismatched += 1
                discrepancies.append(
                    CrossVerifyDiscrepancy(
                        invoice_number=inv_key,
                        status="AMOUNT_MISMATCH",
                        source_total=s.total,
                        target_total=t.total,
                        source_supplier=s.supplier_name,
                        target_supplier=t.supplier_name,
                        details=f"Total mismatch: {source_doc.filename}={s.total} vs {target_doc.filename}={t.total}.",
                    )
                )
            else:
                matched += 1
                discrepancies.append(
                    CrossVerifyDiscrepancy(
                        invoice_number=inv_key,
                        status="MATCH",
                        source_total=s.total,
                        target_total=t.total,
                        source_supplier=s.supplier_name,
                        target_supplier=t.supplier_name,
                        details="Invoice number and total match within tolerance.",
                    )
                )

    types = {source_doc.file_type, target_doc.file_type}
    if types == {"pdf"}:
        comp_type = "pdf_vs_pdf"
    elif "pdf" in types and ({"excel", "csv"} & types):
        comp_type = "pdf_vs_excel"
    else:
        comp_type = f"{source_doc.file_type}_vs_{target_doc.file_type}"

    return CrossVerifyResponse(
        source_filename=source_doc.filename,
        target_filename=target_doc.filename,
        comparison_type=comp_type,
        total_checked=len(all_keys),
        matched=matched,
        mismatched=mismatched,
        discrepancies=discrepancies,
    )
