"use client";

import { useState } from "react";
import { Loader2, Mail, Printer, Trash2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch } from "@/lib/store/hooks";
import {
  downloadInvoiceBulkExport,
  reqToBulkInvoiceAction,
  type InvoiceBulkAction,
  type InvoiceBulkResult,
  type InvoiceBulkSelection,
} from "@/lib/store/slices/invoicesSlice";
import { invoiceErrorMessage, type InvoiceRow } from "@/lib/invoices/types";
import { isCountChanged, selectionCount, type ListSelection } from "@/lib/lists/types";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InvoiceVoidDialog } from "@/components/billing/invoice-void-dialog";

// BI-A3's bulk bar. Invoices are not on the shared list framework, so this talks
// to the invoice-specific bulk route; the selection shape and the select-all
// count protection are the same as every other list's, because the problem is.
//
// Every action reports per invoice. A selection of forty where four could not
// move is a success with four refusals, not a failure, so the refusals are read
// back to the member rather than hidden behind a count.
export function InvoiceBulkBar({
  selection,
  rows,
  filters,
  onDone,
  onClearSelection,
}: {
  selection: ListSelection;
  // The rows on screen, used only to say how many of a selection are drafts
  // before anything is sent. For "all matching" the server has the last word.
  rows: InvoiceRow[];
  filters: Record<string, string | undefined>;
  onDone: () => void;
  onClearSelection: () => void;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const chosen = selectionCount(selection);
  const allMatching = selection.mode === "all_matching";
  if (chosen === 0) return null;

  // Each action needs the key its single-invoice equivalent needs: the API checks
  // the same thing, so a button that would be refused is not shown.
  const canEmail = can("invoices.send");
  const canVoid = can("invoices.void");
  const canDelete = can("invoices.delete");
  const canExport = can("invoices.view");

  const payload = (): InvoiceBulkSelection =>
    allMatching
      ? { scope: "all_matching", filters, expectedCount: chosen }
      : { scope: "ids", ids: selection.mode === "ids" ? selection.ids : [] };

  // How many of the ticked rows are drafts. Only meaningful for a ticked
  // selection: with "all matching" the rows on screen are one page of many, so
  // the count would be wrong and nothing is claimed.
  const ticked = selection.mode === "ids" ? rows.filter((row) => selection.ids.includes(row.id)) : [];
  const draftCount = ticked.filter((row) => row.status === "draft" && !row.invoiceNumber).length;
  const notDraftCount = ticked.length - draftCount;

  // The one place a bulk answer is turned into something readable. The refusals
  // are named, up to a few, because "4 could not be updated" without saying
  // which is not something anybody can act on.
  const report = (result: InvoiceBulkResult) => {
    if (!result.refused) {
      notify(`${result.succeeded} ${result.succeeded === 1 ? "invoice" : "invoices"} updated.`, { type: "success" });
    } else {
      const reasons = result.results.filter((row) => !row.ok);
      const named = reasons
        .slice(0, 3)
        .map((row) => `${row.number ?? `#${row.id}`}: ${row.reason ?? "refused"}`)
        .join("; ");
      notify(
        `${result.succeeded} of ${result.total} updated. ${reasons.length} left alone — ${named}` +
          (reasons.length > 3 ? ` and ${reasons.length - 3} more.` : ""),
        { type: result.succeeded ? "warning" : "error" },
      );
    }
    onDone();
    onClearSelection();
  };

  const run = (action: InvoiceBulkAction, label: string) => {
    setBusy(label);
    dispatch(
      reqToBulkInvoiceAction({
        data: { selection: payload(), action },
        onSuccess: (result: InvoiceBulkResult) => report(result),
        onFailure: (failure: unknown) => {
          // The list moved under the member: the server refused rather than
          // acting on a different set than the one they were looking at.
          notify(
            isCountChanged(failure)
              ? "The list changed while this was open. Reload and choose again."
              : invoiceErrorMessage(failure, `Couldn't ${label.toLowerCase()} those invoices`),
            { type: "error" },
          );
          if (isCountChanged(failure)) onDone();
        },
      }),
    ).finally(() => setBusy(null));
  };

  // Print and Export are one request that answers a file. Opening a tab per
  // invoice is blocked by popup blockers after the first, and twenty print
  // dialogs is not a usable screen.
  const exportAs = async (format: "zip" | "csv") => {
    setBusy(format);
    try {
      await downloadInvoiceBulkExport(payload(), format);
    } catch (failure) {
      notify(
        isCountChanged(failure)
          ? "The list changed while this was open. Reload and choose again."
          : invoiceErrorMessage(failure, "Couldn't export those invoices"),
        { type: "error" },
      );
    } finally {
      setBusy(null);
    }
  };

  const spinner = (label: string) =>
    busy === label ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-2">
      <span className="text-sm font-medium">
        {allMatching ? `All ${chosen.toLocaleString("en-IN")} matching invoices` : `${chosen} selected`}
      </span>

      {canEmail && (
        <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run({ action: "email" }, "Email")}>
          {spinner("Email") ?? <Mail className="mr-2 size-4" aria-hidden />}
          Email
        </Button>
      )}

      {/* One ZIP of the PDFs, which is also how bulk Print is served: the browser
          opens or prints them from the archive. */}
      {canExport && (
        <Button variant="outline" size="sm" disabled={!!busy} onClick={() => exportAs("zip")}>
          {spinner("zip") ?? <Printer className="mr-2 size-4" aria-hidden />}
          Print / Export PDFs
        </Button>
      )}

      {canExport && (
        <Select
          disabled={!!busy}
          onValueChange={(value) => exportAs(value as "zip" | "csv")}
        >
          <SelectTrigger className="h-8 w-36">
            <SelectValue placeholder="Export as…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="zip">ZIP of PDFs</SelectItem>
            <SelectItem value="csv">CSV</SelectItem>
          </SelectContent>
        </Select>
      )}

      {/* Only the two statuses the API will set in bulk. "Paid" is absent because
          it needs a receipt's amount, date and method, which one shared value
          cannot give many invoices; sending is absent because it runs the
          approval and credit-limit checks per invoice. */}
      {canVoid && (
        <Select
          disabled={!!busy}
          onValueChange={(value) => {
            if (value === "void") setVoidOpen(true);
            else run({ action: "status_update", status: "overdue" }, "Update");
          }}
        >
          <SelectTrigger className="h-8 w-40">
            <SelectValue placeholder="Change status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="overdue">Mark overdue</SelectItem>
            <SelectItem value="void">Void…</SelectItem>
          </SelectContent>
        </Select>
      )}

      {canDelete && (
        <Button
          variant="outline"
          size="sm"
          disabled={!!busy || (selection.mode === "ids" && draftCount === 0)}
          onClick={() => setDeleteOpen(true)}
        >
          {spinner("Delete") ?? <Trash2 className="mr-2 size-4" aria-hidden />}
          Delete drafts
        </Button>
      )}

      {/* Said before the request, not after: a member who ticked twelve rows and
          can only delete three should know that while choosing. */}
      {canDelete && selection.mode === "ids" && notDraftCount > 0 && (
        <span className="text-xs text-muted-foreground">
          {draftCount === 0
            ? "None of these can be deleted — an issued invoice is voided, not deleted."
            : `${notDraftCount} of these ${notDraftCount === 1 ? "is" : "are"} not an unnumbered draft and will be left alone.`}
        </span>
      )}

      <Button variant="ghost" size="sm" disabled={!!busy} onClick={onClearSelection}>
        Clear
      </Button>

      {/* The same dialog the single-invoice void uses, so the reason is required
          in exactly the same way for one invoice or forty. */}
      <InvoiceVoidDialog
        open={voidOpen}
        onOpenChange={setVoidOpen}
        count={chosen}
        // Naming one of many would be wrong, so the dialog's `count` wording is
        // used instead and neither of these is set.
        invoiceNumber={null}
        clientName={null}
        working={busy === "Void"}
        onConfirm={(reason) => {
          setVoidOpen(false);
          run({ action: "status_update", status: "void", reason }, "Void");
        }}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the drafts in this selection?</AlertDialogTitle>
            <AlertDialogDescription>
              Only unnumbered drafts are deleted. An issued invoice, one waiting for approval, or a draft
              that has already taken a number is left alone with a reason — an issued invoice is voided so
              its number stays in the sequence.
              {selection.mode === "ids" && draftCount > 0 && (
                <> {draftCount} of the {ticked.length} selected can be deleted.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDeleteOpen(false);
                run({ action: "delete_drafts" }, "Delete");
              }}
            >
              Delete drafts
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
