export interface LineItem {
  description?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  amount?: number | null;
}

export interface ExtractionResult {
  id: string;
  document_id: string;
  chunk_index: number;
  source_location?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  supplier_name?: string | null;
  customer_name?: string | null;
  subtotal?: number | null;
  tax?: number | null;
  total?: number | null;
  currency?: string | null;
  line_items: LineItem[];
  confidence_score: number;
  is_manually_corrected: boolean;
  needs_review: boolean;
}

export interface ValidationIssue {
  id: string;
  extraction_id?: string | null;
  severity: "error" | "warning";
  code: string;
  field?: string | null;
  message: string;
  resolved: boolean;
}

export interface ProcessingHistory {
  id: string;
  stage: string;
  status: string;
  details?: string | null;
  created_at: string;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  file_type: string;
  file_size_bytes: number;
  page_count: number;
  status: string;
  progress: number;
  error_message?: string | null;
  processing_time_ms?: number | null;
  created_at: string;
  extraction_count: number;
  issue_count: number;
}

export interface DocumentDetail extends DocumentSummary {
  extracted_text?: string | null;
  extractions: ExtractionResult[];
  validation_issues: ValidationIssue[];
  history: ProcessingHistory[];
}

export interface SearchResultItem {
  document_id: string;
  filename: string;
  file_type: string;
  status: string;
  score: number;
  invoice_number?: string | null;
  supplier_name?: string | null;
  total?: number | null;
  currency?: string | null;
  snippet: string;
}

export interface SpreadsheetSheet {
  name: string;
  columns: string[];
  rows: string[][];
}

export interface SpreadsheetPreview {
  filename: string;
  sheets: SpreadsheetSheet[];
}

export interface CrossVerifyResponse {
  source_filename: string;
  target_filename: string;
  comparison_type: string;
  total_checked: number;
  matched: number;
  mismatched: number;
  discrepancies: {
    invoice_number: string;
    status: string;
    source_total?: number | null;
    target_total?: number | null;
    details: string;
  }[];
}
