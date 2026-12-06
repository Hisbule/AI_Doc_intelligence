import io
import os
import tempfile
import fitz
import pandas as pd
import pytest
from PIL import Image, ImageDraw, ImageFont
from app.services.processor import process_document, CorruptedFileError


def _load_readable_font(size: int = 28):
    for candidate in (
        "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def _render_invoice_image(lines, width=900, height=320) -> Image.Image:
    img = Image.new("RGB", (width, height), color="white")
    draw = ImageDraw.Draw(img)
    font = _load_readable_font(28)
    y = 24
    for line in lines:
        draw.text((30, y), line, fill="black", font=font)
        y += 42
    return img


def test_csv_processing():
    with tempfile.NamedTemporaryFile(suffix=".csv", mode="w", delete=False) as f:
        f.write("invoice_number,invoice_date,supplier_name,customer_name,subtotal,tax,total,currency\n")
        f.write("INV-1001,2026-10-01,Acme Corp,Beta Ltd,100.00,15.00,115.00,USD\n")
        path = f.name
    try:
        res = process_document(path, "csv")
        assert res.page_count == 1
        assert len(res.chunks) == 1
        assert res.chunks[0].structured_row["invoice_number"] == "INV-1001"
    finally:
        os.unlink(path)


def test_excel_multisheet_processing():
    path = tempfile.mktemp(suffix=".xlsx")
    try:
        df1 = pd.DataFrame([{"invoice_number": "INV-2001", "total": 250.0, "currency": "USD"}])
        df2 = pd.DataFrame([{"invoice_number": "INV-2002", "total": 400.0, "currency": "EUR"}])
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            df1.to_excel(writer, sheet_name="Q1", index=False)
            df2.to_excel(writer, sheet_name="Q2", index=False)
        res = process_document(path, "excel")
        assert res.page_count == 2
        assert len(res.chunks) == 2
        assert "Q1" in res.chunks[0].source_location
        assert "Q2" in res.chunks[1].source_location
    finally:
        if os.path.exists(path):
            os.unlink(path)


def test_digital_multipage_pdf_processing():
    pdf_path = tempfile.mktemp(suffix=".pdf")
    try:
        doc = fitz.open()
        p1 = doc.new_page()
        p1.insert_text((72, 72), "TAX INVOICE\nInvoice Number: INV-PDF-01\nTotal: $100.00", fontsize=12)
        p2 = doc.new_page()
        p2.insert_text((72, 72), "COMMERCIAL INVOICE\nInvoice Number: INV-PDF-02\nTotal: $200.00", fontsize=12)
        doc.save(pdf_path)
        doc.close()

        res = process_document(pdf_path, "pdf")
        assert res.page_count == 2
        assert len(res.chunks) == 2
        assert "INV-PDF-01" in res.chunks[0].text
        assert "INV-PDF-02" in res.chunks[1].text
    finally:
        if os.path.exists(pdf_path):
            os.unlink(pdf_path)


def test_scanned_pdf_ocr_fallback():
    pdf_path = tempfile.mktemp(suffix=".pdf")
    try:
        img = _render_invoice_image(["TAX INVOICE", "Invoice Number: INV-SCAN-77", "Total: $320.00"])
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        doc = fitz.open()
        page = doc.new_page()
        page.insert_image(page.rect, stream=buf.getvalue())
        doc.save(pdf_path)
        doc.close()

        res = process_document(pdf_path, "pdf")
        assert res.page_count == 1
        assert "INV-SCAN-77" in res.full_text or "320" in res.full_text
    finally:
        if os.path.exists(pdf_path):
            os.unlink(pdf_path)


def test_image_ocr_and_multipage_tiff_and_corrupt():
    good_path = tempfile.mktemp(suffix=".png")
    tiff_path = tempfile.mktemp(suffix=".tiff")
    bad_path = tempfile.mktemp(suffix=".png")
    try:
        img1 = _render_invoice_image(["TAX INVOICE", "Invoice Number: INV-3001", "Total: $150.00"])
        img1.save(good_path)

        res = process_document(good_path, "image")
        assert res.page_count == 1
        assert len(res.chunks) == 1
        assert "INV-3001" in res.full_text

        img2 = _render_invoice_image(["Invoice Number: INV-3002", "Total: $250.00"])
        img1.save(tiff_path, save_all=True, append_images=[img2])
        tiff_res = process_document(tiff_path, "image")
        assert tiff_res.page_count == 2
        assert len(tiff_res.chunks) == 2

        with open(bad_path, "wb") as f:
            f.write(b"not-a-valid-png-file")
        with pytest.raises(CorruptedFileError):
            process_document(bad_path, "image")
    finally:
        for p in (good_path, tiff_path, bad_path):
            if os.path.exists(p):
                os.unlink(p)


def test_corrupted_pdf_and_empty_csv_raise():
    bad_pdf = tempfile.mktemp(suffix=".pdf")
    empty_csv = tempfile.mktemp(suffix=".csv")
    try:
        with open(bad_pdf, "wb") as f:
            f.write(b"corrupted pdf bytes")
        with pytest.raises(CorruptedFileError):
            process_document(bad_pdf, "pdf")

        with open(empty_csv, "w") as f:
            f.write("invoice_number,total\n")
        with pytest.raises(CorruptedFileError):
            process_document(empty_csv, "csv")
    finally:
        for p in (bad_pdf, empty_csv):
            if os.path.exists(p):
                os.unlink(p)
