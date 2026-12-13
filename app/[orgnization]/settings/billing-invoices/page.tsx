"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FileText, Plus, Search, Stamp } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetInvoices, type InvoiceListQuery } from "@/lib/store/slices/invoicesSlice";
import { reqToGetClients } from "@/lib/store/slices/billingClientsSlice";
import {
  INVOICE_STATUS_FILTERS,
  daysOverdue,
  formatMinor,
  formatMinorShort,
  type InvoiceRow,
  type InvoiceStatusFilter,
} from "@/lib/invoices/types";
import {
  DEFAULT_PER_PAGE,
  NO_SELECTION,
  cleanFilters,
  type ListSelection,
  type ListSort,
  type PerPage,
} from "@/lib/lists/types";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { InvoiceBulkBar } from "@/components/billing/invoice-bulk-bar";
import { CreditedBadge } from "@/components/billing/invoice-credit-note";
import { InvoiceStatusBadge, PartlyPaidNote, ViewedBadge } from "@/components/billing/invoice-status-badge";
import { ServerList, type ServerListColumn } from "@/components/shared/server-list";
import { Truncated } from "@/components/shared/field-help";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// The invoices this organization sends its own clients (SRS 7.3, and BI-D1's
// four figures above the list).
//
// Not the OrbitOps invoices the organization receives — those are
// /settings/billing. Two different documents that both call themselves an
// invoice, which is why they have separate screens and separate API paths.
//
// Invoices are not on the shared list contract: an invoice has no owner, so no
// record scope, and therefore no column chooser and no saved views. The API
// answers the same pager and empty state, so the shared list surface carries
// everything else.
const SEARCH_DEBOUNCE_MS = 350;

// Rupees in the box, minor units on the wire. An empty or unparseable box is not a
// bound at all rather than a zero, which would filter everything out.
const toMinorFilter = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const major = Number(trimmed);
  if (!Number.isFinite(major) || major < 0) return undefined;
  return Math.round(major * 100);
};

// What the one search box covers, in the words of the server that does the searching,
// so the placeholder cannot drift from the query. The server sends the field names; a
// screen that invented its own list would eventually lie about them.
const SEARCH_FIELD_LABEL: Record<string, string> = {
  invoice_number: "invoice number",
  notes: "notes",
  "client.company_name": "client name",
  "client.email": "client email",
};

const searchPlaceholder = (fields: string[]): string => {
  const named = fields.map((field) => SEARCH_FIELD_LABEL[field]).filter(Boolean);
  if (!named.length) return "Search invoices...";
  return `Search ${named.join(", ")}...`;
};

export default function InvoicesPage() {
  const { can } = useAuth();
  // `/auth/me` drops every invoices key while billing is off for the
  // organization, so this one check covers the plan, the feature flag and the role.
  if (!can("invoices.view")) {
    return <NoAccess title="Invoices" area="billing and invoices" module="invoices" />;
  }
  return <InvoicesWorkspace />;
}

