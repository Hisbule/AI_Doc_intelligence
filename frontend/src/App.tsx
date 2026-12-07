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
  Loader2,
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

const NAV_BUTTON_HEIGHT = 60; // px
const NAV_BUTTON_GAP = 8; // px

export default function App() {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [activeView, setActiveView] = useState<ActiveView>("workspace");
  const [refreshing, setRefreshing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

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
    showToast("Failed jobs re-queued for processing.");
    refresh();
  };

  const handleDelete = async (id: string) => {
    await deleteDocument(id);
    if (selectedId === id) setSelectedId(null);
    refresh();
  };

  const handleResetWorkspace = async () => {
    setResetting(true);
    try {
      await clearDocuments();
      setDocs([]);
      setSelectedId(null);
      setStatusFilter("all");
      setResetTick((t) => t + 1);
      showToast("Workspace reset — all documents cleared for new uploads.");
    } finally {
      setResetting(false);
    }
  };

  const navItems: { id: ActiveView; label: string; shortLabel: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "workspace", label: "Documents & Queue", shortLabel: "Docs", icon: <LayoutDashboard className="h-[18px] w-[18px]" />, badge: docs.length },
    { id: "search", label: "Hybrid Search", shortLabel: "Search", icon: <Search className="h-[18px] w-[18px]" /> },
    { id: "cross-verify", label: "Cross-Verification", shortLabel: "Verify", icon: <GitCompare className="h-[18px] w-[18px]" /> },
  ];

  const activeNavIdx = Math.max(0, navItems.findIndex((item) => item.id === activeView));

  return (
    <div className="min-h-screen bg-slate-100/80 flex flex-col lg:flex-row">
      {/* Slim Centered Floating Vertical Left Navbar */}
      <div className="px-4 pt-4 lg:p-0 lg:pl-4 lg:sticky lg:top-0 lg:h-screen lg:flex lg:items-center shrink-0 z-30">
        <aside className="w-full lg:w-[80px] rounded-2xl bg-white/95 backdrop-blur-md text-slate-700 flex lg:flex-col items-center justify-between gap-2.5 px-3 py-2.5 lg:px-2 lg:py-3.5 shadow-lg shadow-slate-900/5 border border-slate-200/90">
          {/* Clean Brand Monogram */}
          <div
            title="DocIntel — Financial Document Intelligence"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold tracking-tight text-white shadow-sm"
          >
            DI
          </div>

          {/* Navigation Buttons with Smooth Sliding Active Pill */}
          <nav className="relative flex lg:flex-col items-center gap-2 lg:w-full">
            {/* Sliding Indicator (Desktop vertical) */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute left-0 right-0 rounded-xl bg-indigo-600 shadow-md shadow-indigo-600/25 transition-transform duration-300 ease-out pointer-events-none"
              style={{
                height: `${NAV_BUTTON_HEIGHT}px`,
                transform: `translateY(${activeNavIdx * (NAV_BUTTON_HEIGHT + NAV_BUTTON_GAP)}px)`,
              }}
            />

            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  title={item.label}
                  style={{ height: `${NAV_BUTTON_HEIGHT}px` }}
                  className={`relative z-10 flex lg:flex-col items-center justify-center gap-1.5 lg:gap-1 rounded-xl px-3.5 py-2 lg:px-1 lg:w-full text-[11px] font-semibold whitespace-nowrap transition-colors duration-200 ${
                    isActive
                      ? "bg-indigo-600 lg:bg-transparent text-white"
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  }`}
                >
                  {item.icon}
                  <span>{item.shortLabel}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`lg:absolute lg:top-1 lg:right-1 rounded-full px-1.5 text-[9px] font-bold leading-4 transition-colors ${
                        isActive ? "bg-white text-indigo-700" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Footer Status & API Link */}
          <div className="hidden lg:flex flex-col items-center gap-1.5 pt-2.5 border-t border-slate-200/80 w-full">
            <div
              title={`Pipeline Online · ${totalRecords} records · ${avgLatency} ms avg`}
              className="flex items-center gap-1 text-[10px] font-medium text-slate-500"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20" />
              <span>Live</span>
            </div>
            <a
              href="http://localhost:8000/docs"
              target="_blank"
              rel="noreferrer"
              title="REST API Swagger Docs"
              className="flex items-center justify-center gap-1 rounded-xl w-full py-1.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>API</span>
            </a>
          </div>
        </aside>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Application Header */}
        <header className="sticky top-4 z-20 mx-4 lg:mx-5 mt-4 lg:mt-5 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md px-6 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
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

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Auto-sync 4s
            </span>
            {failedCount > 0 && (
              <button
                onClick={handleReprocessFailed}
                className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retry Failed ({failedCount})
              </button>
            )}
            <button
              onClick={handleResetWorkspace}
              disabled={docs.length === 0 || resetting}
              title="Clear all uploaded documents and reset workspace"
              className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 disabled:hover:bg-red-50/80 transition"
            >
              {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Reset All
            </button>
            <button
              onClick={refresh}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-indigo-600" : ""}`} />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-5 py-5 space-y-5 w-full">
          {toast && (
            <div className="animate-view-enter flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 shadow-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              {toast}
            </div>
          )}

          {activeView === "workspace" && (
            <div key={`workspace-${resetTick}`} className="animate-view-enter space-y-6">
              {/* Clickable KPI Filter Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className={`text-left rounded-2xl bg-white p-4 shadow-sm border transition-all cursor-pointer hover:shadow-md ${
                    statusFilter === "all"
                      ? "border-indigo-500 ring-2 ring-indigo-500/20"
                      : "border-slate-200/90 hover:border-indigo-200"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Total Documents</span>
                    <Layers className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">{docs.length}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {totalRecords} extracted invoice records
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === "completed" ? "all" : "completed")}
                  className={`text-left rounded-2xl bg-white p-4 shadow-sm border transition-all cursor-pointer hover:shadow-md ${
                    statusFilter === "completed"
                      ? "border-emerald-500 ring-2 ring-emerald-500/20"
                      : "border-slate-200/90 hover:border-emerald-200"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Verified & Clean</span>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-emerald-700">{completedCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {statusFilter === "completed" ? "Showing completed only" : "Click to filter completed"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === "needs_review" ? "all" : "needs_review")}
                  className={`text-left rounded-2xl bg-white p-4 shadow-sm border transition-all cursor-pointer hover:shadow-md ${
                    statusFilter === "needs_review"
                      ? "border-amber-500 ring-2 ring-amber-500/20"
                      : "border-slate-200/90 hover:border-amber-200"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Needs Review</span>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-amber-600">{reviewCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {totalIssues} flagged validation issues
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === "failed" ? "all" : "failed")}
                  className={`text-left rounded-2xl bg-white p-4 shadow-sm border transition-all cursor-pointer hover:shadow-md ${
                    statusFilter === "failed"
                      ? "border-red-500 ring-2 ring-red-500/20"
                      : "border-slate-200/90 hover:border-red-200"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Failed Jobs</span>
                    <XCircle className="h-4 w-4 text-red-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-red-600">{failedCount}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {statusFilter === "failed" ? "Showing failed only" : `Avg pipeline time: ${avgLatency} ms`}
                  </div>
                </button>
              </div>

              <UploadZone key={`upload-${resetTick}`} onUploaded={refresh} />

              {/* Documents Table */}
              <div className="rounded-2xl bg-white shadow-sm border border-slate-200/90 overflow-hidden">
                <div className="border-b border-slate-200/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">Document Queue</span>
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
                          <td colSpan={7} className="px-5 py-12 text-center">
                            <div className="mx-auto max-w-sm space-y-1">
                              <p className="text-sm font-medium text-slate-600">No documents in queue</p>
                              <p className="text-xs text-slate-400">
                                Upload PDF, JPG, PNG, TIFF, XLSX, XLS, or CSV files above to run extraction and validation.
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeView === "search" && (
            <div key={`search-${resetTick}`} className="animate-view-enter">
              <SearchPanel onSelect={(id) => setSelectedId(id)} />
            </div>
          )}

          {activeView === "cross-verify" && (
            <div key={`cv-${resetTick}`} className="animate-view-enter">
              <CrossVerifyPanel documents={docs} />
            </div>
          )}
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
