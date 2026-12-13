"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { clearActiveQuote, reqToGetQuote } from "@/lib/store/slices/quotesSlice";
import { totalsFromQuote } from "@/lib/quotes/mappers";
import { QUOTE_STATUS_HELP, type QuoteStatus } from "@/lib/quotes/types";
import { formatMinor, formatQuantity, lineTaxLabel } from "@/lib/invoices/types";
import { PRODUCT_UNIT_SHORT } from "@/lib/products/types";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { QuoteActions } from "@/components/billing/quote-actions";
import { QuoteExpiredBadge, QuoteStatusBadge } from "@/components/billing/quote-status-badge";
import { InvoiceTotals } from "@/components/billing/invoice-totals";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// One quote: what was offered, to whom, on what terms, and what became of it.
//
// There is no payment block, no balance and no "overdue" anywhere on this page, because
// nothing is owed on a quote. What takes their place is the state of the offer — whether
// it still stands, what the client said, and the invoice it became if it was taken up.

export default function QuotePage() {
  const { can } = useAuth();
  const params = useParams<{ orgnization: string; quoteId: string }>();

  if (!can("invoices.view")) {
    return <NoAccess title="Quote" area="billing and invoices" module="invoices" />;
  }

  return (
    <QuoteWorkspace
      quoteId={params?.quoteId ?? ""}
      orgSlug={params?.orgnization ?? ""}
    />
  );
}

function QuoteWorkspace({ quoteId, orgSlug }: { quoteId: string; orgSlug: string }) {
  const dispatch = useAppDispatch();
  const { formatDate } = useDateFormat();
  const { activeQuote: quote, isLoadingOne, error } = useAppSelector((state) => state.quotes);

  useEffect(() => {
    dispatch(reqToGetQuote({ data: { id: quoteId } }));
    // Cleared on the way out so the next quote opened does not show this one's figures for
    // a moment while its own are loading.
    return () => {
      dispatch(clearActiveQuote());
    };
  }, [dispatch, quoteId]);

  if (isLoadingOne && !quote) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading…
      </div>
    );
  }

  if (error && !quote) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load that quote</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!quote) return null;

  const totals = totalsFromQuote(quote);

  return (
    <div className="flex flex-col gap-4 p-6">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href={buildOrgRoute(orgSlug, pageRoutes.quotes)}>
          <ArrowLeft className="mr-1 size-4" aria-hidden />
          All quotes
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{quote.quoteNumber}</h1>
            <QuoteStatusBadge status={quote.status} />
            <QuoteExpiredBadge quote={quote} />
          </div>
          <p className="text-sm text-muted-foreground">
            {QUOTE_STATUS_HELP[quote.status as QuoteStatus]
              ?? "This quote is in a state this screen doesn't know about."}
          </p>
        </div>
        <QuoteActions
          quote={quote}
          orgSlug={orgSlug}
          showEdit
          onChanged={() => dispatch(reqToGetQuote({ data: { id: quoteId } }))}
        />
      </div>

      {/* The one fact that outranks everything else on the page: this offer became a
          bill, so the bill is where the money is and this is only the record of what was
          offered. */}
      {quote.convertedInvoiceId && (
        <Alert>
          <AlertTitle>This quote became an invoice</AlertTitle>
          <AlertDescription className="space-y-1">
            <p>
              <Link
                href={buildOrgRoute(orgSlug, invoiceRoute(quote.convertedInvoiceId))}
                className="font-medium underline"
              >
                Open the invoice
              </Link>
              {quote.convertedAt ? ` · raised ${formatDate(quote.convertedAt)}` : ""}
            </p>
            {quote.convertedTotalMinor !== null
              && quote.convertedTotalMinor !== quote.totalMinor && (
                <p>
                  The invoice came to{" "}
                  <span className="font-semibold tabular-nums">
                    {formatMinor(quote.convertedTotalMinor, quote.currency)}
                  </span>
                  , not the {formatMinor(quote.totalMinor, quote.currency)} quoted — tax is
                  charged at the rates in force on the day of the invoice.
                </p>
              )}
          </AlertDescription>
        </Alert>
      )}

      {quote.expired && quote.status !== "converted" && (
        <Alert variant="warning">
          <AlertTitle>This offer has run out</AlertTitle>
          <AlertDescription>
            It stopped being valid on {formatDate(quote.validUntil)}. You can still record
            an acceptance or invoice it — check the prices still work for you first.
          </AlertDescription>
        </Alert>
      )}

      {quote.status === "rejected" && (
        <Alert>
          <AlertTitle>The client said no</AlertTitle>
          <AlertDescription>
            {quote.rejectedAt ? `Recorded ${formatDate(quote.rejectedAt)}. ` : ""}
            {quote.declineReason ? `Their reason: "${quote.declineReason}"` : "No reason was given."}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>What was offered</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Tax</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quote.lineItems.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>
                      <p className="font-medium">{line.description}</p>
                      {line.hsnSacCode && (
                        <p className="text-xs text-muted-foreground">
                          HSN/SAC {line.hsnSacCode}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQuantity(line.quantity)}
                      {line.unit ? ` ${PRODUCT_UNIT_SHORT[line.unit]}` : ""}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMinor(line.rateMinor, quote.currency)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {lineTaxLabel(line)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMinor(line.lineTotalMinor, quote.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Fact label="Client" value={quote.client?.companyName ?? "—"} />
              {quote.client?.email && <Fact label="Email" value={quote.client.email} />}
              <Fact label="Quote date" value={formatDate(quote.issueDate)} />
              <Fact
                label="Valid until"
                value={quote.validUntil ? formatDate(quote.validUntil) : "No end date"}
              />
              {quote.sentAt && <Fact label="Sent" value={formatDate(quote.sentAt)} />}
              {quote.acceptedAt && <Fact label="Accepted" value={formatDate(quote.acceptedAt)} />}
              {quote.currency !== "INR" && <Fact label="Currency" value={quote.currency} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>What it comes to</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <InvoiceTotals totals={totals} currency={quote.currency} />
              {/* Said on the saved quote as well as on the form: whoever reads this later
                  needs to know the figure is a forecast, not a filing. */}
              {quote.taxIndicative && quote.status !== "converted" && (
                <p className="text-xs text-muted-foreground">
                  The tax here is indicative. Nothing is filed from a quote — it is worked
                  out again at the rates in force on the day this becomes an invoice.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {(quote.notes || quote.terms) && (
        <Card>
          <CardHeader>
            <CardTitle>Notes and terms</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {quote.notes && (
              <div>
                <p className="font-medium">Notes</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{quote.notes}</p>
              </div>
            )}
            {quote.terms && (
              <div>
                <p className="font-medium">Terms</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{quote.terms}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
