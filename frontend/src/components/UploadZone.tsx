import React, { useState } from "react";
import { Upload } from "lucide-react";
import { uploadFiles } from "../api";

interface Props {
  onUploaded: () => void;
}

export const UploadZone: React.FC<Props> = ({ onUploaded }) => {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      await uploadFiles(files);
      onUploaded();
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center hover:border-indigo-500 transition">
      <Upload className="mx-auto h-8 w-8 text-indigo-600 mb-2" />
      <p className="font-medium text-slate-700">
        Upload Invoices, Receipts, Scanned PDFs, Images, Excel, or CSV
      </p>
      <p className="text-xs text-slate-500 mt-1">
        Supports PDF, JPG, PNG, TIFF, XLSX, XLS, CSV (multi-file upload)
      </p>
      <label className="mt-4 inline-block cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
        {uploading ? "Uploading..." : "Select Files"}
        <input
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
          disabled={uploading}
        />
      </label>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
};
