"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, FileText, Info, Pencil, ReceiptText } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearActiveClient,
  reqToGetClient,
  reqToSetClientStatus,
  reqToUpdateClient,
} from "@/lib/store/slices/billingClientsSlice";
import {
  mapClientApiErrorsToForm,
  mapClientFormToApi,
  type ClientFormValues,
} from "@/lib/clients/mappers";
import {
  CLIENT_ERROR,
  PAYMENT_TERMS_SHORT,
  addressLines,
  clientErrorCodeOf,
  clientErrorMatchedOn,
  clientErrorMessage,
  clientErrorTargetOf,
  creditLimitLabel,
  formatMinor,
  type BillingClientDetail,
  type ClientErrorTarget,
  type ClientStatus,
} from "@/lib/clients/types";
// The badge and the status wording are the invoice feature's own, so a status
// reads the same here as it does on the invoice screens.
import type { InvoiceStatus } from "@/lib/invoices/types";
import { buildOrgRoute, invoiceRoute, pageRoutes } from "@/lib/constants";

import { NoAccess } from "@/components/auth/no-access";
import { ClientDuplicateDialog } from "@/components/billing/client-duplicate-dialog";
import { ClientFormDialog, type ClientFormServerError } from "@/components/billing/client-form-dialog";
import { CreditLimitWarning } from "@/components/billing/credit-limit-warning";
import { InvoiceStatusBadge } from "@/components/billing/invoice-status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

// One client (SRS 7.7, BI-CL2): their profile, the CRM lead they came from,
// their invoices and what they still owe.
//
// The invoices, the balance and the credit-limit check are real since the
// invoice feature shipped. One thing is still missing and is said rather than
// implied: there is no single list of everything this client has paid, because
// payments are recorded against one invoice at a time. An empty list would read
// as "never paid", which is a different claim.
export default function BillingClientPage() {
  const { can } = useAuth();
  if (!can("clients.view")) {
    return <NoAccess title="Client" area="billing and invoices" module="invoices" />;
  }
  return <ClientDetail />;
}

