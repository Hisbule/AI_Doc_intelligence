import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";
import { getDocumentDetail, reprocessDocument, updateExtraction } from "../api";
import { DocumentDetail, ExtractionResult, LineItem } from "../types";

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
  const [activeTab, setActiveTab] = useState<"text" | "history">("text");
  const [saving, setSaving] = useState(false);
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
    load();
  }, [documentId]);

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
    setLineItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: field === "description" ? val : val } : item))
    );
  };

  if (!detail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="rounded-xl bg-white p-6 shadow-xl text-sm">
          {error ? <span className="text-red-600">{error}</span> : "Loading document..."}
        </div>
      </div>
    );
  }

  const currentExt = detail.extractions[selectedIdx];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-800">{detail.filename}</h2>
            <p className="text-xs text-slate-500">
              Status: <strong>{detail.status}</strong> | Pages/Sheets: {detail.page_count} | Time:{" "}
              {detail.processing_time_ms ?? 0} ms
              {currentExt && (
                <>
                  {" "}
                  | Confidence: <strong>{Math.round(currentExt.confidence_score * 100)}%</strong>
                  {currentExt.is_manually_corrected && " | Manually Corrected"}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReprocess}
              className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reprocess
            </button>
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        {detail.error_message && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <strong>Processing Error:</strong> {detail.error_message}
          </div>
        )}

        {detail.validation_issues.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <div className="flex items-center gap-2 font-semibold text-amber-800 text-sm mb-1">
              <AlertTriangle className="h-4 w-4" /> Validation Flags ({detail.validation_issues.length})
            </div>
            <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
              {detail.validation_issues.map((iss) => (
                <li key={iss.id}>
                  <span className="font-mono font-semibold">[{iss.code}]</span> ({iss.severity}) {iss.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {detail.extractions.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {detail.extractions.map((e, i) => (
              <button
                key={e.id}
                onClick={() => setSelectedIdx(i)}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  i === selectedIdx ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {e.source_location || `Record ${i + 1}`}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-700">Extracted Fields (Editable)</h3>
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
                      <label className="block text-xs font-medium text-slate-600">{label}</label>
                      <input
                        type={["subtotal", "tax", "total"].includes(key) ? "number" : "text"}
                        step="0.01"
                        value={(form as any)[key] ?? ""}
                        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2">
                  <div className="flex items-center justify-between mb-1.5">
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
                      className="flex items-center gap-1 text-xs text-indigo-600 font-medium hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Item
                    </button>
                  </div>
                  {lineItems.length > 0 && (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto border rounded-lg p-2 bg-slate-50">
                      {lineItems.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            value={item.description ?? ""}
                            onChange={(e) => updateLineItem(idx, "description", e.target.value)}
                            placeholder="Description"
                            className="col-span-5 rounded border px-2 py-1 text-xs bg-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={item.quantity ?? ""}
                            onChange={(e) => updateLineItem(idx, "quantity", e.target.value)}
                            placeholder="Qty"
                            className="col-span-2 rounded border px-2 py-1 text-xs bg-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={item.unit_price ?? ""}
                            onChange={(e) => updateLineItem(idx, "unit_price", e.target.value)}
                            placeholder="Price"
                            className="col-span-2 rounded border px-2 py-1 text-xs bg-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={item.amount ?? ""}
                            onChange={(e) => updateLineItem(idx, "amount", e.target.value)}
                            placeholder="Amt"
                            className="col-span-2 rounded border px-2 py-1 text-xs bg-white"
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
                  )}
                </div>

                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Correction & Re-Validate"}
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-500">No structured extraction records available for this document.</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex gap-2 border-b pb-2">
              <button
                onClick={() => setActiveTab("text")}
                className={`text-xs font-semibold px-3 py-1 rounded-lg ${
                  activeTab === "text" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                Raw Extracted Text
              </button>
              <button
                onClick={() => setActiveTab("history")}
                className={`text-xs font-semibold px-3 py-1 rounded-lg ${
                  activeTab === "history" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                Processing History ({detail.history.length})
              </button>
            </div>

            {activeTab === "text" ? (
              <pre className="h-96 overflow-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100 whitespace-pre-wrap">
                {detail.extracted_text || "No text extracted."}
              </pre>
            ) : (
              <div className="h-96 overflow-auto rounded-xl border p-3 space-y-2 bg-slate-50">
                {detail.history.map((h) => (
                  <div key={h.id} className="rounded-lg bg-white border p-2 text-xs">
                    <div className="flex justify-between font-semibold text-slate-700">
                      <span>
                        {h.stage} — {h.status}
                      </span>
                      <span className="text-slate-400 font-normal">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                    </div>
                    {h.details && <p className="text-slate-600 mt-0.5">{h.details}</p>}
                  </div>
                ))}
              </div>
            )}

            {detail.status === "completed" && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> All validation checks passed.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
