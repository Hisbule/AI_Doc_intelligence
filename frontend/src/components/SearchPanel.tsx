import React, { useState } from "react";
import { ArrowRight, Filter, Loader2, Search, Sparkles, X } from "lucide-react";
import { searchDocuments } from "../api";
import { SearchResultItem } from "../types";

interface Props {
  onSelect: (docId: string) => void;
}

export const SearchPanel: React.FC<Props> = ({ onSelect }) => {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"hybrid" | "keyword" | "semantic">("hybrid");
  const [supplier, setSupplier] = useState("");
  const [status, setStatus] = useState("");
  const [minTotal, setMinTotal] = useState("");
  const [maxTotal, setMaxTotal] = useState("");
  const [showFilters, setShowFilters] = useState(true);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await searchDocuments({
        query,
        mode,
        supplier: supplier.trim() || undefined,
        status: status || undefined,
        min_total: minTotal ? Number(minTotal) : undefined,
        max_total: maxTotal ? Number(maxTotal) : undefined,
      });
      setResults(res);
      setSearched(true);
    } catch (err: any) {
      setError(err.message || "Search failed");
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setQuery("");
    setSupplier("");
    setStatus("");
    setMinTotal("");
    setMaxTotal("");
    setResults([]);
    setSearched(false);
  };

  const hasFilters = Boolean(query || supplier || status || minTotal || maxTotal);

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200/90 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" /> Intelligent Document Search
          </h3>
          <p className="text-xs text-slate-500">
            Combine exact keyword matching with vector semantic similarity and structured metadata filters.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
          {(
            [
              ["hybrid", "Hybrid"],
              ["keyword", "Keyword"],
              ["semantic", "Semantic"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setMode(val)}
              className={`rounded-lg px-3 py-1 transition ${
                mode === val
                  ? "bg-white text-indigo-700 shadow-sm font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSearch} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by supplier, invoice #, line item, or concept (e.g., vendor, cloud hosting)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              showFilters
                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Filter className="h-3.5 w-3.5" /> Filters
          </button>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Search
          </button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 pt-1">
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Supplier name..."
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="completed">completed</option>
              <option value="needs_review">needs_review</option>
              <option value="failed">failed</option>
              <option value="queued">queued</option>
            </select>
            <input
              type="number"
              step="0.01"
              value={minTotal}
              onChange={(e) => setMinTotal(e.target.value)}
              placeholder="Min total ($)"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="number"
              step="0.01"
              value={maxTotal}
              onChange={(e) => setMaxTotal(e.target.value)}
              placeholder="Max total ($)"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasFilters}
              className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <X className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
      )}

      {searched && results.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
          No matching documents found. Try switching to Hybrid mode or broadening your filters.
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Search Results ({results.length})
          </div>
          <div className="grid grid-cols-1 gap-2">
            {results.map((r) => (
              <div
                key={r.document_id}
                onClick={() => onSelect(r.document_id)}
                className="group cursor-pointer rounded-xl border border-slate-200/80 bg-slate-50/40 p-3 hover:border-indigo-300 hover:bg-indigo-50/30 transition"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                      {r.file_type}
                    </span>
                    <span>{r.filename}</span>
                    {r.invoice_number && (
                      <span className="font-mono text-xs font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                        {r.invoice_number}
                      </span>
                    )}
                    {r.supplier_name && <span className="text-xs font-normal text-slate-500">· {r.supplier_name}</span>}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {r.total != null && (
                      <span className="font-mono font-semibold text-slate-800">
                        {r.currency || ""} {r.total.toFixed(2)}
                      </span>
                    )}
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-800">
                      {(r.score * 100).toFixed(0)}% match
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 transition" />
                  </div>
                </div>
                {r.snippet && <p className="text-xs text-slate-500 truncate mt-1.5">{r.snippet}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
