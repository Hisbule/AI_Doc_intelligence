import React, { useEffect, useState } from "react";
import { FileText, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { deleteDocument, listDocuments, reprocessFailedDocuments } from "./api";
import { DocumentSummary } from "./types";
import { UploadZone } from "./components/UploadZone";
import { DocumentInspector } from "./components/DocumentInspector";
import { SearchPanel } from "./components/SearchPanel";
import { CrossVerifyPanel } from "./components/CrossVerifyPanel";

export default function App() {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const refresh = async () => {
    try {
      setDocs(await listDocuments());
    } catch {
      // ignore during startup
    }
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, []);

  const badgeClass = (status: string) => {
    if (status === "completed") return "bg-emerald-100 text-emerald-800";
    if (status === "needs_review") return "bg-amber-100 text-amber-800";
    if (status === "failed") return "bg-red-100 text-red-800";
    return "bg-indigo-100 text-indigo-800";
  };

  const failedCount = docs.filter((d) => d.status === "failed").length;
  const filteredDocs = statusFilter === "all" ? docs : docs.filter((d) => d.status === statusFilter);

  const handleReprocessFailed = async () => {
    await reprocessFailedDocuments();
    refresh();
  };

  const handleDelete = async (id: string) => {
    await deleteDocument(id);
    if (selectedId === id) setSelectedId(null);
    refresh();
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-6 w-6 text-indigo-600" /> AI Document Intelligence System
            </h1>
            <p className="text-sm text-slate-500">
              Multi-format ingestion, OCR, structured extraction, validation, cross-verification & hybrid search
            </p>
          </div>
          <div className="flex items-center gap-2">
            {failedCount > 0 && (
              <button
                onClick={handleReprocessFailed}
                className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <RotateCcw className="h-4 w-4" /> Reprocess Failed ({failedCount})
              </button>
            )}
            <button
              onClick={refresh}
              className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-sm font-medium hover:bg-slate-100"
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>
        </header>

        <UploadZone onUploaded={refresh} />
        <SearchPanel onSelect={(id) => setSelectedId(id)} />

        <div className="rounded-xl bg-white shadow-sm border border-slate-200 overflow-hidden">
          <div className="border-b px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              Processed Documents ({filteredDocs.length})
            </span>
            <div className="flex gap-1.5 text-xs">
              {["all", "completed", "needs_review", "failed", "processing"].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-2.5 py-1 font-medium ${
                    statusFilter === st ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Filename</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Records</th>
                <th className="px-4 py-3">Issues</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredDocs.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{d.filename}</td>
                  <td className="px-4 py-3 uppercase text-xs">{d.file_type}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass(d.status)}`}>
                      {d.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">{Math.round(d.progress)}%</td>
                  <td className="px-4 py-3">{d.extraction_count}</td>
                  <td className="px-4 py-3 text-amber-700 font-semibold">{d.issue_count}</td>
                  <td className="px-4 py-3 flex items-center gap-3">
                    <button
                      onClick={() => setSelectedId(d.id)}
                      className="text-indigo-600 font-semibold hover:underline"
                    >
                      Inspect / Edit
                    </button>
                    <button
                      onClick={() => handleDelete(d.id)}
                      className="text-slate-400 hover:text-red-600"
                      title="Delete document"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredDocs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No documents found. Upload a PDF, image, Excel, or CSV above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <CrossVerifyPanel documents={docs} />

        {selectedId && (
          <DocumentInspector
            documentId={selectedId}
            onClose={() => setSelectedId(null)}
            onUpdated={refresh}
          />
        )}
      </div>
    </div>
  );
}
