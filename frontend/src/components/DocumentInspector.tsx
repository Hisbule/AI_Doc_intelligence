import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  downloadDocumentFile,
  fetchDocumentFileUrl,
  getDirectFileUrl,
  getDocumentDetail,
  getSpreadsheetPreview,
  openDocumentLocally,
  reprocessDocument,
  updateExtraction,
} from "../api";
import { DocumentDetail, ExtractionResult, LineItem, SpreadsheetPreview } from "../types";

interface Props {
  documentId: string;
  onClose: () => void;
  onUpdated: () => void;
}

export const DocumentInspector: React.FC<Props> = ({ documentId, onClose, onUpdated }) => {
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [form, setForm] = useState<Partial<ExtractionResult>>({});
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [activeTab, setActiveTab] = useState<"preview" | "text" | "history">("text");
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [sheetPreview, setSheetPreview] = useState<SpreadsheetPreview | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [openingFile, setOpeningFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setError(null);
      const d = await getDocumentDetail(documentId);
      setDetail(d);
      if (d.extractions[selectedIdx]) {
        setForm(d.extractions[selectedIdx]);
        setLineItems(d.extractions[selectedIdx].line_items || []);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load document");
    }
  };

  useEffect(() => {
    setSelectedIdx(0);
    setActiveSheetIdx(0);
    setSavedToast(null);
    setFileUrl(null);
    setSheetPreview(null);
    load();
  }, [documentId]);

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;
    if (detail && (detail.file_type === "pdf" || detail.file_type === "image")) {
      fetchDocumentFileUrl(detail.id)
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
          } else {
            revokedUrl = url;
            setFileUrl(url);
          }
        })
        .catch(() => {
          // ignore if original file preview cannot be loaded
        });
    } else if (detail && (detail.file_type === "excel" || detail.file_type === "csv")) {
      getSpreadsheetPreview(detail.id)
        .then((data) => {
          if (!cancelled) setSheetPreview(data);
        })
        .catch(() => {
          // ignore if preview fails
        });
    }
    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [detail?.id, detail?.file_type]);

  const handleOpenOriginal = async () => {
    if (!detail) return;
    if (detail.file_type === "excel" || detail.file_type === "csv") {
      setOpeningFile(true);
      setError(null);
      try {
        const res = await openDocumentLocally(detail.id);
        if (res.opened_locally) {
          setSavedToast(`Opened "${detail.filename}" directly in Microsoft Excel.`);
        } else {
          await downloadDocumentFile(detail.id, detail.filename);
        }
      } catch (err: any) {
        setError(err.message || "Could not open spreadsheet in Excel");
      } finally {
        setOpeningFile(false);
      }
      return;
    }
    const directUrl = getDirectFileUrl(detail.id);
    if (directUrl) {
      window.open(directUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setOpeningFile(true);
    setError(null);
    try {
      const url = await fetchDocumentFileUrl(detail.id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      setError(err.message || "Could not open original file");
    } finally {
      setOpeningFile(false);
    }
  };

  useEffect(() => {
    if (detail?.extractions[selectedIdx]) {
      setForm(detail.extractions[selectedIdx]);
      setLineItems(detail.extractions[selectedIdx].line_items || []);
    }
  }, [selectedIdx, detail]);

  const toNullableNumber = (val: any): number | null => {
    if (val === "" || val === null || val === undefined) return null;
    const n = Number(val);
    return Number.isNaN(n) ? null : n;
  };

  const handleSave = async () => {
    if (!detail || !detail.extractions[selectedIdx]) return;
    setSaving(true);
    setSavedToast(null);
    setError(null);
    try {
      const extId = detail.extractions[selectedIdx].id;
      await updateExtraction(detail.id, extId, {
        invoice_number: form.invoice_number || null,
        invoice_date: form.invoice_date || null,
        supplier_name: form.supplier_name || null,
        customer_name: form.customer_name || null,
        subtotal: toNullableNumber(form.subtotal),
        tax: toNullableNumber(form.tax),
        total: toNullableNumber(form.total),
        currency: form.currency || null,
        line_items: lineItems.map((it) => ({
          description: it.description || null,
          quantity: toNullableNumber(it.quantity),
          unit_price: toNullableNumber(it.unit_price),
          amount: toNullableNumber(it.amount),
        })),
      });
      await load();
      setSavedToast("Correction saved and validation rules re-evaluated.");
      onUpdated();
    } catch (err: any) {
      setError(err.message || "Failed to save correction");
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    if (!detail) return;
    setError(null);
    try {
      await reprocessDocument(detail.id);
      onUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to reprocess");
    }
  };

  const updateLineItem = (idx: number, field: keyof LineItem, val: string) => {
    setLineItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item)));
  };

  if (!detail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
        <div className="rounded-2xl bg-white p-6 shadow-2xl text-sm font-medium text-slate-600">
          {error ? <span className="text-red-600">{error}</span> : "Loading document workspace..."}
        </div>
      </div>
    );
  }

  const currentExt = detail.extractions[selectedIdx];
  const confPct = currentExt ? Math.round(currentExt.confidence_score * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-white/95 backdrop-blur px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{detail.filename}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                  detail.status === "completed"
                    ? "bg-emerald-100 text-emerald-800"
                    : detail.status === "needs_review"
                    ? "bg-amber-100 text-amber-800"
                    : detail.status === "failed"
                    ? "bg-red-100 text-red-800"
                    : "bg-indigo-100 text-indigo-800"
                }`}
              >
                {detail.status}
              </span>
              {currentExt?.is_manually_corrected && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  Manually Corrected
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span>Type: <strong className="uppercase">{detail.file_type}</strong></span>
              <span>Pages / Sheets: <strong>{detail.page_count}</strong></span>
              <span>Latency: <strong className="font-mono">{detail.processing_time_ms ?? 0} ms</strong></span>
              {currentExt && (
                <span className="flex items-center gap-1.5">
                  Confidence:
                  <span className="inline-block h-1.5 w-16 rounded-full bg-slate-200 overflow-hidden">
                    <span
                      className={`block h-full rounded-full ${
                        confPct >= 80 ? "bg-emerald-500" : confPct >= 50 ? "bg-amber-500" : "bg-red-500"
                      }`}
                      style={{ width: `${confPct}%` }}
                    />
                  </span>
                  <strong className="font-mono">{confPct}%</strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenOriginal}
              disabled={openingFile}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
              title={
                detail.file_type === "excel" || detail.file_type === "csv"
                  ? "Open directly in Microsoft Excel"
                  : "Open original file in browser viewer"
              }
            >
              {detail.file_type === "excel" || detail.file_type === "csv" ? (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" />
              )}
              {openingFile
                ? "Opening..."
                : detail.file_type === "pdf"
                ? "Open PDF"
                : detail.file_type === "image"
                ? "Open Image"
                : "Open in Excel"}
            </button>
            <button
              onClick={handleReprocess}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reprocess
            </button>
            <button
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {savedToast && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {savedToast}
            </div>
          )}

          {detail.error_message && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <div>
                <div className="font-semibold">Pipeline Failure</div>
                <p className="mt-0.5">{detail.error_message}</p>
              </div>
            </div>
          )}

          {detail.validation_issues.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5">
              <div className="flex items-center gap-2 font-semibold text-amber-900 text-xs mb-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Validation Flags ({detail.validation_issues.length}) — Manual Review Required
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {detail.validation_issues.map((iss) => (
                  <div
                    key={iss.id}
                    className="rounded-lg bg-white/80 border border-amber-200/70 px-2.5 py-1.5 text-xs text-amber-950"
                  >
                    <span className="font-mono text-[11px] font-bold text-amber-800">[{iss.code}]</span>{" "}
                    <span>{iss.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {detail.extractions.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Extracted Records:</span>
              {detail.extractions.map((e, i) => (
                <button
                  key={e.id}
                  onClick={() => setSelectedIdx(i)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    i === selectedIdx
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {e.source_location || `Record ${i + 1}`}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Structured Extraction Editor */}
            <div className="lg:col-span-7 space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Structured Invoice Fields</h3>
                {currentExt?.source_location && (
                  <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {currentExt.source_location}
                  </span>
                )}
              </div>

              {currentExt ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        ["invoice_number", "Invoice Number"],
                        ["invoice_date", "Invoice Date"],
                        ["supplier_name", "Supplier Name"],
                        ["customer_name", "Customer Name"],
                        ["subtotal", "Subtotal"],
                        ["tax", "Tax"],
                        ["total", "Total"],
                        ["currency", "Currency"],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {label}
                        </label>
                        <input
                          type={["subtotal", "tax", "total"].includes(key) ? "number" : "text"}
                          step="0.01"
                          value={(form as any)[key] ?? ""}
                          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Line Items Editor */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Line Items ({lineItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLineItems((prev) => [
                            ...prev,
                            { description: "", quantity: 1, unit_price: 0, amount: 0 },
                          ])
                        }
                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Item
                      </button>
                    </div>
                    {lineItems.length > 0 ? (
                      <div className="space-y-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5">
                        <div className="grid grid-cols-12 gap-1.5 text-[10px] font-semibold uppercase text-slate-400 px-1">
                          <span className="col-span-5">Description</span>
                          <span className="col-span-2">Qty</span>
                          <span className="col-span-2">Unit Price</span>
                          <span className="col-span-2">Amount</span>
                          <span className="col-span-1" />
                        </div>
                        {lineItems.map((item, idx) => (
                          <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                            <input
                              value={item.description ?? ""}
                              onChange={(e) => updateLineItem(idx, "description", e.target.value)}
                              placeholder="Description"
                              className="col-span-5 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              step="0.01"
                              value={item.quantity ?? ""}
                              onChange={(e) => updateLineItem(idx, "quantity", e.target.value)}
                              placeholder="Qty"
                              className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              step="0.01"
                              value={item.unit_price ?? ""}
                              onChange={(e) => updateLineItem(idx, "unit_price", e.target.value)}
                              placeholder="Price"
                              className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              step="0.01"
                              value={item.amount ?? ""}
                              onChange={(e) => updateLineItem(idx, "amount", e.target.value)}
                              placeholder="Amt"
                              className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                              title="Remove line item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-white py-3 text-center text-xs text-slate-400">
                        No line items extracted. Click "Add Item" to insert manually.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition"
                    >
                      <Save className="h-4 w-4" />
                      {saving ? "Saving..." : "Save Correction & Re-Validate"}
                    </button>
                    {detail.status === "completed" && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> All checks passed
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500">No structured extraction records available for this document.</p>
              )}
            </div>

            {/* Right: Original Preview, Raw Text & Audit History */}
            <div className="lg:col-span-5 flex flex-col space-y-3">
              <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs font-semibold w-fit">
                <button
                  onClick={() => setActiveTab("preview")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    activeTab === "preview"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {detail.file_type === "excel" || detail.file_type === "csv" ? (
                    <>
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Sheet Preview
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Original {detail.file_type === "pdf" ? "PDF" : "Image"}
                    </>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab("text")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    activeTab === "text" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" /> Raw Text / OCR
                </button>
                <button
                  onClick={() => setActiveTab("history")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    activeTab === "history" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" /> Audit Trail ({detail.history.length})
                </button>
              </div>

              {activeTab === "preview" ? (
                detail.file_type === "excel" || detail.file_type === "csv" ? (
                  <div className="h-[460px] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {sheetPreview && sheetPreview.sheets.length > 0 ? (
                      <>
                        {sheetPreview.sheets.length > 1 && (
                          <div className="flex flex-wrap gap-1 border-b bg-slate-50 px-3 py-2">
                            {sheetPreview.sheets.map((sh, sIdx) => (
                              <button
                                key={sh.name}
                                onClick={() => setActiveSheetIdx(sIdx)}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                  sIdx === activeSheetIdx
                                    ? "bg-emerald-600 text-white"
                                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                {sh.name}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="flex-1 overflow-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-700 border-b">
                              <tr>
                                {(sheetPreview.sheets[activeSheetIdx]?.columns || []).map((col, cIdx) => (
                                  <th key={cIdx} className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(sheetPreview.sheets[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-slate-50">
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap text-slate-700"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : (
                      <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                        Loading spreadsheet preview...
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="h-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center">
                    {fileUrl ? (
                      detail.file_type === "pdf" ? (
                        <iframe
                          src={fileUrl}
                          title={detail.filename}
                          className="h-full w-full border-0 bg-white"
                        />
                      ) : (
                        <img
                          src={fileUrl}
                          alt={detail.filename}
                          className="max-h-full max-w-full object-contain p-2"
                        />
                      )
                    ) : (
                      <span className="text-xs text-slate-500">Loading file preview...</span>
                    )}
                  </div>
                )
              ) : activeTab === "text" ? (
                <pre className="h-[460px] overflow-auto rounded-2xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap border border-slate-800">
                  {detail.extracted_text || "No text extracted."}
                </pre>
              ) : (
                <div className="h-[460px] overflow-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  {detail.history.map((h) => (
                    <div key={h.id} className="rounded-xl bg-white border border-slate-200/80 p-3 text-xs shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 uppercase tracking-wide text-[11px]">
                          {h.stage} ·{" "}
                          <span
                            className={
                              h.status === "failed"
                                ? "text-red-600"
                                : h.status === "completed"
                                ? "text-emerald-600"
                                : "text-indigo-600"
                            }
                          >
                            {h.status}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(h.created_at).toLocaleString()}
                        </span>
                      </div>
                      {h.details && <p className="text-slate-600 mt-1">{h.details}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
