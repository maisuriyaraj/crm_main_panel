import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { apiErrorMessage } from "@/lib/auth/errors";
import { downloadExport } from "@/lib/exports";

// Importing leads from a CSV or Excel file. Three API steps: upload and read the
// file, send the column mapping and the duplicate choice, then watch the job
// until it finishes. Everything the screen shows about which fields exist, what
// each duplicate choice does and how big a file may be comes from the preview's
// own answer, so the dropdown can never offer a field the API would refuse.

export type DuplicateStrategy = "skip" | "update" | "create";

export type ImportStatus = "awaiting_mapping" | "processing" | "done" | "failed";

export interface ImportField {
  key: string;
  label: string;
  help?: string;
}

export interface ImportColumn {
  name: string;
  sample: string[];
}

export interface StrategyChoice {
  value: DuplicateStrategy;
  label: string;
  help: string;
}

export interface ImportPreview {
  jobId: string;
  fileName: string;
  fileFormat: "csv" | "xlsx";
  totalRows: number;
  columns: ImportColumn[];
  sampleRows: string[][];
  suggestedMapping: Record<string, string>;
  fields: ImportField[];
  strategies: StrategyChoice[];
  limits: { maxRows: number; maxBytes: number; maxColumns: number };
}

export interface ImportJob {
  jobId: string;
  fileName: string;
  status: ImportStatus;
  totalRows: number;
  processed: number;
  counts: { created: number; updated: number; skipped: number; errors: number };
  duplicateStrategy: DuplicateStrategy | null;
  errorMessage: string | null;
}

interface ApiPreview {
  job_id: string | number;
  file_name?: string;
  file_format?: "csv" | "xlsx";
  total_rows?: number;
  columns?: { name: string; sample?: string[] }[];
  sample_rows?: string[][];
  suggested_mapping?: Record<string, string>;
  fields?: { fields?: ImportField[] };
  duplicate_strategies?: StrategyChoice[];
  limits?: { max_rows?: number; max_bytes?: number; max_columns?: number };
}

interface ApiJob {
  job_id: string | number;
  file_name?: string;
  status?: ImportStatus;
  total_rows?: number;
  processed?: number;
  counts?: { created?: number; updated?: number; skipped?: number; errors?: number };
  duplicate_strategy?: DuplicateStrategy | null;
  error_message?: string | null;
}

export const mapPreviewFromApi = (raw: ApiPreview): ImportPreview => ({
  jobId: String(raw.job_id),
  fileName: raw.file_name ?? "",
  fileFormat: raw.file_format ?? "csv",
  totalRows: Number(raw.total_rows) || 0,
  columns: (raw.columns ?? []).map((column) => ({ name: column.name, sample: column.sample ?? [] })),
  sampleRows: raw.sample_rows ?? [],
  suggestedMapping: raw.suggested_mapping ?? {},
  fields: raw.fields?.fields ?? [],
  strategies: raw.duplicate_strategies ?? [],
  limits: {
    maxRows: Number(raw.limits?.max_rows) || 0,
    maxBytes: Number(raw.limits?.max_bytes) || 0,
    maxColumns: Number(raw.limits?.max_columns) || 0,
  },
});

export const mapJobFromApi = (raw: ApiJob): ImportJob => ({
  jobId: String(raw.job_id),
  fileName: raw.file_name ?? "",
  status: raw.status ?? "processing",
  totalRows: Number(raw.total_rows) || 0,
  processed: Number(raw.processed) || 0,
  counts: {
    created: Number(raw.counts?.created) || 0,
    updated: Number(raw.counts?.updated) || 0,
    skipped: Number(raw.counts?.skipped) || 0,
    errors: Number(raw.counts?.errors) || 0,
  },
  duplicateStrategy: raw.duplicate_strategy ?? null,
  errorMessage: raw.error_message ?? null,
});

// A column the member chose not to import. The API treats a column left out of
// the mapping the same way; this is only what the dropdown holds.
export const DO_NOT_IMPORT = "__skip__";

// The file picker's `accept`, and the check before an upload is even sent. The
// API reads the file's real bytes and its answer always wins; this only saves a
// wasted upload of something plainly wrong.
export const ACCEPT_IMPORT_FILES = ".csv,.xlsx";

