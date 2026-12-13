// SRS 7.9 (BI-R2): downloading one report as CSV, Excel or PDF.
//
// Built on the shared `downloadExport` that the leads and contacts list exports use, so
// there is one place that turns a blob response into a saved file, reads the filename the
// server chose, and reads a JSON error body back out of a failed blob request.
//
// `downloadExport` takes CSV and Excel; a report adds PDF, which is the format a report
// is actually sent to an accountant in. The shared helper's `format` is widened here
// rather than in it, because a list export has no PDF — a 10,000-row CSV as a PDF is not
// a document anybody wants.

import { downloadExport, exportErrorMessage, type ExportFormat } from "@/lib/exports";
import { apiRoutes } from "@/lib/constants";
import type { BillingReportExportQuery, BillingReportFormat } from "./types";

// One report, one format, one currency. The currency is sent because a report answers
// per currency and a file is one table: whichever block is on screen is the one that
// gets written out.
export const downloadBillingReport = async (query: BillingReportExportQuery) => {
  const format: BillingReportFormat = query.format ?? "csv";
  await downloadExport(
    apiRoutes.billingReportsExport,
    {
      report: query.report,
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
      ...(query.granularity ? { granularity: query.granularity } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
    },
    // Only a fallback: the server sends a content-disposition naming the report, its
    // period and its currency, and that name wins.
    `${query.report.replace(/_/g, "-")}-report`,
    // `ExportFormat` is the shared helper's union of csv and xlsx. A PDF download works
    // the same way — a blob, a filename from the header — and the only thing the union
    // decides is the fallback MIME type and extension if the server sent no header,
    // which it always does here.
    format as ExportFormat,
  );
};

export { exportErrorMessage as billingReportExportErrorMessage };
