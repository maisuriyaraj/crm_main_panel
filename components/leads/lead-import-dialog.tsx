"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  leadImportReset,
  reqToGetLeadImportStatus,
  reqToPreviewLeadImport,
  reqToStartLeadImport,
} from "@/lib/store/slices/leadImportSlice";
import {
  ACCEPT_IMPORT_FILES,
  DO_NOT_IMPORT,
  checkImportFile,
  downloadImportReport,
  importErrorMessage,
  type DuplicateStrategy,
} from "@/lib/leads/import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// The import wizard (LD-A5). One dialog, six steps:
//   upload     choose a CSV or .xlsx file; the API reads it and answers its columns
//   map        pair each column in the file with a lead field, or leave it out
//   duplicates say what to do when a row matches a lead that already exists
//   review     the counts about to run, in words, before anything is written
//   progress   the job's own progress, polled while it runs
//   results    what became of every row, and the report to download
//
// Nothing here decides what a lead field is or what a duplicate choice means:
// both lists come from the preview's own answer, so the dropdown can never
// offer something the API would refuse.

type Step = "upload" | "map" | "duplicates" | "review" | "progress" | "results";

const STEPS: { key: Step; label: string }[] = [
  { key: "upload", label: "Upload" },
  { key: "map", label: "Map columns" },
  { key: "duplicates", label: "Duplicates" },
  { key: "review", label: "Review" },
  { key: "progress", label: "Import" },
];

// How often the running job is asked about. The job writes its counts every 25
// rows, so anything faster only adds requests.
const POLL_MS = 2000;

interface LeadImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The board the member is looking at: the imported leads land there, and its
  // stages are what a Stage column in the file is matched against.
  pipelineId?: string;
  pipelineName?: string;
  // Called once the import has finished, so the list behind the dialog catches up.
  onFinished?: () => void;
}

