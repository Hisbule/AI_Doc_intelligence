import {
  CrossVerifyResponse,
  DocumentDetail,
  DocumentSummary,
  ExtractionResult,
  SearchResultItem,
  SpreadsheetPreview,
} from "./types";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";
const API_KEY = import.meta.env.VITE_API_KEY || "";

function headers(isJson = true): HeadersInit {
  const h: Record<string, string> = {};
  if (isJson) h["Content-Type"] = "application/json";
  if (API_KEY) h["X-API-Key"] = API_KEY;
  return h;
}

export async function uploadFiles(files: FileList | File[]): Promise<DocumentSummary[]> {
  const form = new FormData();
  Array.from(files).forEach((f) => form.append("files", f));
  const res = await fetch(`${API_BASE}/documents/upload`, {
    method: "POST",
    headers: headers(false),
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  const res = await fetch(`${API_BASE}/documents`, { headers: headers(false) });
  if (!res.ok) throw new Error("Failed to fetch documents");
  return res.json();
}

export async function getDocumentDetail(id: string): Promise<DocumentDetail> {
  const res = await fetch(`${API_BASE}/documents/${id}`, { headers: headers(false) });
  if (!res.ok) throw new Error("Failed to fetch document detail");
  return res.json();
}

export function getDirectFileUrl(id: string): string | null {
  return API_KEY ? null : `${API_BASE}/documents/${id}/file`;
}

export async function fetchDocumentFileUrl(id: string): Promise<string> {
  const res = await fetch(`${API_BASE}/documents/${id}/file`, { headers: headers(false) });
  if (!res.ok) throw new Error("Failed to load original document file");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadDocumentFile(id: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE}/documents/${id}/file?download=true`, { headers: headers(false) });
  if (!res.ok) throw new Error("Failed to download original document");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function getSpreadsheetPreview(id: string): Promise<SpreadsheetPreview> {
  const res = await fetch(`${API_BASE}/documents/${id}/spreadsheet`, { headers: headers(false) });
  if (!res.ok) throw new Error("Failed to load spreadsheet preview");
  return res.json();
}

export async function openDocumentLocally(
  id: string
): Promise<{ opened_locally: boolean; filename: string }> {
  const res = await fetch(`${API_BASE}/documents/${id}/open-local`, {
    method: "POST",
    headers: headers(false),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateExtraction(
  docId: string,
  extId: string,
  payload: Partial<ExtractionResult>
): Promise<ExtractionResult> {
  const res = await fetch(`${API_BASE}/documents/${docId}/extractions/${extId}`, {
    method: "PATCH",
    headers: headers(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to save correction");
  return res.json();
}

export async function reprocessDocument(docId: string): Promise<DocumentSummary> {
  const res = await fetch(`${API_BASE}/documents/${docId}/reprocess`, {
    method: "POST",
    headers: headers(false),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function reprocessFailedDocuments(): Promise<DocumentSummary[]> {
  const res = await fetch(`${API_BASE}/documents/reprocess-failed`, {
    method: "POST",
    headers: headers(false),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteDocument(docId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/documents/${docId}`, {
    method: "DELETE",
    headers: headers(false),
  });
  if (!res.ok) throw new Error(await res.text());
}

export async function clearDocuments(): Promise<{ deleted_count: number }> {
  const res = await fetch(`${API_BASE}/documents`, {
    method: "DELETE",
    headers: headers(false),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export interface SearchFilters {
  query: string;
  mode: "hybrid" | "keyword" | "semantic";
  supplier?: string;
  status?: string;
  min_total?: number;
  max_total?: number;
}

export async function searchDocuments(filters: SearchFilters): Promise<SearchResultItem[]> {
  const res = await fetch(`${API_BASE}/search`, {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify({
      query: filters.query,
      mode: filters.mode,
      supplier: filters.supplier || undefined,
      status: filters.status || undefined,
      min_total: filters.min_total,
      max_total: filters.max_total,
      limit: 25,
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function crossVerify(
  sourceId: string,
  targetId: string
): Promise<CrossVerifyResponse> {
  const res = await fetch(`${API_BASE}/cross-verify`, {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify({ source_document_id: sourceId, target_document_id: targetId }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
