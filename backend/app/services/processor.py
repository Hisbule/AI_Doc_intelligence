import io
import os
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional
import pandas as pd

try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None

try:
    import cv2
    import numpy as np
except ImportError:
    cv2 = None
    np = None

try:
    from PIL import Image, ImageOps, ImageSequence
except ImportError:
    Image = None
    ImageOps = None
    ImageSequence = None

try:
    import pytesseract
except ImportError:
    pytesseract = None

try:
    from rapidocr_onnxruntime import RapidOCR
except ImportError:
    RapidOCR = None

_rapid_ocr_engine = None


def _get_rapid_ocr():
    global _rapid_ocr_engine
    if _rapid_ocr_engine is None and RapidOCR is not None:
        _rapid_ocr_engine = RapidOCR()
    return _rapid_ocr_engine


class CorruptedFileError(Exception):
    pass


@dataclass
class ProcessedChunk:
    chunk_index: int
    source_location: str
    text: str
    structured_row: Optional[Dict[str, Any]] = None


@dataclass
class ProcessedDocument:
    full_text: str
    page_count: int
    chunks: List[ProcessedChunk] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)


INVOICE_BOUNDARY_RE = re.compile(
    r"(?:^|\n)\s*(?:TAX\s+INVOICE|COMMERCIAL\s+INVOICE|INVOICE\s*(?:#|NO\.?|NUMBER)\s*[:#]?\s*[A-Z0-9-]+)",
    re.IGNORECASE,
)


def _preprocess_pil_image_for_ocr(pil_img):
    if Image is None:
        raise RuntimeError("Pillow is required for image processing.")
    rgb_img = pil_img.convert("RGB")

    if cv2 is not None and np is not None:
        arr = np.array(rgb_img)
        gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
        # Upscale small/low-res scans for better OCR accuracy
        h, w = gray.shape
        if w < 1200:
            scale = 1200 / max(w, 1)
            gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        # Denoise + adaptive threshold for poor lighting/contrast
        denoised = cv2.fastNlMeansDenoising(gray, h=10)
        thresh = cv2.adaptiveThreshold(
            denoised, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 11
        )
        return Image.fromarray(thresh), rgb_img
    return ImageOps.grayscale(rgb_img), rgb_img


def _reconstruct_ocr_lines(ocr_results) -> str:
    """Sort RapidOCR [box, text, score] items top-to-bottom and left-to-right into lines."""
    if not ocr_results:
        return ""
    items = []
    for entry in ocr_results:
        box, text, *_ = entry
        if not text or not str(text).strip():
            continue
        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        y_center = sum(ys) / len(ys)
        y_height = max(ys) - min(ys)
        x_left = min(xs)
        items.append((y_center, x_left, max(y_height, 10.0), str(text).strip()))

    items.sort(key=lambda it: (it[0], it[1]))
    lines: List[List[tuple]] = []
    for item in items:
        y_c, x_l, h, txt = item
        if lines:
            prev_y = sum(i[0] for i in lines[-1]) / len(lines[-1])
            avg_h = sum(i[2] for i in lines[-1]) / len(lines[-1])
            if abs(y_c - prev_y) <= max(10.0, avg_h * 0.6):
                lines[-1].append(item)
                continue
        lines.append([item])

    output_lines = []
    for line in lines:
        line.sort(key=lambda it: it[1])
        output_lines.append("  ".join(it[3] for it in line))
    return "\n".join(output_lines).strip()


def _run_ocr_on_pil_image(pil_img) -> str:
    processed_img, rgb_img = _preprocess_pil_image_for_ocr(pil_img)
    if pytesseract is not None:
        try:
            text = pytesseract.image_to_string(processed_img, config="--oem 3 --psm 6").strip()
            if text:
                return text
        except Exception:
            pass

    # Fallback to RapidOCR (ONNX) when Tesseract binary is unavailable or returns empty
    engine = _get_rapid_ocr()
    if engine is not None and np is not None:
        try:
            # Try on RGB first (often cleaner for neural text detectors), then preprocessed image
            for candidate in (rgb_img, processed_img.convert("RGB")):
                res, _ = engine(np.array(candidate))
                reconstructed = _reconstruct_ocr_lines(res)
                if reconstructed:
                    return reconstructed
        except Exception:
            pass
    return ""


