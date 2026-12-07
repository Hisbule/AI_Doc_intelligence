import React, { useState } from "react";
import { ArrowLeftRight, CheckCircle2, GitCompare, Loader2, XCircle } from "lucide-react";
import { crossVerify } from "../api";
import { CrossVerifyResponse, DocumentSummary } from "../types";

interface Props {
  documents: DocumentSummary[];
}

export const CrossVerifyPanel: React.FC<Props> = ({ documents }) => {
  const [srcId, setSrcId] = useState("");
  const [tgtId, setTgtId] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<CrossVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runVerify = async () => {
    if (!srcId || !tgtId) return;
    setLoading(true);
    setError(null);
    try {
      setReport(await crossVerify(srcId, tgtId));
    } catch (err: any) {
      setError(err.message || "Cross-verification failed");
    } finally {
      setLoading(false);
    }
  };

  const swapDocs = () => {
    setSrcId(tgtId);
    setTgtId(srcId);
  };

  const statusPill = (status: string) => {
    if (status === "MATCH") return "bg-emerald-100 text-emerald-800";
    if (status === "AMOUNT_MISMATCH") return "bg-red-100 text-red-800";
    return "bg-amber-100 text-amber-800";
  };

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200/90 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <GitCompare className="h-4 w-4 text-indigo-600" /> Automated Cross-Verification (PDF ↔ PDF / PDF ↔ Excel)
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Reconcile invoice numbers and financial totals between two uploaded documents or spreadsheets.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-11 gap-2.5 items-center">
        <select
          value={srcId}
          onChange={(e) => setSrcId(e.target.value)}
          className="md:col-span-4 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
        >
          <option value="">Select Source Document...</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.filename} ({d.file_type.toUpperCase()})
            </option>
          ))}
        </select>

        <div className="md:col-span-1 flex justify-center">
          <button
            type="button"
            onClick={swapDocs}
            className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600 transition"
            title="Swap source and target"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <select
          value={tgtId}
          onChange={(e) => setTgtId(e.target.value)}
          className="md:col-span-4 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
        >
          <option value="">Select Target Document...</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.filename} ({d.file_type.toUpperCase()})
            </option>
          ))}
        </select>

        <button
          onClick={runVerify}
          disabled={!srcId || !tgtId || loading}
          className="md:col-span-2 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
      )}

      {report && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
              <div className="text-[11px] font-semibold uppercase text-slate-400">Comparison Mode</div>
              <div className="text-sm font-bold text-slate-800 mt-0.5 font-mono">{report.comparison_type}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
              <div className="text-[11px] font-semibold uppercase text-slate-400">Invoices Checked</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">{report.total_checked}</div>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3">
              <div className="text-[11px] font-semibold uppercase text-emerald-700">Matched</div>
              <div className="text-lg font-bold text-emerald-700 mt-0.5 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> {report.matched}
              </div>
            </div>
            <div className="rounded-xl bg-red-50/70 border border-red-200/80 p-3">
              <div className="text-[11px] font-semibold uppercase text-red-700">Discrepancies</div>
              <div className="text-lg font-bold text-red-700 mt-0.5 flex items-center gap-1.5">
                <XCircle className="h-4 w-4" /> {report.mismatched}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Invoice #</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Source Total</th>
                  <th className="px-3 py-2.5">Target Total</th>
                  <th className="px-3 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.discrepancies.map((d) => (
                  <tr key={d.invoice_number} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">{d.invoice_number}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusPill(d.status)}`}>
                        {d.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{d.source_total ?? "—"}</td>
                    <td className="px-3 py-2.5 font-mono">{d.target_total ?? "—"}</td>
                    <td className="px-3 py-2.5 text-slate-600">{d.details}</td>
                  </tr>
                ))}
                {report.discrepancies.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                      No invoice numbers found to compare across the selected documents.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
