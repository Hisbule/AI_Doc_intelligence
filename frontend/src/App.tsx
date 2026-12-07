import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { clearDocuments, deleteDocument, listDocuments, reprocessFailedDocuments } from "./api";
import { DocumentSummary } from "./types";
import { UploadZone } from "./components/UploadZone";
import { DocumentInspector } from "./components/DocumentInspector";
import { SearchPanel } from "./components/SearchPanel";
import { CrossVerifyPanel } from "./components/CrossVerifyPanel";

type ActiveView = "workspace" | "search" | "cross-verify";

export default function App() {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [activeView, setActiveView] = useState<ActiveView>("workspace");
  const [refreshing, setRefreshing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      setDocs(await listDocuments());
    } catch {
      // ignore during startup
    } finally {
      setTimeout(() => setRefreshing(false), 250);
    }
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, []);

  const badgeClass = (status: string) => {
    if (status === "completed") return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20";
    if (status === "needs_review") return "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20";
    if (status === "failed") return "bg-red-50 text-red-700 ring-1 ring-red-600/20";
    return "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20";
  };

  const dotClass = (status: string) => {
    if (status === "completed") return "bg-emerald-500";
    if (status === "needs_review") return "bg-amber-500";
    if (status === "failed") return "bg-red-500";
    return "bg-indigo-500 animate-pulse";
  };

  const fileIcon = (fileType: string) => {
    if (fileType === "image") return <ImageIcon className="h-4 w-4 text-purple-600" />;
    if (fileType === "excel" || fileType === "csv")
      return <FileSpreadsheet className="h-4 w-4 text-emerald-600" />;
    return <FileText className="h-4 w-4 text-indigo-600" />;
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const completedCount = docs.filter((d) => d.status === "completed").length;
  const reviewCount = docs.filter((d) => d.status === "needs_review").length;
  const failedCount = docs.filter((d) => d.status === "failed").length;
  const totalIssues = docs.reduce((acc, d) => acc + d.issue_count, 0);
  const totalRecords = docs.reduce((acc, d) => acc + d.extraction_count, 0);
  const timedDocs = docs.filter((d) => d.processing_time_ms != null);
  const avgLatency = timedDocs.length
    ? Math.round(timedDocs.reduce((a, d) => a + (d.processing_time_ms || 0), 0) / timedDocs.length)
    : 0;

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

  const handleClearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    await clearDocuments();
    setConfirmClear(false);
    setSelectedId(null);
    refresh();
  };

  const navItems: { id: ActiveView; label: string; shortLabel: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "workspace", label: "Documents & Queue", shortLabel: "Docs", icon: <LayoutDashboard className="h-5 w-5" />, badge: docs.length },
    { id: "search", label: "Hybrid Search", shortLabel: "Search", icon: <Search className="h-5 w-5" /> },
    { id: "cross-verify", label: "Cross-Verification", shortLabel: "Verify", icon: <GitCompare className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-100/70 flex flex-col lg:flex-row">
      {/* Compact Floating Vertical Left Navbar */}
      <aside className="mx-4 mt-4 lg:mt-6 lg:ml-5 lg:mr-0 lg:w-[72px] lg:self-start lg:sticky lg:top-6 shrink-0 rounded-2xl bg-slate-950 text-slate-200 flex lg:flex-col items-center justify-between gap-4 px-4 py-3 lg:px-2 lg:py-4 shadow-xl shadow-slate-900/15 border border-slate-800/90">
        <div className="flex lg:flex-col items-center gap-3 lg:gap-4 w-full">
          {/* Clean Brand Monogram */}
          <div
            title="DocIntel — Financial Document Intelligence"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-xs font-bold tracking-tight text-white shadow-md shadow-indigo-950/50"
          >
            DI
          </div>

          <nav className="flex lg:flex-col items-center gap-1 lg:w-full overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                title={item.label}
                className={`relative flex lg:flex-col items-center justify-center gap-1.5 lg:gap-0.5 rounded-xl px-3 py-2 lg:px-1 lg:py-2 lg:w-14 text-[10px] font-medium whitespace-nowrap transition ${
                  activeView === item.id
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
                }`}
              >
                {item.icon}
                <span>{item.shortLabel}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`lg:absolute lg:top-1 lg:right-1 rounded-full px-1.5 text-[9px] font-bold leading-4 ${
                      activeView === item.id ? "bg-white text-indigo-700" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col items-center gap-2 pt-3 border-t border-slate-800/80 w-full">
          <div
            title={`Pipeline Online · ${totalRecords} records · ${avgLatency} ms avg`}
            className="flex items-center gap-1 text-[10px] text-slate-400"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/20" />
            <span>Live</span>
          </div>
          <a
            href="http://localhost:8000/docs"
            target="_blank"
            rel="noreferrer"
            title="REST API Swagger Docs"
            className="flex flex-col items-center justify-center gap-0.5 rounded-xl w-14 py-1.5 text-[10px] font-medium text-slate-400 hover:bg-slate-900 hover:text-white transition"
          >
            <Code2 className="h-4 w-4" />
            <span>API</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Application Header */}
        <header className="sticky top-4 z-20 mx-4 lg:mx-6 mt-4 lg:mt-5 rounded-2xl border border-slate-200/80 bg-white/90 backdrop-blur px-6 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {activeView === "workspace"
                ? "Document Processing Workspace"
                : activeView === "search"
                ? "Keyword & Semantic Search"
                : "Cross-Document Reconciliation"}
            </h1>
            <p className="text-xs text-slate-500">
              Automated multi-format ingestion, OCR, structured extraction, financial validation & audit
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Auto-sync 4s
            </span>
            {failedCount > 0 && (
              <button
                onClick={handleReprocessFailed}
                className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reprocess Failed ({failedCount})
              </button>
            )}
            <button
              onClick={refresh}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-indigo-600" : ""}`} />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
          {activeView === "workspace" && (
            <>
              {/* KPI Metrics Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200/90">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Total Documents</span>
                    <Layers className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">{docs.length}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{totalRecords} extracted invoice records</div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200/90">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Verified & Clean</span>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-emerald-700">{completedCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">Passed all validation rules</div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200/90">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Needs Review</span>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-amber-600">{reviewCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{totalIssues} flagged validation issues</div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200/90">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Failed Jobs</span>
                    <XCircle className="h-4 w-4 text-red-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-red-600">{failedCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Avg pipeline time: {avgLatency} ms
                  </div>
                </div>
              </div>

              <UploadZone onUploaded={refresh} />

              {/* Documents Table */}
              <div className="rounded-2xl bg-white shadow-sm border border-slate-200/90 overflow-hidden">
                <div className="border-b border-slate-200/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      Document Queue
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                      {filteredDocs.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(["all", "completed", "needs_review", "failed", "processing"] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-xl px-3 py-1 font-medium transition ${
                          statusFilter === st
                            ? "bg-slate-900 text-white shadow-sm"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    {docs.length > 0 && (
                      <button
                        onClick={handleClearAll}
                        className={`ml-1 flex items-center gap-1 rounded-xl px-3 py-1 font-semibold transition ${
                          confirmClear
                            ? "bg-red-600 text-white shadow-sm"
                            : "border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        }`}
                        title="Clear all processed documents to start fresh"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {confirmClear ? "Confirm Clear?" : "Clear Queue"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                      <tr>
                        <th className="px-5 py-3">Document</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Progress</th>
                        <th className="px-4 py-3">Records</th>
                        <th className="px-4 py-3">Flags</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDocs.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/80 transition">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                {fileIcon(d.file_type)}
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900">{d.filename}</div>
                                <div className="text-[11px] text-slate-400">
                                  <span className="uppercase font-medium">{d.file_type}</span> ·{" "}
                                  {formatBytes(d.file_size_bytes)} · {d.page_count}{" "}
                                  {d.file_type === "excel" ? "sheet(s)" : "page(s)"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass(
                                d.status
                              )}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${dotClass(d.status)}`} />
                              {d.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2 w-28">
                              <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    d.status === "failed"
                                      ? "bg-red-500"
                                      : d.status === "needs_review"
                                      ? "bg-amber-500"
                                      : "bg-indigo-600"
                                  }`}
                                  style={{ width: `${Math.round(d.progress)}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs text-slate-600">
                                {Math.round(d.progress)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                            {d.extraction_count}
                          </td>
                          <td className="px-4 py-3.5">
                            {d.issue_count > 0 ? (
                              <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                {d.issue_count}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                            {d.processing_time_ms != null ? `${Math.round(d.processing_time_ms)} ms` : "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => setSelectedId(d.id)}
                                className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                              >
                                Inspect / Edit
                              </button>
                              <button
                                onClick={() => handleDelete(d.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                                title="Delete document"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredDocs.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                            No documents in this view. Upload a PDF, image, Excel, or CSV file above to start.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {activeView === "search" && <SearchPanel onSelect={(id) => setSelectedId(id)} />}

          {activeView === "cross-verify" && <CrossVerifyPanel documents={docs} />}
        </main>
      </div>

      {selectedId && (
        <DocumentInspector
          documentId={selectedId}
          onClose={() => setSelectedId(null)}
          onUpdated={refresh}
        />
      )}
    </div>
  );
}