def _run_ocr_on_image_bytes(img_bytes: bytes) -> str:
    if Image is None:
        raise RuntimeError("Pillow is required for image processing.")
    try:
        pil_img = Image.open(io.BytesIO(img_bytes))
        pil_img.verify()
        pil_img = Image.open(io.BytesIO(img_bytes))
        pil_img.load()
    except Exception as exc:
        raise CorruptedFileError(f"Corrupted or unreadable image file: {exc}") from exc
    return _run_ocr_on_pil_image(pil_img)


def process_image_file(file_path: str) -> ProcessedDocument:
    if Image is None:
        raise RuntimeError("Pillow is required for image processing.")
    try:
        with open(file_path, "rb") as f:
            raw = f.read()
        verify_img = Image.open(io.BytesIO(raw))
        verify_img.verify()
        pil_img = Image.open(io.BytesIO(raw))
    except Exception as exc:
        raise CorruptedFileError(f"Corrupted or unreadable image file: {exc}") from exc

    frames = list(ImageSequence.Iterator(pil_img)) if ImageSequence is not None else [pil_img]
    chunks: List[ProcessedChunk] = []
    texts: List[str] = []
    warnings: List[str] = []

    for idx, frame in enumerate(frames):
        frame_copy = frame.copy()
        text = _run_ocr_on_pil_image(frame_copy)
        loc = f"Image Page {idx + 1}" if len(frames) > 1 else "Image 1"
        if not text:
            warnings.append(f"{loc}: OCR returned empty text (image may be blank or unreadable).")
        texts.append(f"--- {loc} ---\n{text}" if len(frames) > 1 else text)
        chunks.append(ProcessedChunk(chunk_index=idx, source_location=loc, text=text))

    return ProcessedDocument(
        full_text="\n\n".join(texts).strip(),
        page_count=max(len(frames), 1),
        chunks=chunks,
        warnings=warnings,
    )


