import React, { useRef, useState } from "react";
import { CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { uploadFiles } from "../api";

interface Props {
  onUploaded: () => void;
}

const FORMAT_BADGES = ["PDF (Multi-Page)", "JPG / PNG / TIFF", "XLSX / XLS", "CSV"];

export const UploadZone: React.FC<Props> = ({ onUploaded }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await uploadFiles(files);
      setSuccessMsg(`${created.length} document${created.length > 1 ? "s" : ""} queued for AI extraction & validation.`);
      onUploaded();
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const openPicker = () => {
    if (!uploading) {
      inputRef.current?.click();
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openPicker();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`group relative cursor-pointer select-none rounded-2xl border-2 border-dashed p-6 transition-all ${
        dragging
          ? "border-indigo-500 bg-indigo-50/70 shadow-sm"
          : "border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/20 shadow-sm"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
        disabled={uploading}
      />

      <div className="flex flex-col md:flex-row items-center justify-between gap-5">
        <div className="flex items-center gap-4 text-left">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors ${
              dragging
                ? "bg-indigo-600 text-white"
                : "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white"
            }`}
          >
            {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileUp className="h-6 w-6" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Ingest Financial Documents
              </h3>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                OCR + Extraction Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Click anywhere on this box or drag & drop invoices, receipts, scanned PDFs, or spreadsheets.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FORMAT_BADGES.map((fmt) => (
                <span
                  key={fmt}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  {fmt}
                </span>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={uploading}
          onClick={(e) => {
            e.stopPropagation();
            openPicker();
          }}
          className="shrink-0 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm group-hover:bg-indigo-700 active:scale-[0.99] transition"
        >
          {uploading ? "Uploading..." : "Choose Files"}
        </button>
      </div>

      {successMsg && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {successMsg}
        </div>
      )}

      {error && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}
    </div>
  );
};
