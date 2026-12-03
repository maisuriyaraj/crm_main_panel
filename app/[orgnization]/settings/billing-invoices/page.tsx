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
  type InvoiceRow,
  type InvoiceStatusFilter,
} from "@/lib/invoices/types";
import { DEFAULT_PER_PAGE, type ListSort, type PerPage } from "@/lib/lists/types";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { InvoiceStatusBadge, PartlyPaidNote } from "@/components/billing/invoice-status-badge";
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

  const { invoices, pagination, emptyState, hasAnyWithoutFilters, summary, currency, isLoading, error } =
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
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<PerPage>(DEFAULT_PER_PAGE);
  const [sort, setSort] = useState<ListSort>({ sortBy: "issue_date", sortDir: "DESC" });

  const query = useMemo<InvoiceListQuery>(
    () => ({
      search: search.trim() || undefined,
      status,
      client_id: clientId === "all" ? undefined : clientId,
      issue_from: issueFrom || undefined,
      issue_to: issueTo || undefined,
      sort_by: sort.sortBy,
      sort_dir: sort.sortDir,
      page,
      per_page: perPage,
    }),
    [search, status, clientId, issueFrom, issueTo, sort, page, perPage],
  );

  const refresh = useCallback(() => {
    dispatch(reqToGetInvoices({ data: query }));
  }, [dispatch, query]);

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
    setPage(1);
  };

  const hasFilters =
    search.trim() !== "" || status !== "all" || clientId !== "all" || issueFrom !== "" || issueTo !== "";

  const columns: ServerListColumn<InvoiceRow>[] = [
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
        const late = row.status === "overdue" ? daysOverdue(row.dueDate) : 0;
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
      render: (row) => <InvoiceStatusBadge status={row.status} />,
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
                {summary && summary.counts.pendingApproval > 0 ? ` (${summary.counts.pendingApproval})` : ""}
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
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard
            label="Billed"
            help="Everything you have issued: sent, overdue and paid."
            value={formatMinor(summary.billedMinor, summary.currency)}
          />
          <SummaryCard
            label="Paid"
            help={`${summary.counts.paid} paid in full`}
            value={formatMinor(summary.paidMinor, summary.currency)}
          />
          <SummaryCard
            label="Waiting to be paid"
            help={`${summary.counts.sent} sent and not yet due`}
            value={formatMinor(summary.pendingMinor, summary.currency)}
          />
          <SummaryCard
            label="Overdue"
            help={`${summary.counts.overdue} past their due date`}
            value={formatMinor(summary.overdueMinor, summary.currency)}
            tone={summary.overdueMinor > 0 ? "alert" : "normal"}
          />
        </div>
      )}

      {summary && summary.counts.draft > 0 && (
        <p className="text-sm text-muted-foreground">
          Also {summary.counts.draft === 1 ? "1 draft" : `${summary.counts.draft} drafts`} worth{" "}
          {formatMinor(summary.draftMinor, summary.currency)}, which nobody has been billed for yet.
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
            placeholder="Search invoice number or client..."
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

        {hasFilters && (
          <Button variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      <ServerList<InvoiceRow>
        rows={invoices}
        getRowId={(row) => row.id}
        columns={columns}
        isLoading={isLoading}
        pagination={pagination}
        page={page}
        perPage={perPage}
        onPageChange={setPage}
        onPerPageChange={(next) => {
          setPerPage(next);
          setPage(1);
        }}
        sort={sort}
        onSortChange={(sortBy, sortDir) => {
          setSort({ sortBy, sortDir });
          setPage(1);
        }}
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
  tone = "normal",
}: {
  label: string;
  help: string;
  value: string;
  tone?: "normal" | "alert";
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={`text-xl font-semibold tabular-nums ${tone === "alert" ? "text-destructive" : ""}`}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{help}</p>
      </CardContent>
    </Card>
  );
}