def process_pdf_file(
    file_path: str, progress_cb: Optional[Callable[[float], None]] = None
) -> ProcessedDocument:
    if fitz is None:
        # Lightweight fallback if PyMuPDF is not installed in a minimal test environment
        with open(file_path, "rb") as f:
            raw = f.read()
        if not raw.startswith(b"%PDF"):
            raise CorruptedFileError("Invalid PDF header.")
        decoded = raw.decode("latin-1", errors="ignore")
        return ProcessedDocument(
            full_text=decoded[:10000],
            page_count=1,
            chunks=[ProcessedChunk(chunk_index=0, source_location="Page 1", text=decoded[:10000])],
            warnings=["PyMuPDF not installed; used fallback PDF parser."],
        )

    try:
        doc = fitz.open(file_path)
    except Exception as exc:
        raise CorruptedFileError(f"Corrupted or unreadable PDF: {exc}") from exc

    page_count = len(doc)
    if page_count == 0:
        doc.close()
        raise CorruptedFileError("PDF contains 0 pages.")

    chunks: List[ProcessedChunk] = []
    all_texts: List[str] = []
    warnings: List[str] = []

    current_pages: List[int] = []
    current_buf: List[str] = []

    try:
        # Stream page-by-page so 1,000+ page PDFs stay low-memory
        for idx in range(page_count):
            page = doc.load_page(idx)
            page_text = (page.get_text("text") or "").strip()

            # Fallback to OCR if page is scanned / image-only
            if len(page_text) < 25:
                pix = page.get_pixmap(dpi=200)
                ocr_text = _run_ocr_on_image_bytes(pix.tobytes("png"))
                if ocr_text:
                    page_text = ocr_text
                else:
                    warnings.append(f"Page {idx + 1}: minimal text extracted.")

            all_texts.append(f"--- Page {idx + 1} ---\n{page_text}")

            # Split multi-invoice PDFs when a new invoice header appears on a subsequent page
            is_new_invoice = bool(current_buf and INVOICE_BOUNDARY_RE.search(page_text))
            if is_new_invoice or len(current_pages) >= 5:
                loc = (
                    f"Page {current_pages[0]}"
                    if len(current_pages) == 1
                    else f"Pages {current_pages[0]}-{current_pages[-1]}"
                )
                chunks.append(
                    ProcessedChunk(
                        chunk_index=len(chunks),
                        source_location=loc,
                        text="\n".join(current_buf),
                    )
                )
                current_pages = []
                current_buf = []

            current_pages.append(idx + 1)
            current_buf.append(page_text)

            if progress_cb and (idx % max(1, page_count // 20) == 0 or idx == page_count - 1):
                progress_cb(round(((idx + 1) / page_count) * 50.0, 2))

        if current_buf:
            loc = (
                f"Page {current_pages[0]}"
                if len(current_pages) == 1
                else f"Pages {current_pages[0]}-{current_pages[-1]}"
            )
            chunks.append(
                ProcessedChunk(
                    chunk_index=len(chunks),
                    source_location=loc,
                    text="\n".join(current_buf),
                )
            )
    finally:
        doc.close()

    return ProcessedDocument(
        full_text="\n\n".join(all_texts),
        page_count=page_count,
        chunks=chunks,
        warnings=warnings,
    )


def _normalize_row_dict(row: Dict[str, Any]) -> Dict[str, Any]:
    normalized: Dict[str, Any] = {}
    for k, v in row.items():
        if pd.isna(v):
            continue
        key = str(k).strip().lower().replace(" ", "_")
        normalized[key] = v.item() if hasattr(v, "item") else v
    return normalized


def process_spreadsheet_file(file_path: str, file_type: str) -> ProcessedDocument:
    chunks: List[ProcessedChunk] = []
    text_lines: List[str] = []
    warnings: List[str] = []

    try:
        if file_type == "csv":
            try:
                sheets = {"CSV": pd.read_csv(file_path, encoding="utf-8-sig")}
            except UnicodeDecodeError:
                sheets = {"CSV": pd.read_csv(file_path, encoding="latin-1")}
        else:
            sheets = pd.read_excel(file_path, sheet_name=None)
    except Exception as exc:
        raise CorruptedFileError(f"Corrupted or unreadable spreadsheet: {exc}") from exc

    total_sheets = max(len(sheets), 1)
    for sheet_name, df in sheets.items():
        if df is None or df.empty:
            warnings.append(f"Sheet '{sheet_name}' is empty.")
            continue
        df = df.dropna(how="all")
        for row_idx, row in df.iterrows():
            row_dict = _normalize_row_dict(row.to_dict())
            if not row_dict:
                continue
            row_text = "; ".join(f"{k}: {v}" for k, v in row_dict.items())
            text_lines.append(f"[{sheet_name} Row {int(row_idx) + 2}] {row_text}")
            chunks.append(
                ProcessedChunk(
                    chunk_index=len(chunks),
                    source_location=f"{sheet_name} Row {int(row_idx) + 2}",
                    text=row_text,
                    structured_row=row_dict,
                )
            )

    if not chunks:
        raise CorruptedFileError("Spreadsheet contains no parseable data rows.")

    return ProcessedDocument(
        full_text="\n".join(text_lines),
        page_count=total_sheets,
        chunks=chunks,
        warnings=warnings,
    )


def process_document(
    file_path: str, file_type: str, progress_cb: Optional[Callable[[float], None]] = None
) -> ProcessedDocument:
    if not os.path.exists(file_path):
        raise CorruptedFileError("Stored file not found.")
    if file_type == "pdf":
        return process_pdf_file(file_path, progress_cb=progress_cb)
    if file_type == "image":
        res = process_image_file(file_path)
        if progress_cb:
            progress_cb(50.0)
        return res
    if file_type in {"excel", "csv"}:
        res = process_spreadsheet_file(file_path, file_type)
        if progress_cb:
            progress_cb(50.0)
        return res
    raise ValueError(f"Unsupported file type: {file_type}")
