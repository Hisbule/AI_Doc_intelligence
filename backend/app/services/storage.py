import hashlib
import os
import re
import uuid
from pathlib import Path
from app.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".xlsx", ".xls", ".csv"}


def detect_file_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return "pdf"
    if ext in {".jpg", ".jpeg", ".png", ".tif", ".tiff"}:
        return "image"
    if ext in {".xlsx", ".xls"}:
        return "excel"
    if ext == ".csv":
        return "csv"
    raise ValueError(f"Unsupported file extension: {ext}")


def sanitize_filename(filename: str) -> str:
    base = os.path.basename(filename)
    return re.sub(r"[^a-zA-Z0-9._-]", "_", base) or "upload.bin"


def save_uploaded_bytes(filename: str, data: bytes) -> tuple[str, str, int]:
    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    if len(data) == 0:
        raise ValueError("Uploaded file is empty.")
    if len(data) > max_bytes:
        raise ValueError(f"File exceeds maximum allowed size of {settings.MAX_FILE_SIZE_MB} MB.")

    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file extension: {ext}")

    file_hash = hashlib.sha256(data).hexdigest()
    unique_name = f"{uuid.uuid4().hex}_{safe_name}"
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    storage_path = os.path.abspath(os.path.join(settings.UPLOAD_DIR, unique_name))
    with open(storage_path, "wb") as f:
        f.write(data)
    return storage_path, file_hash, len(data)
