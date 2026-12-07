import io
import subprocess
import sys
from fastapi.testclient import TestClient
from app.main import app
from app.config import settings
from app.database import init_db

init_db()
client = TestClient(app)


def test_health_and_end_to_end_csv_workflow():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    csv_bytes_1 = (
        b"invoice_number,invoice_date,supplier_name,customer_name,subtotal,tax,total,currency\n"
        b"INV-API-01,2026-11-10,Delta Supplies,Omega Co,100.00,15.00,120.00,USD\n"
    )
    csv_bytes_2 = (
        b"invoice_number,invoice_date,supplier_name,customer_name,subtotal,tax,total,currency\n"
        b"INV-API-01,2026-11-10,Delta Supplies,Omega Co,100.00,15.00,115.00,USD\n"
    )
    upload = client.post(
        "/api/v1/documents/upload",
        files=[
            ("files", ("invoices_1.csv", io.BytesIO(csv_bytes_1), "text/csv")),
            ("files", ("invoices_2.csv", io.BytesIO(csv_bytes_2), "text/csv")),
        ],
    )
    assert upload.status_code == 200
    assert len(upload.json()) == 2
    doc_id = upload.json()[0]["id"]
    doc2_id = upload.json()[1]["id"]

    # Status endpoint
    status_resp = client.get(f"/api/v1/documents/{doc_id}/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["progress"] == 100.0

    # Original file endpoint (inline preview & attachment download) + spreadsheet preview
    file_resp = client.get(f"/api/v1/documents/{doc_id}/file")
    assert file_resp.status_code == 200
    assert "inline" in file_resp.headers.get("content-disposition", "")

    dl_resp = client.get(f"/api/v1/documents/{doc_id}/file?download=true")
    assert dl_resp.status_code == 200
    assert "attachment" in dl_resp.headers.get("content-disposition", "")

    sheet_resp = client.get(f"/api/v1/documents/{doc_id}/spreadsheet")
    assert sheet_resp.status_code == 200
    assert len(sheet_resp.json()["sheets"]) == 1
    assert "invoice_number" in sheet_resp.json()["sheets"][0]["columns"]

    # Local desktop open endpoint (mocked Excel executable + subprocess.Popen)
    from app.api import routes as api_routes

    opened_cmds = []
    orig_platform = sys.platform
    sys.platform = "win32"
    orig_popen = subprocess.Popen
    orig_find_excel = api_routes._find_excel_executable
    api_routes._find_excel_executable = lambda: r"C:\Program Files\Microsoft Office\Root\Office16\EXCEL.EXE"
    subprocess.Popen = lambda cmd, **kwargs: opened_cmds.append(cmd)
    try:
        open_resp = client.post(f"/api/v1/documents/{doc_id}/open-local")
        assert open_resp.status_code == 200
        assert open_resp.json()["opened_locally"] is True
        assert len(opened_cmds) == 1
        assert "EXCEL.EXE" in opened_cmds[0][0]
    finally:
        sys.platform = orig_platform
        subprocess.Popen = orig_popen
        api_routes._find_excel_executable = orig_find_excel

    # Check detail (FastAPI TestClient executes BackgroundTasks synchronously)
    detail = client.get(f"/api/v1/documents/{doc_id}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["status"] == "needs_review"  # 100 + 15 != 120
    assert len(body["extractions"]) == 1
    assert len(body["history"]) >= 3
    ext_id = body["extractions"][0]["id"]

    # Manual correction fixes total to 115.00
    patch = client.patch(
        f"/api/v1/documents/{doc_id}/extractions/{ext_id}",
        json={"total": 115.0},
    )
    assert patch.status_code == 200
    assert patch.json()["total"] == 115.0
    assert patch.json()["is_manually_corrected"] is True

    # Cross-verify endpoint
    cv = client.post(
        "/api/v1/cross-verify",
        json={"source_document_id": doc_id, "target_document_id": doc2_id},
    )
    assert cv.status_code == 200
    assert cv.json()["matched"] == 1

    # Search hybrid + semantic concept query ("vendor" -> matches "supplier")
    search = client.post(
        "/api/v1/search",
        json={"query": "Delta Supplies", "mode": "hybrid", "min_total": 100.0},
    )
    assert search.status_code == 200
    assert any(item["document_id"] == doc_id for item in search.json())

    # Reprocess endpoint
    reproc = client.post(f"/api/v1/documents/{doc_id}/reprocess")
    assert reproc.status_code == 200


def test_failure_scenarios_and_api_key(monkeypatch):
    # Unsupported extension returns 400
    bad_ext = client.post(
        "/api/v1/documents/upload",
        files={"files": ("script.exe", io.BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    # Corrupted PDF results in 'failed' document status & can be reprocessed
    corrupt_upload = client.post(
        "/api/v1/documents/upload",
        files={"files": ("broken.pdf", io.BytesIO(b"NOT_A_PDF"), "application/pdf")},
    )
    assert corrupt_upload.status_code == 200
    broken_id = corrupt_upload.json()[0]["id"]
    broken_detail = client.get(f"/api/v1/documents/{broken_id}")
    assert broken_detail.status_code == 200
    assert broken_detail.json()["status"] == "failed"
    assert broken_detail.json()["error_message"]

    batch_reproc = client.post("/api/v1/documents/reprocess-failed")
    assert batch_reproc.status_code == 200
    assert any(d["id"] == broken_id for d in batch_reproc.json())

    # 404 on unknown document
    assert client.get("/api/v1/documents/nonexistent-id").status_code == 404

    # API key guard when API_KEY is configured
    monkeypatch.setattr(settings, "API_KEY", "secret-123")
    assert client.get("/api/v1/documents").status_code == 401
    assert client.get("/api/v1/documents", headers={"X-API-Key": "secret-123"}).status_code == 200

    # Delete single document cleanup
    del_resp = client.delete(f"/api/v1/documents/{broken_id}", headers={"X-API-Key": "secret-123"})
    assert del_resp.status_code == 200

    # Clear all remaining documents
    clear_resp = client.delete("/api/v1/documents", headers={"X-API-Key": "secret-123"})
    assert clear_resp.status_code == 200
    assert clear_resp.json()["deleted_count"] >= 1
    assert client.get("/api/v1/documents", headers={"X-API-Key": "secret-123"}).json() == []