const MB = 1024 * 1024;
export const MAX_IMPORT_BYTES = 10 * MB;

export const checkImportFile = (file: { name: string; size: number }): string | null => {
  if (!file.size) return "That file is empty. Choose another one.";
  const extension = /\.([A-Za-z0-9]+)$/.exec(file.name)?.[1]?.toLowerCase();
  if (extension !== "csv" && extension !== "xlsx") {
    if (extension === "xls") return "The older .xls format can't be read. Save it as .xlsx or CSV and try again.";
    return "Choose a CSV file or an Excel .xlsx file.";
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return `That file is ${(file.size / MB).toFixed(1)} MB. The largest file you can import is 10 MB — split it into smaller files.`;
  }
  return null;
};

// Plain words for what the import can refuse. FILE_REQUIRED and FILE_TOO_LARGE
// are deliberately answered here rather than from the shared map: there they
// speak about an image, because the logo upload got them first.
const IMPORT_MESSAGES: Record<string, string> = {
  FILE_REQUIRED: "Choose a CSV or Excel file to import.",
  FILE_TOO_LARGE: "That file is too large. The largest file you can import is 10 MB.",
  UNSUPPORTED_IMPORT_FILE: "That kind of file can't be imported. Use a CSV file or an Excel .xlsx file.",
  IMPORT_FILE_UNREADABLE: "That Excel file couldn't be read. Save it again as .xlsx, or export it as a CSV.",
  IMPORT_FILE_EMPTY: "That file has no rows to import.",
  IMPORT_TOO_MANY_ROWS: "That file has more than 10,000 rows. Split it into smaller files and import them one at a time.",
  IMPORT_TOO_MANY_COLUMNS: "That file has more than 100 columns. Remove the ones you don't need and try again.",
  IMPORT_MAPPING_INCOMPLETE: "Map at least one of Full name, First name, Last name, Email or Mobile: a lead needs one of them.",
  IMPORT_ALREADY_STARTED: "This import has already been started. Check its progress, or upload the file again.",
  IMPORT_FILE_GONE: "The uploaded file is no longer available. Upload it again.",
  IMPORT_NOT_FOUND: "That import no longer exists, or it isn't yours to open.",
};

export const importErrorMessage = (error: unknown, fallback: string): string => {
  const code = (error as { response?: { data?: { code?: string; message?: string } } } | undefined)?.response?.data?.code;
  if (code && IMPORT_MESSAGES[code]) return IMPORT_MESSAGES[code];
  return apiErrorMessage(error, fallback);
};

const statusPath = (jobId: string) => `${apiRoutes.leadsImport}/${jobId}/status`;

export const uploadImportFile = async (file: File, onProgress?: (percent: number) => void) => {
  const form = new FormData();
  form.append("file", file);
  const response = await Axios.post(apiRoutes.leadsImportPreview, form, {
    onUploadProgress: (event) => {
      if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    },
  });
  return mapPreviewFromApi(response.data?.data);
};

export interface StartImportInput {
  jobId: string;
  // Only the columns being imported; "Don't import" is simply left out.
  columnMapping: Record<string, string>;
  duplicateStrategy: DuplicateStrategy;
  pipelineId?: string;
}

export const startImport = async (input: StartImportInput) => {
  const response = await Axios.post(apiRoutes.leadsImport, {
    job_id: input.jobId,
    column_mapping: input.columnMapping,
    duplicate_strategy: input.duplicateStrategy,
    ...(input.pipelineId ? { pipeline_id: input.pipelineId } : {}),
  });
  return mapJobFromApi(response.data?.data);
};

export const fetchImportStatus = async (jobId: string) => {
  const response = await Axios.get(statusPath(jobId));
  return mapJobFromApi(response.data?.data);
};

// The row-by-row report: every input row, what became of it and why. Handed
// straight to the browser as a download, like any other list export.
export const downloadImportReport = (jobId: string) =>
  downloadExport(`${apiRoutes.leadsImport}/${jobId}/report.csv`, {}, `lead-import-${jobId}-report`, "csv");
