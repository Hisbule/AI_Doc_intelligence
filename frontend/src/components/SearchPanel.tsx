import React, { useState } from "react";
import { Search } from "lucide-react";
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
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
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
    }
  };

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm border border-slate-200 space-y-3">
      <form onSubmit={handleSearch} className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoices by supplier, invoice #, line item, or concept..."
            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as any)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="hybrid">Hybrid Search</option>
            <option value="keyword">Keyword Only</option>
            <option value="semantic">Semantic Only</option>
          </select>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Search className="h-4 w-4" /> Search
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <input
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder="Filter supplier..."
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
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
            placeholder="Min total..."
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            step="0.01"
            value={maxTotal}
            onChange={(e) => setMaxTotal(e.target.value)}
            placeholder="Max total..."
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
        </div>
      </form>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {searched && results.length === 0 && !error && (
        <p className="text-xs text-slate-400">No matching documents found.</p>
      )}

      {results.length > 0 && (
        <div className="mt-2 divide-y">
          {results.map((r) => (
            <div
              key={r.document_id}
              onClick={() => onSelect(r.document_id)}
              className="cursor-pointer py-3 hover:bg-slate-50 px-2 rounded"
            >
              <div className="flex justify-between text-sm font-medium">
                <span>
                  {r.filename} {r.invoice_number ? `— ${r.invoice_number}` : ""}{" "}
                  {r.supplier_name ? `(${r.supplier_name})` : ""}
                </span>
                <span className="text-xs text-indigo-600 font-mono">
                  {r.total != null ? `${r.currency || ""} ${r.total} | ` : ""}score: {r.score}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">{r.snippet}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