export function LeadImportDialog({ open, onOpenChange, pipelineId, pipelineName, onFinished }: LeadImportDialogProps) {
  const dispatch = useAppDispatch();
  const { preview, isUploading, uploadError, job, isStarting, startError } = useAppSelector((state) => state.leadImport);

  const [step, setStep] = useState<Step>("upload");
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [strategy, setStrategy] = useState<DuplicateStrategy>("skip");
  const [downloading, setDownloading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  // Each time the dialog opens it starts clean: a half-finished mapping from
  // last time would be mapped against a file that is no longer loaded.
  useEffect(() => {
    if (!open) return;
    setStep("upload");
    setFileError(null);
    setUploadPercent(0);
    setMapping({});
    setStrategy("skip");
    finishedRef.current = false;
    dispatch(leadImportReset());
  }, [open, dispatch]);

  // The API's guesses are the starting point; every one of them is on screen
  // for the member to change before anything runs.
  useEffect(() => {
    if (!preview) return;
    const guessed: Record<string, string> = {};
    preview.columns.forEach((column) => {
      guessed[column.name] = preview.suggestedMapping[column.name] ?? DO_NOT_IMPORT;
    });
    setMapping(guessed);
    setStep("map");
  }, [preview]);

  const running = step === "progress" && job?.status === "processing";

  // While the job runs, ask again every couple of seconds. The interval is
  // cleared the moment it stops running, the dialog closes, or this unmounts.
  useEffect(() => {
    if (!open || !running || !job) return;
    const timer = setInterval(() => {
      dispatch(reqToGetLeadImportStatus({ data: { jobId: job.jobId } }));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [open, running, job, dispatch]);

  // The run is over: show the results once, and let the list behind catch up.
  useEffect(() => {
    if (step !== "progress" || !job) return;
    if (job.status !== "done" && job.status !== "failed") return;
    if (finishedRef.current) return;
    finishedRef.current = true;
    setStep("results");
    onFinished?.();
  }, [step, job, onFinished]);

  const mapped = useMemo(
    () => Object.entries(mapping).filter(([, field]) => field && field !== DO_NOT_IMPORT),
    [mapping],
  );

  // One field cannot be filled from two columns: the API refuses it, so the
  // screen says which two rather than letting the member find out on submit.
  const duplicateField = useMemo(() => {
    const seen = new Map<string, string>();
    for (const [column, field] of mapped) {
      if (seen.has(field)) return { field, columns: [seen.get(field)!, column] };
      seen.set(field, column);
    }
    return null;
  }, [mapped]);

  const identityKeys = ["full_name", "first_name", "last_name", "email", "mobile"];
  const hasIdentity = mapped.some(([, field]) => identityKeys.includes(field));

  const labelOf = (key: string) => preview?.fields.find((field) => field.key === key)?.label ?? key;

  const chooseFile = (file: File | null) => {
    if (!file) return;
    const problem = checkImportFile(file);
    setFileError(problem);
    if (problem) return;
    setUploadPercent(0);
    dispatch(
      reqToPreviewLeadImport({
        data: { file, onProgress: setUploadPercent },
      }),
    );
  };

  const start = () => {
    if (!preview) return;
    dispatch(
      reqToStartLeadImport({
        data: {
          jobId: preview.jobId,
          columnMapping: Object.fromEntries(mapped),
          duplicateStrategy: strategy,
          pipelineId,
        },
        onSuccess: () => setStep("progress"),
      }),
    );
  };

  const getReport = async () => {
    if (!job) return;
    setDownloading(true);
    try {
      await downloadImportReport(job.jobId);
      notify("Report downloaded.", { type: "success" });
    } catch (error) {
      notify(importErrorMessage(error, "The report couldn't be downloaded. Please try again."), { type: "error" });
    } finally {
      setDownloading(false);
    }
  };

  const percent = job && job.totalRows > 0 ? Math.min(100, Math.round((job.processed / job.totalRows) * 100)) : 0;
  const stepIndex = STEPS.findIndex((entry) => entry.key === step);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>
            {step === "upload" && "Choose a CSV file or an Excel .xlsx file. The first row must be the column names."}
            {step === "map" && "Tell us which column in your file holds which lead detail."}
            {step === "duplicates" && "What should happen when a row matches a lead you already have?"}
            {step === "review" && "A last look before anything is written."}
            {step === "progress" && "Your file is being imported. You can leave this open."}
            {step === "results" && "Here is what became of every row in your file."}
          </DialogDescription>
        </DialogHeader>

        {/* Where the member is, so a six-step job never feels open-ended. */}
        {step !== "results" && (
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {STEPS.map((entry, index) => (
              <li key={entry.key} className={index === stepIndex ? "font-medium text-foreground" : undefined}>
                {index + 1}. {entry.label}
                {index < STEPS.length - 1 ? <span className="px-1 opacity-50">›</span> : null}
              </li>
            ))}
          </ol>
        )}

        {/* ── Upload ─────────────────────────────────────────────────────── */}
        {step === "upload" && (
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-8 text-center">
              <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                CSV or Excel .xlsx, up to 10 MB and 10,000 rows.
              </p>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT_IMPORT_FILES}
                className="hidden"
                onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
              />
              <Button type="button" onClick={() => fileInput.current?.click()} disabled={isUploading}>
                {isUploading ? <Loader2 className="animate-spin" /> : <Upload />}
                {isUploading ? "Reading your file..." : "Choose a file"}
              </Button>
              {isUploading && uploadPercent > 0 && <Progress value={uploadPercent} className="w-64" />}
            </div>

            {(fileError || uploadError) && (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {fileError ?? uploadError}
              </p>
            )}
          </div>
        )}

        {/* ── Map columns ────────────────────────────────────────────────── */}
        {step === "map" && preview && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {preview.fileName} · {preview.totalRows.toLocaleString("en-IN")} row(s) ·{" "}
              {preview.columns.length} column(s)
            </p>

            <ScrollArea className="max-h-[22rem] rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-1/4">Column in your file</TableHead>
                    <TableHead className="w-1/3">Example values</TableHead>
                    <TableHead>Import as</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.columns.map((column) => (
                    <TableRow key={column.name}>
                      <TableCell className="font-medium">{column.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {column.sample.length ? column.sample.slice(0, 2).join(", ") : "—"}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={mapping[column.name] ?? DO_NOT_IMPORT}
                          onValueChange={(value) => setMapping((current) => ({ ...current, [column.name]: value }))}
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={DO_NOT_IMPORT}>Don&apos;t import</SelectItem>
                            {preview.fields.map((field) => (
                              <SelectItem key={field.key} value={field.key}>
                                {field.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>

            {duplicateField && (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                &ldquo;{duplicateField.columns[0]}&rdquo; and &ldquo;{duplicateField.columns[1]}&rdquo; are both set to{" "}
                {labelOf(duplicateField.field)}. One detail can only come from one column.
              </p>
            )}

            {!duplicateField && !hasIdentity && (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                Map at least one of Full name, First name, Last name, Email or Mobile. A lead needs one of them.
              </p>
            )}
          </div>
        )}

        {/* ── Duplicate handling ─────────────────────────────────────────── */}
        {step === "duplicates" && preview && (
          <RadioGroup value={strategy} onValueChange={(value) => setStrategy(value as DuplicateStrategy)} className="gap-3">
            {preview.strategies.map((choice) => (
              <Label
                key={choice.value}
                htmlFor={`strategy-${choice.value}`}
                className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 font-normal"
              >
                <RadioGroupItem id={`strategy-${choice.value}`} value={choice.value} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-medium">{choice.label}</span>
                  <span className="block text-sm text-muted-foreground">{choice.help}</span>
                </span>
              </Label>
            ))}
            <p className="text-xs text-muted-foreground">
              A row counts as a duplicate when its email or mobile already belongs to a lead you can see.
            </p>
          </RadioGroup>
        )}

        {/* ── Review ─────────────────────────────────────────────────────── */}
        {step === "review" && preview && (
          <div className="space-y-3 text-sm">
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">File</dt>
                <dd className="font-medium">{preview.fileName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Rows to import</dt>
                <dd className="font-medium">{preview.totalRows.toLocaleString("en-IN")}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Columns being imported</dt>
                <dd className="font-medium">
                  {mapped.length} of {preview.columns.length}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Duplicates</dt>
                <dd className="font-medium">
                  {preview.strategies.find((choice) => choice.value === strategy)?.label ?? strategy}
                </dd>
              </div>
              {pipelineName && (
                <div>
                  <dt className="text-muted-foreground">Pipeline</dt>
                  <dd className="font-medium">{pipelineName}</dd>
                </div>
              )}
            </dl>

            <div className="rounded-md border border-border p-3">
              <p className="mb-2 text-muted-foreground">These columns will be imported:</p>
              <ul className="grid gap-1 sm:grid-cols-2">
                {mapped.map(([column, field]) => (
                  <li key={column}>
                    <span className="font-medium">{column}</span>
                    <span className="px-1 text-muted-foreground">→</span>
                    {labelOf(field)}
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-muted-foreground">
              Rows that can&apos;t be imported are reported row by row; the rest are still imported.
            </p>

            {startError && (
              <p className="flex items-start gap-2 text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {startError}
              </p>
            )}
          </div>
        )}

        {/* ── Progress ───────────────────────────────────────────────────── */}
        {step === "progress" && job && (
          <div className="space-y-3">
            <Progress value={percent} />
            <p className="text-sm text-muted-foreground">
              {job.processed.toLocaleString("en-IN")} of {job.totalRows.toLocaleString("en-IN")} row(s) done
              {percent > 0 ? ` · ${percent}%` : ""}
            </p>
            <p className="text-sm text-muted-foreground">
              Created {job.counts.created} · Updated {job.counts.updated} · Skipped {job.counts.skipped} · Errors{" "}
              {job.counts.errors}
            </p>
          </div>
        )}

        {/* ── Results ────────────────────────────────────────────────────── */}
        {step === "results" && job && (
          <div className="space-y-4">
            {job.status === "failed" ? (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {job.errorMessage ?? "The import stopped before it finished. Nothing more will be imported."}
              </p>
            ) : (
              <p className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                All {job.processed.toLocaleString("en-IN")} row(s) have been gone through.
              </p>
            )}

            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "Created", value: job.counts.created },
                { label: "Updated", value: job.counts.updated },
                { label: "Skipped", value: job.counts.skipped },
                { label: "Errors", value: job.counts.errors },
              ].map((entry) => (
                <div key={entry.label} className="rounded-md border border-border p-3">
                  <dt className="text-xs text-muted-foreground">{entry.label}</dt>
                  <dd className="text-lg font-semibold">{entry.value.toLocaleString("en-IN")}</dd>
                </div>
              ))}
            </dl>

            {job.counts.skipped > 0 && (
              <p className="text-sm text-muted-foreground">
                A row is skipped when it matched a lead you already have, or when your plan has no room for
                more leads. The report says which, row by row.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          {step === "map" && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep("upload")}>
                Choose another file
              </Button>
              <Button type="button" onClick={() => setStep("duplicates")} disabled={!hasIdentity || !!duplicateField}>
                Next
              </Button>
            </>
          )}

          {step === "duplicates" && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep("map")}>
                Back
              </Button>
              <Button type="button" onClick={() => setStep("review")}>
                Next
              </Button>
            </>
          )}

          {step === "review" && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep("duplicates")} disabled={isStarting}>
                Back
              </Button>
              <Button type="button" onClick={start} disabled={isStarting}>
                {isStarting ? <Loader2 className="animate-spin" /> : null}
                Import {preview?.totalRows.toLocaleString("en-IN")} row(s)
              </Button>
            </>
          )}

          {step === "progress" && (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          )}

          {step === "results" && (
            <>
              <Button type="button" variant="outline" onClick={getReport} disabled={downloading}>
                {downloading ? <Loader2 className="animate-spin" /> : <Download />}
                Download error report
              </Button>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