function InvoicesWorkspace() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();
  // The organization's own date order — DD-MM-YYYY unless it chose otherwise.
  const { formatDate } = useDateFormat();
  const canCreate = can("invoices.create");
  const canApprove = can("invoices.approve");
  const canEmailInvoices = can("invoices.send");
  const canVoidInvoices = can("invoices.void");
  const canDeleteInvoices = can("invoices.delete");

  const { invoices, pagination, emptyState, hasAnyWithoutFilters, summaries, searchFields, isLoading, error } =
    useAppSelector((state) => state.invoices);
  // The client filter's options. The clients list is already fetched this way on
  // its own screen; nothing new was added to the API for this.
  const clients = useAppSelector((state) => state.billingClients.clients);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  // Every status by default: unlike a client or a product, a draft and a sent
  // invoice belong on the same screen.
  const [status, setStatus] = useState<InvoiceStatusFilter>("all");
  const [clientId, setClientId] = useState<string>("all");
  const [issueFrom, setIssueFrom] = useState("");
  const [issueTo, setIssueTo] = useState("");
  // Typed in rupees, sent in paise: nobody filters invoices in paise.
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<PerPage>(DEFAULT_PER_PAGE);
  const [sort, setSort] = useState<ListSort>({ sortBy: "issue_date", sortDir: "DESC" });
  // BI-A3. Dropped whenever the filters, the page or the sort move: a selection
  // made against one list must never be applied to a different one.
  const [selection, setSelection] = useState<ListSelection>(NO_SELECTION);

  const query = useMemo<InvoiceListQuery>(
    () => ({
      search: search.trim() || undefined,
      status,
      client_id: clientId === "all" ? undefined : clientId,
      issue_from: issueFrom || undefined,
      issue_to: issueTo || undefined,
      amount_min: toMinorFilter(amountMin),
      amount_max: toMinorFilter(amountMax),
      sort_by: sort.sortBy,
      sort_dir: sort.sortDir,
      page,
      per_page: perPage,
    }),
    [search, status, clientId, issueFrom, issueTo, amountMin, amountMax, sort, page, perPage],
  );

  // A selection belongs to the list it was made against. The moment the filters or
  // the search move, the rows on screen are a different set, so anything ticked is
  // dropped rather than carried over to invoices the member never looked at.
  useEffect(() => {
    setSelection(NO_SELECTION);
  }, [search, status, clientId, issueFrom, issueTo, amountMin, amountMax]);

  // The server refuses a min above a max, but saying so here means nobody has to send
  // a request to find out.
  const amountRangeBackwards =
    toMinorFilter(amountMin) !== undefined &&
    toMinorFilter(amountMax) !== undefined &&
    (toMinorFilter(amountMin) as number) > (toMinorFilter(amountMax) as number);

  const refresh = useCallback(() => {
    // A backwards range would only come back as a 400, so it is not sent at all.
    if (amountRangeBackwards) return;
    dispatch(reqToGetInvoices({ data: query }));
  }, [dispatch, query, amountRangeBackwards]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The client filter's options, loaded once. Only active clients: an inactive
  // one cannot be invoiced again, and its old invoices are still found by search.
  useEffect(() => {
    if (!clients.length) dispatch(reqToGetClients({ data: { status: "active", per_page: 100 } }));
  }, [clients.length, dispatch]);

  // Typing should not fire a request per keystroke, and a new search always
  // starts at the first page.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const openInvoice = (invoiceId: string) => router.push(buildOrgRoute(orgSlug, invoiceRoute(invoiceId)));

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatus("all");
    setClientId("all");
    setIssueFrom("");
    setIssueTo("");
    setAmountMin("");
    setAmountMax("");
    setPage(1);
    setSelection(NO_SELECTION);
  };

  const awaitingApproval = summaries.reduce((total, row) => total + row.counts.pendingApproval, 0);

  const hasFilters =
    search.trim() !== "" ||
    status !== "all" ||
    clientId !== "all" ||
    issueFrom !== "" ||
    issueTo !== "" ||
    amountMin !== "" ||
    amountMax !== "";

  // The bar itself checks each action's own permission; this only decides whether
  // the tick boxes appear at all.
  const canBulk = canEmailInvoices || canVoidInvoices || canDeleteInvoices;

  // What "everything matching" means, as the server reads it. The search box is
  // deliberately left out: the API refuses a bulk action carrying a text search,
  // because its search spans the client table and a plain WHERE would match a
  // wider set than the rows on screen. Paging and sorting are irrelevant to a
  // bulk action and are left out too.
  const bulkFilters = useMemo(
    () =>
      cleanFilters({
        status: status === "all" ? undefined : status,
        client_id: clientId === "all" ? undefined : clientId,
        issue_from: issueFrom || undefined,
        issue_to: issueTo || undefined,
        amount_min: toMinorFilter(amountMin)?.toString(),
        amount_max: toMinorFilter(amountMax)?.toString(),
      }),
    [status, clientId, issueFrom, issueTo, amountMin, amountMax],
  );

  const columns: ServerListColumn<InvoiceRow>[] = [
    ...(canBulk ? [{ key: "select", header: "", render: () => null } as ServerListColumn<InvoiceRow>] : []),
    {
      key: "invoice_number",
      header: "Invoice",
      sortBy: "invoice_number",
      render: (row) => (
        <div className="min-w-0">
          {/* An unnumbered draft is normal, not missing data: a number is only
              taken when the invoice becomes something the client holds. */}
          <p className="truncate font-medium">{row.invoiceNumber ?? "Not numbered yet"}</p>
          {row.version > 1 && <p className="text-xs text-muted-foreground">Revised {row.version - 1}×</p>}
        </div>
      ),
    },
    {
      key: "client",
      header: "Client",
      render: (row) => (
        <div className="min-w-0">
          <Truncated value={row.client?.companyName ?? "—"} />
          {row.client?.status === "inactive" && <p className="text-xs text-muted-foreground">Inactive client</p>}
        </div>
      ),
    },
    {
      key: "issue_date",
      header: "Issued",
      sortBy: "issue_date",
      render: (row) => <span className="whitespace-nowrap text-sm">{formatDate(row.issueDate)}</span>,
    },
    {
      key: "due_date",
      header: "Due",
      sortBy: "due_date",
      render: (row) => {
        // The stored status, not the badge's: a part-paid invoice shows "Partly paid"
        // but is still late, and how late is read off the column that tracks that.
        const late = row.statusStored === "overdue" ? daysOverdue(row.dueDate) : 0;
        return (
          <div className="whitespace-nowrap">
            <p className="text-sm">{formatDate(row.dueDate)}</p>
            {late > 0 && (
              <p className="text-xs text-destructive">{late === 1 ? "1 day late" : `${late} days late`}</p>
            )}
          </div>
        );
      },
    },
    {
      key: "total_minor",
      header: "Total",
      sortBy: "total_minor",
      className: "text-right",
      render: (row) => (
        <div className="text-right">
          <p className="text-sm tabular-nums">{formatMinor(row.totalMinor, row.currency)}</p>
          <PartlyPaidNote invoice={row} />
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <InvoiceStatusBadge status={row.status} />
          <ViewedBadge invoice={row} />
          {/* Only for an invoice that is part credited: a fully credited one already
              reads "Credited" on the badge beside this. */}
          <CreditedBadge invoice={row} />
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <FileText className="size-6 text-primary" aria-hidden /> Invoices
          </h1>
          <p className="text-sm text-muted-foreground">
            What you have billed your clients.{" "}
            {pagination ? `${pagination.total.toLocaleString("en-IN")} in total.` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* The approval queue is only offered to people who can actually
              approve: for anybody else it would be a list of buttons they
              cannot press. */}
          {canApprove && (
            <Button variant="outline" asChild>
              <Link href={buildOrgRoute(orgSlug, pageRoutes.invoiceApprovals)}>
                <Stamp className="mr-2 size-4" aria-hidden />
                Waiting for approval
                {/* A count of invoices, not an amount, so adding it across currencies
                    is the right thing to do here — two invoices are two invoices
                    whatever they are billed in. */}
                {awaitingApproval > 0 ? ` (${awaitingApproval})` : ""}
              </Link>
            </Button>
          )}
          {canCreate && (
            <Button asChild>
              <Link href={buildOrgRoute(orgSlug, pageRoutes.invoiceNew)}>
                <Plus className="mr-2 size-4" aria-hidden />
                New invoice
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* BI-D1's four figures, over everything the filters match rather than
          over the page: a total that changed when you turned the page would be
          no use to anybody. */}
      {/* BI-D1's four figures, over everything the filters match rather than over the
          page: a total that changed when you turned the page would be no use to
          anybody.

          One set of cards per currency. Two invoices in different currencies are two
          different quantities, so they are shown side by side and never added — an
          organization billing only in rupees simply sees one set. The amounts are in
          the short lakh/crore form, which is how a figure this size is read at a
          glance; the table below gives each one in full. */}
      {summaries.map((totals) => (
        <div key={totals.currency} className="flex flex-col gap-2">
          {summaries.length > 1 && (
            <p className="text-sm font-medium text-muted-foreground">{totals.currency}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              label="Billed"
              help="Everything you have issued: sent, overdue and paid."
              value={formatMinorShort(totals.billedMinor, totals.currency)}
              title={formatMinor(totals.billedMinor, totals.currency)}
            />
            <SummaryCard
              label="Paid"
              help={`Received, including part payments. ${totals.counts.paid} paid in full.`}
              value={formatMinorShort(totals.paidMinor, totals.currency)}
              title={formatMinor(totals.paidMinor, totals.currency)}
            />
            <SummaryCard
              label="Waiting to be paid"
              help={`${totals.counts.sent} sent and not yet due`}
              value={formatMinorShort(totals.pendingMinor, totals.currency)}
              title={formatMinor(totals.pendingMinor, totals.currency)}
            />
            <SummaryCard
              label="Overdue"
              help={`${totals.counts.overdue} past their due date`}
              value={formatMinorShort(totals.overdueMinor, totals.currency)}
              title={formatMinor(totals.overdueMinor, totals.currency)}
              tone={totals.overdueMinor > 0 ? "alert" : "normal"}
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {totals.counts.partial > 0 && (
              <span>
                {totals.counts.partial === 1 ? "1 invoice" : `${totals.counts.partial} invoices`} part
                paid, {formatMinor(totals.partialMinor, totals.currency)} still owed.
              </span>
            )}
            {totals.counts.draft > 0 && (
              <span>
                Also {totals.counts.draft === 1 ? "1 draft" : `${totals.counts.draft} drafts`} worth{" "}
                {formatMinor(totals.draftMinor, totals.currency)}, which nobody has been billed for yet.
              </span>
            )}
            {/* A credit is not money received, so it is said on its own rather than
                folded into Paid. The Waiting and Overdue cards above are already net
                of it, because those are what is still owed. */}
            {totals.creditedMinor > 0 && (
              <span>
                {formatMinor(totals.creditedMinor, totals.currency)} credited back
                {totals.counts.credited > 0 &&
                  `, ${
                    totals.counts.credited === 1
                      ? "1 invoice settled"
                      : `${totals.counts.credited} invoices settled`
                  } by a credit note`}
                .
              </span>
            )}
          </div>
        </div>
      ))}

      {/* BI-X4. The cards above are per currency and complete, which is the point of
          drawing them that way. This says so out loud once there is more than one, so
          nobody reads the first row as the whole business. */}
      {summaries.length > 1 && (
        <p className="text-xs text-muted-foreground">
          These figures are kept separate by currency and never added together —{" "}
          {summaries.map((row) => row.currency).join(", ")}. There is no combined total,
          because adding amounts in different currencies would give a figure in none of
          them.
        </p>
      )}

      {!canCreate && (
        <Alert>
          <AlertTitle>You can look, but not raise an invoice</AlertTitle>
          <AlertDescription>
            Creating an invoice needs the &quot;Create invoices&quot; permission — ask an owner or admin.
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load your invoices</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder={searchPlaceholder(searchFields)}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>

        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value as InvoiceStatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {INVOICE_STATUS_FILTERS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={clientId}
          onValueChange={(value) => {
            setClientId(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Any client" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any client</SelectItem>
            {clients.map((client) => (
              <SelectItem key={client.id} value={client.id}>
                {client.companyName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-end gap-2">
          <div>
            <Label htmlFor="issue-from" className="text-xs text-muted-foreground">
              Issued from
            </Label>
            <Input
              id="issue-from"
              type="date"
              className="w-[150px]"
              value={issueFrom}
              onChange={(event) => {
                setIssueFrom(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div>
            <Label htmlFor="issue-to" className="text-xs text-muted-foreground">
              to
            </Label>
            <Input
              id="issue-to"
              type="date"
              className="w-[150px]"
              value={issueTo}
              onChange={(event) => {
                setIssueTo(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div>
            <Label htmlFor="amount-min" className="text-xs text-muted-foreground">
              Amount from
            </Label>
            <Input
              id="amount-min"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              className="w-[130px]"
              value={amountMin}
              onChange={(event) => {
                setAmountMin(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div>
            <Label htmlFor="amount-max" className="text-xs text-muted-foreground">
              to
            </Label>
            <Input
              id="amount-max"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              placeholder="Any"
              className="w-[130px]"
              value={amountMax}
              onChange={(event) => {
                setAmountMax(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {hasFilters && (
          <Button variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {amountRangeBackwards && (
        <p className="text-sm text-destructive">
          The lowest amount is more than the highest, so nothing is being looked for. Swap them.
        </p>
      )}

      {canBulk && (
        <InvoiceBulkBar
          selection={selection}
          rows={invoices}
          // The same filters the list is showing, so "all matching" means the
          // same set on the server as on screen.
          filters={bulkFilters}
          onDone={refresh}
          onClearSelection={() => setSelection(NO_SELECTION)}
        />
      )}

      <ServerList<InvoiceRow>
        rows={invoices}
        getRowId={(row) => row.id}
        columns={columns}
        isLoading={isLoading}
        pagination={pagination}
        page={page}
        perPage={perPage}
        onPageChange={(next) => {
          setPage(next);
          setSelection(NO_SELECTION);
        }}
        onPerPageChange={(next) => {
          setPerPage(next);
          setPage(1);
          setSelection(NO_SELECTION);
        }}
        sort={sort}
        onSortChange={(sortBy, sortDir) => {
          setSort({ sortBy, sortDir });
          setPage(1);
          setSelection(NO_SELECTION);
        }}
        selection={canBulk ? selection : undefined}
        onSelectionChange={canBulk ? setSelection : undefined}
        emptyState={emptyState}
        noun="invoice"
        nounPlural="invoices"
        hasFilters={hasFilters}
        hasAnyWithoutFilters={hasAnyWithoutFilters}
        onClearFilters={clearFilters}
        createAction={
          canCreate
            ? { label: "New invoice", onClick: () => router.push(buildOrgRoute(orgSlug, pageRoutes.invoiceNew)) }
            : undefined
        }
        onRowClick={(row) => openInvoice(row.id)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  help,
  value,
  title,
  tone = "normal",
}: {
  label: string;
  help: string;
  value: string;
  // The amount in full, for the hover: the card is rounded on purpose, and somebody
  // who wants the exact figure should not have to go looking for it.
  title?: string;
  tone?: "normal" | "alert";
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p
          title={title}
          className={`text-xl font-semibold tabular-nums ${tone === "alert" ? "text-destructive" : ""}`}
        >
          {value}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{help}</p>
      </CardContent>
    </Card>
  );
}
