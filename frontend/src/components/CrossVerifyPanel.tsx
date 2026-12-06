import React, { useState } from "react";
import { GitCompare } from "lucide-react";
import { crossVerify } from "../api";
import { CrossVerifyResponse, DocumentSummary } from "../types";

interface Props {
  documents: DocumentSummary[];
}

export const CrossVerifyPanel: React.FC<Props> = ({ documents }) => {
  const [srcId, setSrcId] = useState("");
  const [tgtId, setTgtId] = useState("");
  const [report, setReport] = useState<CrossVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runVerify = async () => {
    if (!srcId || !tgtId) return;
    setError(null);
    try {
      setReport(await crossVerify(srcId, tgtId));
    } catch (err: any) {
      setError(err.message || "Cross-verification failed");
    }
  };

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
      <h3 className="font-semibold text-slate-800 flex items-center gap-2">
        <GitCompare className="h-5 w-5 text-indigo-600" /> PDF-to-PDF & PDF-to-Excel Cross-Verification
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <select
          value={srcId}
          onChange={(e) => setSrcId(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          <option value="">Select Source Document</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.filename} ({d.file_type})
            </option>
          ))}
        </select>
        <select
          value={tgtId}
          onChange={(e) => setTgtId(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          <option value="">Select Target Document</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.filename} ({d.file_type})
            </option>
          ))}
        </select>
        <button
          onClick={runVerify}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Run Cross-Verification
        </button>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {report && (
        <div className="mt-4">
          <p className="text-sm text-slate-700 mb-2">
            Mode: <strong>{report.comparison_type}</strong> | Checked: {report.total_checked} | Matched:{" "}
            <span className="text-emerald-600 font-bold">{report.matched}</span> | Mismatched:{" "}
            <span className="text-red-600 font-bold">{report.mismatched}</span>
          </p>
          <table className="w-full text-left text-xs border">
            <thead className="bg-slate-100">
              <tr>
                <th className="p-2">Invoice #</th>
                <th className="p-2">Status</th>
                <th className="p-2">Source Total</th>
                <th className="p-2">Target Total</th>
                <th className="p-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {report.discrepancies.map((d) => (
                <tr key={d.invoice_number} className="border-t">
                  <td className="p-2 font-mono">{d.invoice_number}</td>
                  <td className="p-2 font-semibold">{d.status}</td>
                  <td className="p-2">{d.source_total ?? "-"}</td>
                  <td className="p-2">{d.target_total ?? "-"}</td>
                  <td className="p-2">{d.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
