"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileSignature, Loader2, Plus } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetQuotes } from "@/lib/store/slices/quotesSlice";
import {
  QUOTE_STATUS_FILTERS,
  type QuoteStatusFilter,
} from "@/lib/quotes/types";
import { formatMinor } from "@/lib/invoices/types";
import { buildOrgRoute, invoiceRoute, pageRoutes, quoteRoute } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { QuoteActions } from "@/components/billing/quote-actions";
import { QuoteExpiredBadge, QuoteStatusBadge } from "@/components/billing/quote-status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// SRS 7.5 (BI-X5): every quote the organization has sent, in one list.
//
// Reading a quote rides on `invoices.view`, not a key of its own: somebody allowed to see
// what a client was billed should see what it was offered, and a separate read key would
// have to be granted alongside it everywhere.
//
// Unlike the credit notes screen there IS a "New quote" button here, because a quote is
// not raised against anything — it is the first document in the story, so this list is
// where one starts.

const PER_PAGE = 25;

// The permission check sits in its own component so the workspace below — and every hook
// and request in it — never runs for somebody who may not read invoices. Checking inside
// the workspace would fire the list request first and show the refusal after.
export default function QuotesPage() {
  const { can } = useAuth();
  if (!can("invoices.view")) {
    return <NoAccess title="Quotes" area="billing and invoices" module="invoices" />;
  }
  return <QuotesWorkspace />;
}

function QuotesWorkspace() {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();
  const { formatDate } = useDateFormat();

  const canDraft = can("quotes.create");

  const { quotes, pagination, isLoading, error } = useAppSelector((state) => state.quotes);

  const [status, setStatus] = useState<QuoteStatusFilter>("all");
  // Expiry is not a status, so it is its own filter rather than a sixth option in the
  // status dropdown: a quote can be expired and still be a draft, or expired and accepted.
  const [expired, setExpired] = useState<"all" | "true" | "false">("all");
  const [page, setPage] = useState(1);

  const query = {
    page,
    limit: PER_PAGE,
    ...(status === "all" ? {} : { status }),
    ...(expired === "all" ? {} : { expired }),
  } as const;

  useEffect(() => {
    dispatch(reqToGetQuotes({ data: { ...query } }));
    // `query` is rebuilt every render, so the primitives it is made of are the real
    // dependencies.
  }, [dispatch, page, status, expired]);

  const refresh = () => dispatch(reqToGetQuotes({ data: { ...query } }));

  const totalPages = pagination?.totalPages ?? 1;

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Quotes</h1>
          <p className="text-sm text-muted-foreground">
            What you have offered clients, before anything is billed. Nothing is owed on a
            quote.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={status}
            onValueChange={(next) => {
              setStatus(next as QuoteStatusFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {QUOTE_STATUS_FILTERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={expired}
            onValueChange={(next) => {
              setExpired(next as "all" | "true" | "false");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Valid and expired</SelectItem>
              <SelectItem value="false">Still valid</SelectItem>
              <SelectItem value="true">Expired</SelectItem>
            </SelectContent>
          </Select>

          {canDraft && (
            <Button asChild>
              <Link href={buildOrgRoute(orgSlug, pageRoutes.quoteNew)}>
                <Plus className="mr-1 size-4" aria-hidden />
                New quote
              </Link>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load your quotes</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quote</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Valid until</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && !quotes.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden />
                    Loading…
                  </TableCell>
                </TableRow>
              )}

              {!isLoading && !quotes.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center">
                    <FileSignature
                      className="mx-auto mb-2 size-6 text-muted-foreground"
                      aria-hidden
                    />
                    <p className="font-medium">
                      {status === "all" && expired === "all"
                        ? "No quotes yet"
                        : "No quotes match that filter"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {status === "all" && expired === "all"
                        ? "A quote is what you offer a client before you bill them. If they accept, it becomes an invoice in one step."
                        : "Try a different filter."}
                    </p>
                  </TableCell>
                </TableRow>
              )}

              {quotes.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={buildOrgRoute(orgSlug, quoteRoute(row.id))}
                        className="font-medium underline"
                      >
                        {row.quoteNumber}
                      </Link>
                      <QuoteStatusBadge status={row.status} />
                      <QuoteExpiredBadge quote={row} />
                    </div>
                    {/* A converted quote's whole point is the invoice it became, so the
                        link to it sits on the row rather than only on the detail page. */}
                    {row.convertedInvoiceId && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Invoiced as{" "}
                        <Link
                          href={buildOrgRoute(orgSlug, invoiceRoute(row.convertedInvoiceId))}
                          className="underline"
                        >
                          this invoice
                        </Link>
                        {row.convertedTotalMinor !== null
                        && row.convertedTotalMinor !== row.totalMinor
                          ? ` for ${formatMinor(row.convertedTotalMinor, row.currency)} — not the quoted figure`
                          : ""}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {row.client?.companyName ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm">{formatDate(row.issueDate)}</TableCell>
                  <TableCell className="text-sm">
                    {row.validUntil ? (
                      formatDate(row.validUntil)
                    ) : (
                      // A quote with no end date is a real choice, not missing data.
                      <span className="text-muted-foreground">No end date</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMinor(row.totalMinor, row.currency)}
                  </TableCell>
                  <TableCell>
                    <QuoteActions quote={row} orgSlug={orgSlug} onChanged={refresh} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
            {pagination ? ` · ${pagination.total} in total` : ""}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