function ClientDetail() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string; clientId: string }>();
  const orgSlug = params?.orgnization ?? "";
  const clientId = params?.clientId ?? "";
  const { can } = useAuth();
  const { formatDate } = useDateFormat();
  const canManage = can("clients.manage");

  const { activeClient, isLoadingOne, error } = useAppSelector((state) => state.billingClients);

  const [formOpen, setFormOpen] = useState(false);
  const [serverErrors, setServerErrors] = useState<ClientFormServerError[]>([]);
  const [duplicate, setDuplicate] = useState<{ client: ClientErrorTarget | null; matchedOn: string[] } | null>(null);

  useEffect(() => {
    if (!clientId) return;
    dispatch(reqToGetClient({ data: { id: clientId } }));
    // Dropped on the way out, so the next client never opens showing this one.
    return () => {
      dispatch(clearActiveClient());
    };
  }, [dispatch, clientId]);

  const clientsHref = buildOrgRoute(orgSlug, pageRoutes.billingClients);

  const handleSubmit = (values: ClientFormValues): Promise<boolean> =>
    new Promise((resolve) => {
      setServerErrors([]);
      dispatch(
        reqToUpdateClient({
          data: { id: clientId, values: mapClientFormToApi(values) },
          onSuccess: () => {
            notify("Client saved", { type: "success" });
            resolve(true);
          },
          onFailure: (failure: any) => {
            if (clientErrorCodeOf(failure) === CLIENT_ERROR.alreadyExists) {
              setDuplicate({ client: clientErrorTargetOf(failure), matchedOn: clientErrorMatchedOn(failure) });
              resolve(false);
              return;
            }
            const fieldErrors = mapClientApiErrorsToForm(failure?.response?.data?.errors);
            if (fieldErrors.length) {
              setServerErrors(fieldErrors);
            } else {
              notify(clientErrorMessage(failure, "Couldn't save that client"), { type: "error" });
            }
            resolve(false);
          },
        }),
      );
    });

  const handleToggleStatus = (client: BillingClientDetail) => {
    const next: ClientStatus = client.status === "active" ? "inactive" : "active";
    dispatch(
      reqToSetClientStatus({
        data: { id: client.id, status: next },
        onSuccess: () =>
          notify(next === "active" ? `${client.companyName} is active again` : `${client.companyName} is now inactive`, {
            type: "success",
          }),
        onFailure: (failure: any) => {
          if (clientErrorCodeOf(failure) === CLIENT_ERROR.alreadyExists) {
            setDuplicate({ client: clientErrorTargetOf(failure), matchedOn: clientErrorMatchedOn(failure) });
            return;
          }
          notify(clientErrorMessage(failure, "Couldn't change that client's status"), { type: "error" });
        },
      }),
    );
  };

  if (isLoadingOne && !activeClient) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        <Skeleton className="h-8 w-56" />
        <Card>
          <CardContent className="space-y-4 pt-6">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!activeClient) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        <Button variant="ghost" asChild>
          <Link href={clientsHref}>
            <ArrowLeft className="mr-1 size-4" /> All clients
          </Link>
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t open that client</AlertTitle>
          <AlertDescription>{error ?? "It may have been removed."}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const client = activeClient;
  const billing = addressLines(client.billingAddress);
  const shipping = addressLines(client.shippingAddress);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href={clientsHref}>
            <ArrowLeft className="mr-1 size-4" /> All clients
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{client.companyName}</h1>
            <Badge variant={client.status === "active" ? "secondary" : "outline"}>
              {client.status === "active" ? "Active" : "Inactive"}
            </Badge>
          </div>
          {client.contactPerson && <p className="text-muted-foreground">{client.contactPerson}</p>}
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setFormOpen(true)}>
              <Pencil className="mr-1 size-4" /> Edit
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost">{client.status === "active" ? "Deactivate" : "Activate"}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {client.status === "active"
                      ? `Make ${client.companyName} inactive?`
                      : `Make ${client.companyName} active again?`}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {client.status === "active"
                      ? "They stop being offered on new invoices. Nothing is deleted, and any invoice already raised for them is kept exactly as it is."
                      : "They can be invoiced again and will appear in your active list."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => handleToggleStatus(client)}>
                    {client.status === "active" ? "Make inactive" : "Make active"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>

      {client.status === "inactive" && (
        <Alert>
          <AlertTitle>This client is inactive</AlertTitle>
          <AlertDescription>
            They won&apos;t be offered on a new invoice. Anything already raised for them is kept. Activate them again
            to bill them.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Field label="Email" value={client.email} />
            <Field label="Phone" value={client.phone} />
            <Field label="GSTIN / tax id" value={client.gstin} />
            <Field
              label="Payment terms"
              value={`${PAYMENT_TERMS_SHORT[client.paymentTerms]}${
                client.paymentTermsDays !== null ? ` (${client.paymentTermsDays} days)` : ""
              }`}
            />
            <Field
              label={`Credit limit (${client.creditLimitCurrency})`}
              value={creditLimitLabel(client.creditLimitMinor, client.creditLimitCurrency)}
            />
            <Field label="Tax" value={client.taxExempt ? "Tax exempt" : "Taxed as normal"} />

            <div className="sm:col-span-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Billing address</p>
              {billing.length ? (
                <address className="mt-1 whitespace-pre-line text-sm not-italic">{billing.join("\n")}</address>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Not set</p>
              )}
            </div>

            <div className="sm:col-span-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Shipping address</p>
              {client.shippingSameAsBilling ? (
                <p className="mt-1 text-sm text-muted-foreground">Same as the billing address</p>
              ) : shipping.length ? (
                <address className="mt-1 whitespace-pre-line text-sm not-italic">{shipping.join("\n")}</address>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Not set</p>
              )}
            </div>

            {client.notes && (
              <div className="sm:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</p>
                <p className="mt-1 whitespace-pre-line text-sm">{client.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {/* BI-CL2's link back to the CRM lead this client came from. */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Where this client came from</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {client.sourceLead ? (
                <>
                  <p className="font-medium">{client.sourceLead.name ?? `Lead #${client.sourceLead.id}`}</p>
                  {client.sourceLead.deleted ? (
                    // A deleted lead is named but not linked: the client did come
                    // from it, and a link to a deleted record reads as broken.
                    <p className="text-muted-foreground">
                      Converted from a lead that has since been deleted, so there is nothing left to open.
                    </p>
                  ) : (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`${buildOrgRoute(orgSlug, pageRoutes.leads)}?lead=${client.sourceLead.id}`}>
                        Open the lead <ExternalLink className="ml-1 size-3.5" />
                      </Link>
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">
                  Added by hand, not converted from a lead.
                  {client.createdBy ? ` Added by ${client.createdBy.fullName}.` : ""}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Balance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {/* BI-X4. Every figure in this card is for one currency. Said before
                  them rather than after, so nobody reads "Outstanding" as everything
                  this client owes when they also owe money in another currency. */}
              {client.credit.isPartialView && (
                <Alert>
                  <Info className="size-4" aria-hidden />
                  <AlertTitle>These figures are {client.totals.currency} only</AlertTitle>
                  <AlertDescription>
                    This client has also been invoiced in{" "}
                    {client.credit.excludedCurrencies.join(" and ")}, which is not counted
                    here. Amounts in different currencies are never added together,
                    because the total would be in neither. Their invoices below show each
                    one in its own currency.
                  </AlertDescription>
                </Alert>
              )}
              <div className="space-y-1">
                <Row label="Outstanding" value={formatMinor(client.outstandingBalance, client.totals.currency)} />
                <Row label="Invoiced" value={formatMinor(client.totals.invoicedMinor, client.totals.currency)} />
                <Row label="Paid" value={formatMinor(client.totals.paidMinor, client.totals.currency)} />
                {/* Shown only when a credit note has actually been raised. A credit is
                    not a receipt, so it sits on its own line rather than inside Paid —
                    but Outstanding above is already net of it. */}
                {!!client.totals.creditedMinor && client.totals.creditedMinor > 0 && (
                  <Row
                    label="Credited back"
                    value={formatMinor(client.totals.creditedMinor, client.totals.currency)}
                  />
                )}
                <Row label="Overdue" value={formatMinor(client.totals.overdueMinor, client.totals.currency)} />
                {/* The limit itself is in the Details card above, and the
                    warning below states it again in words; a third copy here
                    would just be a number to reconcile. */}
                {client.credit.hasLimit && (
                  <Row label="Credit left" value={formatMinor(client.credit.availableMinor, client.credit.currency)} />
                )}
              </div>

              {/* BI-CL3's warning, now against a real balance. The same
                  component the invoice form warns with, so the two screens can
                  never disagree about whether a limit is exceeded. */}
              <CreditLimitWarning
                client={client}
                clientName={client.companyName}
                currency={client.credit.currency}
                currentOutstandingMinor={client.credit.outstandingMinor}
                showWhenWithin
                excludedCurrencies={client.credit.excludedCurrencies}
              />

              <p className="text-xs text-muted-foreground">
                {client.totals.invoiceCount > 0
                  ? `From ${client.totals.invoiceCount === 1 ? "1 invoice" : `${client.totals.invoiceCount} invoices`} you have issued them.`
                  : "Nothing has been invoiced to this client yet, so every figure here is zero."}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* BI-CL2's invoices. Real since the invoice feature shipped; the list is
          capped by the API, so the balance figures above are not a sum of it. */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="size-4 text-primary" aria-hidden /> Invoices
          </CardTitle>
          {can("invoices.create") && client.status === "active" && (
            <Button size="sm" asChild>
              <Link href={buildOrgRoute(orgSlug, pageRoutes.invoiceNew)}>New invoice</Link>
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {!client.invoicesAvailable ? (
            // The API's own wording for whatever it cannot answer, rather than a
            // sentence reworded here that could go stale.
            <p className="text-sm text-muted-foreground">
              {client.messages[0] ?? "Invoices for this client cannot be listed right now."}
            </p>
          ) : client.invoices.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-md border border-dashed p-6 text-sm">
              <FileText className="size-6 text-muted-foreground" aria-hidden />
              <div className="space-y-1">
                <p className="font-medium">This client hasn&apos;t been invoiced yet.</p>
                <p className="text-muted-foreground">
                  {client.status === "inactive"
                    ? "They are inactive, so a new invoice can't be raised for them. Make them active again first."
                    : "Raise one and it will show here, with what they still owe."}
                </p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {client.invoices.map((invoice) => (
                <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    {can("invoices.view") ? (
                      <Link
                        href={buildOrgRoute(orgSlug, invoiceRoute(invoice.id))}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {invoice.number ?? "Draft invoice"}
                      </Link>
                    ) : (
                      <span className="font-medium">{invoice.number ?? "Draft invoice"}</span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Issued {formatDate(invoice.issueDate)} · due {formatDate(invoice.dueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <InvoiceStatusBadge status={invoice.status as InvoiceStatus} />
                    <div className="text-right">
                      <p className="tabular-nums">{formatMinor(invoice.totalMinor, invoice.currency)}</p>
                      {invoice.amountPaidMinor > 0 && invoice.balanceMinor > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {formatMinor(invoice.balanceMinor, invoice.currency)} still owed
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Said rather than left as an empty list: a client's payments across
              their invoices are a later feature. A payment against a single
              invoice is recorded on that invoice. */}
          {!client.paymentsAvailable && (
            <p className="text-xs text-muted-foreground">
              Payments are recorded on each invoice. A single list of everything this client has paid is still to come.
            </p>
          )}
        </CardContent>
      </Card>

      <ClientFormDialog
        mode="edit"
        initialClient={client}
        currency={client.creditLimitCurrency}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSubmit={handleSubmit}
        serverErrors={serverErrors}
      />

      <ClientDuplicateDialog
        client={duplicate?.client ?? null}
        matchedOn={duplicate?.matchedOn ?? []}
        open={!!duplicate}
        onOpenChange={(open) => !open && setDuplicate(null)}
        onOpenClient={(id) => {
          setDuplicate(null);
          setFormOpen(false);
          router.push(`${clientsHref}/${id}`);
        }}
      />
    </div>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm">{value || <span className="text-muted-foreground">Not set</span>}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
