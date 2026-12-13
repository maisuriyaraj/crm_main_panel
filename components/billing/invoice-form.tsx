"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2, Save, Send, Stamp } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateInvoice,
  reqToSubmitInvoice,
  reqToUpdateInvoice,
} from "@/lib/store/slices/invoicesSlice";
import { reqToGetBillingCompany, reqToGetTaxRates } from "@/lib/store/slices/billingSettingsSlice";
import { computeTotals, dueDateFor, resolveTax, todayIso } from "@/lib/invoices/calc";
import {
  emptyInvoiceForm,
  invoiceToFormValues,
  isBlankLine,
  mapInvoiceApiErrorsToForm,
  mapInvoiceFormToApi,
  type InvoiceFormValues,
} from "@/lib/invoices/mappers";
import {
  creditLimitRefusalOf,
  formatMinor,
  invoiceErrorMessage,
  isCreditLimitRefusal,
  majorToMinor,
  parseQuantity,
  PLAN_CURRENCIES,
  PLAN_CURRENCY_LABEL,
  type CreditLimitRefusal,
  type InvoiceDetail,
} from "@/lib/invoices/types";
import { PAYMENT_TERM_DAYS, type BillingClient } from "@/lib/clients/types";
import { buildOrgRoute, invoiceRoute } from "@/lib/constants";

import { ClientPicker } from "@/components/billing/client-picker";
import { CreditLimitWarning } from "@/components/billing/credit-limit-warning";
import { InvoiceLineItems, type LineError } from "@/components/billing/invoice-line-items";
import { InvoiceTemplatePicker } from "@/components/billing/invoice-template-picker";
import { InvoiceTotals } from "@/components/billing/invoice-totals";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// The invoice form (SRS 7.3, BI-C1 to BI-C8). One component for a new invoice
// and for editing one, because they are the same form: what differs is what the
// buttons promise, which is said on the buttons.
//
// Two things on this screen are worked out here rather than waited for:
//   - the totals and the GST split, so they move while somebody types;
//   - the due date, from the client's payment terms, the moment a client is picked.
// Both follow the server's own rules, and what gets saved is whatever the server
// worked out. If the two ever disagree, the server is right.
//
// Everything else is reused: the client picker and its "+ New client" are the
// clients feature's, the item picker is the products feature's, and the
// credit-limit warning and its confirm dialog were already built for BI-CL3.

type SaveAction = "draft" | "send";

export function InvoiceForm({ invoice }: { invoice?: InvoiceDetail }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const orgSlug = params?.orgnization ?? "";
  const { can } = useAuth();
  const { formatDate } = useDateFormat();
  const canSend = can("invoices.send");

  const { isSaving, isActing } = useAppSelector((state) => state.invoices);
  const { company, taxRates } = useAppSelector((state) => state.billingSettings);

  const isEdit = !!invoice;
  // A sent invoice can still be corrected, and doing so is recorded as a
  // revision and re-sends the corrected copy. Said plainly before anything is
  // typed, not after it is saved.
  const writesVersion = invoice?.actions.editWritesVersion === true;

  const [values, setValues] = useState<InvoiceFormValues>(() =>
    invoice ? invoiceToFormValues(invoice) : emptyInvoiceForm(company?.defaultCurrency ?? null),
  );
  // The client as picked, for the due date and the credit limit. On an edit it
  // starts as the one already on the invoice.
  const [client, setClient] = useState<{
    id: string;
    companyName: string;
    contactPerson: string | null;
    gstin: string | null;
    taxExempt: boolean;
    billingAddress: { state?: string | null; country?: string | null } | null;
    creditLimitMinor: number | null;
    paymentTermsDays: number | null;
  } | null>(
    invoice?.client
      ? {
          id: invoice.client.id,
          companyName: invoice.client.companyName,
          contactPerson: invoice.client.contactPerson,
          gstin: invoice.client.gstin,
          taxExempt: invoice.client.taxExempt,
          billingAddress: invoice.client.billingAddress,
          creditLimitMinor: invoice.credit?.limitMinor ?? null,
          paymentTermsDays: invoice.client.paymentTerms ? PAYMENT_TERM_DAYS[invoice.client.paymentTerms] : null,
        }
      : null,
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [lineErrors, setLineErrors] = useState<LineError[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  // BI-CL3: the credit-limit refusal, with the server's own figures, and what to
  // do once somebody says go ahead anyway.
  const [overLimit, setOverLimit] = useState<{ refusal: CreditLimitRefusal; invoiceId: string } | null>(null);
  // Whether the currency control has been opened on an invoice that is in the
  // organization's own currency. Nothing is hidden once the invoice is foreign.
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  // The seller's details and the organization's tax rates. Both are read once:
  // the GST split needs the seller's state, and the lines need the rate list.
  useEffect(() => {
    if (!company) dispatch(reqToGetBillingCompany({}));
    if (!taxRates.length) dispatch(reqToGetTaxRates({}));
  }, [company, dispatch, taxRates.length]);

  // BI-C3: today, in the person's own day. The server dates an invoice in the
  // organization's time zone and answers what it decided, which the form then
  // shows — so a few hours' difference corrects itself on save rather than being
  // argued about here.
  useEffect(() => {
    if (!isEdit && !values.issueDate) {
      setValues((current) => ({ ...current, issueDate: todayIso() }));
    }
  }, [isEdit, values.issueDate]);

  // The seller's details are fetched after the first render, so a new invoice starts
  // with an empty currency and fills in once they arrive. Only ever filled in while it
  // is still empty, so this can never overwrite a currency somebody picked.
  useEffect(() => {
    if (!isEdit && !values.currency && company?.defaultCurrency) {
      setValues((current) =>
        current.currency ? current : { ...current, currency: company.defaultCurrency },
      );
    }
  }, [company?.defaultCurrency, isEdit, values.currency]);

  // The organization's own currency: what an invoice is in unless somebody says
  // otherwise, and what an exchange rate is a rate INTO.
  const baseCurrency = company?.defaultCurrency ?? "INR";
  // What this invoice is actually in. The form's own value while it is a draft being
  // typed; on a sent invoice the stored one, which can no longer change.
  const currency = values.currency || invoice?.currency || baseCurrency;
  const isForeignCurrency = !!currency && currency !== baseCurrency;
  // Currency and rate are part of what the client is holding, so they are fixed once
  // the invoice has gone out — the same rule as the invoice number. Trying anyway is
  // refused with INVOICE_CURRENCY_FIXED, so the fields are locked rather than letting
  // somebody type into them and be told no.
  const currencyLocked = isEdit && !!invoice?.sentAt;

  // What is wrong with the rate box, in the same two cases the server refuses:
  // a foreign currency with no usable rate (INVOICE_EXCHANGE_RATE_REQUIRED), and the
  // organization's own currency with a rate typed anyway (INVOICE_EXCHANGE_RATE_NOT_NEEDED,
  // which is a refusal rather than a shrug, so the box must be cleared).
  // Shown when this invoice already is in another currency (so the figures need
  // explaining), or when somebody asked to change it. An organization that only bills
  // at home never sees the control, just the quiet link that opens it.
  const showCurrencyPicker = isForeignCurrency || currencyPickerOpen;

  const rateTyped = String(values.exchangeRate).replace(/,/g, "").trim();
  const rateNumber = rateTyped ? Number(rateTyped) : null;
  const exchangeRateProblem: string | null = (() => {
    if (isForeignCurrency) {
      if (!rateTyped) return `Enter how many ${baseCurrency} one ${currency} is worth.`;
      if (rateNumber === null || !Number.isFinite(rateNumber)) return "That doesn't read as a number.";
      if (rateNumber <= 0) return "The rate has to be more than zero.";
      return null;
    }
    if (rateTyped) {
      return `This invoice is in ${baseCurrency}, your own currency, so it takes no exchange rate. Clear this box.`;
    }
    return null;
  })();
  // A client with no terms of its own falls back to the organization's default,
  // then to the SRS's 30 days — the same chain the server follows.
  const fallbackTermDays = company?.defaultPaymentTermsDays ?? 30;

  // BI-C6, as the form can see it. On an invoice that has already gone out, the
  // stored answer stands: nothing is re-costed once a client holds a copy.
  const liveTax = useMemo(
    () =>
      resolveTax(
        { country: company?.country ?? null, stateCode: company?.stateCode ?? null },
        client
          ? { gstin: client.gstin, taxExempt: client.taxExempt, billingAddress: client.billingAddress }
          : null,
      ),
    [client, company?.country, company?.stateCode],
  );

  const taxMode = isEdit && invoice && invoice.status !== "draft" ? invoice.tax.mode : liveTax.mode;

  const totals = useMemo(
    () =>
      computeTotals({
        lines: values.lines.filter((line) => !isBlankLine(line)).map((line) => ({
          quantity: parseQuantity(line.quantity) || 1,
          rateMinor: majorToMinor(line.rate),
          discountMinor: majorToMinor(line.discount),
          // Basis points, which is what the server stores and what the slab
          // grouping needs: 18% is 1800.
          taxRateBp: line.taxRatePercent === null ? null : Math.round(line.taxRatePercent * 100),
        })),
        discountMinor: majorToMinor(values.discount),
        shippingMinor: majorToMinor(values.shipping),
        taxMode,
        roundOffApplied: values.roundOffApplied,
      }),
    [taxMode, values.discount, values.lines, values.roundOffApplied, values.shipping],
  );

  // Line totals for the rows, in the order they are on screen — including the
  // blank ones, which show nothing but must not shift the others along.
  const lineTotals = useMemo(() => {
    const filled = totals.lineTotals.slice();
    return values.lines.map((line) => (isBlankLine(line) ? 0 : filled.shift() ?? 0));
  }, [totals.lineTotals, values.lines]);

  const filledLines = values.lines.filter((line) => !isBlankLine(line));

  // What a draft is still missing before it could be sent. The same three
  // conditions the API checks, so a greyed button and a refusal can never
  // disagree.
  const blocking = liveTax.warnings.filter((warning) => warning.blocking);
  const sendBlockedReason = !client
    ? "Pick a client first."
    : filledLines.length === 0
      ? "Add at least one line."
      : totals.totalMinor <= 0
        ? "This invoice comes to nothing, so there is nothing to send."
        : blocking.length > 0
          ? blocking[0].message
          : null;

  // BI-C8: what the second button actually does is the organization's setting,
  // not a guess. On a new invoice the setting is read from the billing company.
  const requiresApproval = invoice?.requiresApproval ?? company?.requireApproval ?? false;
  const sendLabel = requiresApproval ? "Save & submit for approval" : "Save & send";

  const setClientFromPicker = (picked: BillingClient) => {
    setClient({
      id: picked.id,
      companyName: picked.companyName,
      contactPerson: picked.contactPerson,
      gstin: picked.gstin,
      taxExempt: picked.taxExempt,
      billingAddress: picked.billingAddress,
      creditLimitMinor: picked.creditLimitMinor,
      paymentTermsDays: picked.paymentTermsDays,
    });
    // BI-C3: the due date follows the client's payment terms the moment they are
    // picked, and stays editable. Only moved when it has not been set by hand —
    // changing a date somebody typed would be rude.
    setValues((current) => ({
      ...current,
      clientId: picked.id,
      dueDate:
        current.dueDate && isEdit
          ? current.dueDate
          : dueDateFor(current.issueDate || todayIso(), picked.paymentTermsDays, fallbackTermDays),
    }));
    setFieldErrors((current) => ({ ...current, client_id: "" }));
  };

  const setIssueDate = (issueDate: string) => {
    setValues((current) => ({
      ...current,
      issueDate,
      // The due date moves with the issue date for as long as it is still the
      // one the terms worked out. Somebody who typed their own date keeps it.
      dueDate:
        !current.dueDate ||
        current.dueDate ===
          dueDateFor(current.issueDate || todayIso(), client?.paymentTermsDays ?? null, fallbackTermDays)
          ? dueDateFor(issueDate, client?.paymentTermsDays ?? null, fallbackTermDays)
          : current.dueDate,
    }));
  };

  const applyServerErrors = (failure: any): boolean => {
    const errors = mapInvoiceApiErrorsToForm(failure?.response?.data?.errors);
    if (!errors.length) return false;

    const fields: Record<string, string> = {};
    const lines: LineError[] = [];
    errors.forEach((error) => {
      const parts = error.path.split(".");
      if (parts[0] === "line_items" && parts.length >= 3) {
        lines.push({ index: Number(parts[1]), field: parts.slice(2).join("."), message: error.message });
      } else {
        fields[error.path] = error.message;
      }
    });
    setFieldErrors(fields);
    setLineErrors(lines);
    return true;
  };

  // The detail page is where everything about an invoice lives, so a save lands
  // there rather than leaving somebody on a form they have finished with.
  const goToInvoice = (saved: InvoiceDetail) =>
    router.push(buildOrgRoute(orgSlug, invoiceRoute(saved.id)));

  // Saving. A draft save and a send are the same save followed by one more call,
  // so the invoice is never left half-made: it exists as a draft either way, and
  // a refused send leaves a draft somebody can fix.
  const save = async (action: SaveAction) => {
    setFieldErrors({});
    setLineErrors([]);
    setFormError(null);

    if (!values.clientId) {
      setFieldErrors({ client_id: "Choose a client for this invoice." });
      return;
    }
    if (filledLines.length === 0) {
      setFormError("Add at least one line before saving.");
      return;
    }
    // The same rule the server applies, said here so the person is told in the field
    // rather than by a refused save. The server still checks it: this is the courtesy,
    // not the guard.
    if (!currencyLocked && exchangeRateProblem) {
      setFieldErrors({ exchange_rate: exchangeRateProblem });
      return;
    }

    // A sent invoice's currency and rate are fixed, so they are left out of the patch
    // rather than sent back unchanged — the server refuses them either way.
    const body = mapInvoiceFormToApi(values, { baseCurrency, omitCurrency: currencyLocked });

    const saved = await new Promise<InvoiceDetail | null>((resolve) => {
      const onFailure = (failure: any) => {
        if (!applyServerErrors(failure)) {
          setFormError(invoiceErrorMessage(failure, "Couldn't save that invoice"));
        }
        resolve(null);
      };
      const onSuccess = (result: InvoiceDetail) => resolve(result);

      if (invoice) dispatch(reqToUpdateInvoice({ data: { id: invoice.id, values: body }, onSuccess, onFailure }));
      else dispatch(reqToCreateInvoice({ data: body, onSuccess, onFailure }));
    });

    if (!saved) return;

    if (action === "draft") {
      notify(
        writesVersion
          ? `Invoice updated. The client has been sent the corrected copy.`
          : isEdit
            ? "Draft saved"
            : "Draft saved. It has no number yet — one is taken when you send it.",
        { type: "success" },
      );
      goToInvoice(saved);
      return;
    }

    await send(saved.id, false);
  };

  // BI-C8's "Save & Send", and BI-CL3's warning in front of it. The first
  // attempt is refused with the figures when the client would go over their
  // limit; the same call with `confirmOverLimit` goes ahead and records who
  // decided to.
  const send = async (invoiceId: string, confirmOverLimit: boolean) => {
    await new Promise<void>((resolve) => {
      dispatch(
        reqToSubmitInvoice({
          data: { id: invoiceId, confirmOverLimit },
          onSuccess: (result) => {
            setOverLimit(null);
            notify(
              result.outcome?.sent
                ? result.client?.email
                  ? `Invoice ${result.invoiceNumber ?? ""} sent to ${result.client.email}`.trim()
                  : `Invoice ${result.invoiceNumber ?? ""} marked as sent. This client has no email address, so nothing was emailed.`.trim()
                : "Submitted for approval. Someone with approval rights has to approve it before it goes out.",
              { type: "success" },
            );
            goToInvoice(result);
            resolve();
          },
          onFailure: (failure: any) => {
            if (isCreditLimitRefusal(failure)) {
              const refusal = creditLimitRefusalOf(failure);
              if (refusal) {
                setOverLimit({ refusal, invoiceId });
                resolve();
                return;
              }
            }
            // The draft is saved either way, so a refusal here is not lost work.
            setFormError(invoiceErrorMessage(failure, "The invoice was saved as a draft, but couldn't be sent"));
            resolve();
          },
        }),
      );
    });
  };

  const busy = isSaving || isActing;

  return (
    <div className="flex flex-col gap-4">
      {writesVersion && (
        <Alert variant="warning">
          <AlertTitle>This invoice has already gone to the client</AlertTitle>
          <AlertDescription>
            Saving it records a revision against it (this would be revision {invoice!.version + 1}) and emails the
            client the corrected copy, because the one they are holding would otherwise be wrong.
          </AlertDescription>
        </Alert>
      )}

      {formError && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t save this invoice</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Who and when</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Client</Label>
                <ClientPicker
                  value={values.clientId}
                  onSelect={setClientFromPicker}
                  selectedClient={client}
                  disabled={busy}
                  error={fieldErrors.client_id || undefined}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invoice-number">Invoice number</Label>
                <Input
                  id="invoice-number"
                  value={values.invoiceNumber}
                  disabled={busy || (isEdit && invoice!.status !== "draft")}
                  placeholder={invoice?.numberPreview ?? "Taken when you send it"}
                  onChange={(event) => setValues((current) => ({ ...current, invoiceNumber: event.target.value }))}
                />
                {/* BI-C2. A draft deliberately has no number: numbers come from
                    a gapless yearly counter, so numbering every draft save would
                    leave gaps nobody could explain. */}
                <p className="text-xs text-muted-foreground">
                  {isEdit && invoice!.status !== "draft"
                    ? "This invoice has gone to the client, so its number can't change — it's their reference for it."
                    : invoice?.numberPreview
                      ? `Left empty, this becomes ${invoice.numberPreview} when you send it. You can type your own instead.`
                      : "Left empty, the next number is taken when you send it. You can type your own instead."}
                </p>
                {fieldErrors.invoice_number && (
                  <p className="text-xs text-destructive">{fieldErrors.invoice_number}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="issue-date">Issue date</Label>
                  <Input
                    id="issue-date"
                    type="date"
                    value={values.issueDate}
                    disabled={busy}
                    onChange={(event) => setIssueDate(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">{formatDate(values.issueDate)}</p>
                  {fieldErrors.issue_date && <p className="text-xs text-destructive">{fieldErrors.issue_date}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="due-date">Due date</Label>
                  <Input
                    id="due-date"
                    type="date"
                    value={values.dueDate}
                    disabled={busy}
                    onChange={(event) => setValues((current) => ({ ...current, dueDate: event.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    {formatDate(values.dueDate)}
                    {client?.paymentTermsDays !== null && client?.paymentTermsDays !== undefined
                      ? ` · from this client's terms (${client.paymentTermsDays} days)`
                      : client
                        ? ` · this client has no terms set, so ${fallbackTermDays} days`
                        : ""}
                  </p>
                  {fieldErrors.due_date && <p className="text-xs text-destructive">{fieldErrors.due_date}</p>}
                </div>
              </div>

              {/* BI-X4. Hidden entirely for an organization that only ever bills in
                  its own currency — which is most of them — because a selector with
                  one real answer is a question nobody needed asking. It appears once
                  this invoice is in another currency, or once somebody opens it to
                  change that. */}
              {showCurrencyPicker ? (
                <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="invoice-currency">Currency</Label>
                    <Select
                      value={currency}
                      disabled={busy || currencyLocked}
                      onValueChange={(next) =>
                        setValues((current) => ({
                          ...current,
                          currency: next,
                          // Back to the organization's own currency, the rate is
                          // cleared: the server refuses one here, and leaving a stale
                          // number behind would turn a correct edit into a refusal.
                          exchangeRate: next === baseCurrency ? "" : current.exchangeRate,
                        }))
                      }
                    >
                      <SelectTrigger id="invoice-currency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLAN_CURRENCIES.map((code) => (
                          <SelectItem key={code} value={code}>
                            {code} · {PLAN_CURRENCY_LABEL[code]}
                            {code === baseCurrency ? " (yours)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {currencyLocked
                        ? "This invoice has gone to the client, so its currency can't change — it's part of what they're holding."
                        : isForeignCurrency
                          ? `Every figure on this invoice is in ${currency}. Nothing is converted.`
                          : `Your own currency. Totals and tax are worked out in ${baseCurrency}.`}
                    </p>
                    {fieldErrors.currency && <p className="text-xs text-destructive">{fieldErrors.currency}</p>}
                  </div>

                  {/* Only for a currency that is not the organization's own: that is
                      the one case the server needs a rate for, and the one case it
                      refuses to be given one outside of. */}
                  {isForeignCurrency && (
                    <div className="space-y-1.5">
                      <Label htmlFor="exchange-rate">
                        Exchange rate · 1 {currency} = ? {baseCurrency}
                      </Label>
                      <Input
                        id="exchange-rate"
                        inputMode="decimal"
                        value={values.exchangeRate}
                        disabled={busy || currencyLocked}
                        placeholder="83.50"
                        aria-invalid={!currencyLocked && !!exchangeRateProblem}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, exchangeRate: event.target.value }))
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        {currencyLocked
                          ? "Fixed, because this invoice has been sent. It is the rate as it stood that day."
                          : "The rate the day you raise this invoice. It is kept for your reporting only — no total, tax or balance is worked out from it."}
                      </p>
                      {/* The field's own complaint takes precedence over the server's:
                          it is the one the person can act on without saving first. */}
                      {!currencyLocked && exchangeRateProblem ? (
                        <p className="text-xs text-destructive">{exchangeRateProblem}</p>
                      ) : (
                        fieldErrors.exchange_rate && (
                          <p className="text-xs text-destructive">{fieldErrors.exchange_rate}</p>
                        )
                      )}
                    </div>
                  )}
                </div>
              ) : (
                !isForeignCurrency && (
                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      disabled={busy}
                      onClick={() => setCurrencyPickerOpen(true)}
                    >
                      Bill this in another currency
                    </Button>
                  </div>
                )
              )}

              {/* BI-X3. Which look this invoice gets. Locked once it has been sent:
                  the look is frozen onto the invoice at that moment, so changing it
                  afterwards would say something untrue about the copy the client
                  holds. */}
              <div className="sm:col-span-2">
                <InvoiceTemplatePicker
                  value={values.templateChoice}
                  disabled={busy || !!invoice?.sentAt}
                  onChange={(next) => setValues((current) => ({ ...current, templateChoice: next }))}
                />
                {invoice?.sentAt && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {invoice.templateName
                      ? `Sent with “${invoice.templateName}”. That copy is frozen, so this can't change.`
                      : "Sent with the built-in look. That copy is frozen, so this can't change."}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">What you are billing for</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceLineItems
                lines={values.lines}
                lineTotals={lineTotals}
                currency={currency}
                taxRates={taxRates}
                disabled={busy}
                errors={lineErrors}
                onChange={(lines) => setValues((current) => ({ ...current, lines }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Discount, shipping, notes and terms</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-discount">Discount on the whole invoice</Label>
                  <Input
                    id="invoice-discount"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    className="tabular-nums"
                    placeholder="0.00"
                    value={values.discount}
                    disabled={busy}
                    onChange={(event) => setValues((current) => ({ ...current, discount: event.target.value }))}
                  />
                  {fieldErrors.discount_minor && (
                    <p className="text-xs text-destructive">{fieldErrors.discount_minor}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="invoice-shipping">Shipping charge</Label>
                  <Input
                    id="invoice-shipping"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    className="tabular-nums"
                    placeholder="0.00"
                    value={values.shipping}
                    disabled={busy}
                    onChange={(event) => setValues((current) => ({ ...current, shipping: event.target.value }))}
                  />
                  {fieldErrors.shipping_minor && (
                    <p className="text-xs text-destructive">{fieldErrors.shipping_minor}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
                <div className="min-w-0">
                  <Label htmlFor="round-off">Round the total to the nearest {currency === "INR" ? "rupee" : "unit"}</Label>
                  <p className="text-xs text-muted-foreground">
                    Shown as its own &quot;Round off&quot; line on the invoice, the way a GST invoice usually does it.
                  </p>
                </div>
                <Switch
                  id="round-off"
                  checked={values.roundOffApplied}
                  disabled={busy}
                  onCheckedChange={(checked) => setValues((current) => ({ ...current, roundOffApplied: checked }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invoice-notes">Notes for the client</Label>
                <Textarea
                  id="invoice-notes"
                  rows={3}
                  value={values.notes}
                  disabled={busy}
                  placeholder="Anything you want on the invoice — a purchase order number, a thank you."
                  onChange={(event) => setValues((current) => ({ ...current, notes: event.target.value }))}
                />
                {fieldErrors.notes && <p className="text-xs text-destructive">{fieldErrors.notes}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invoice-terms">Terms</Label>
                <Textarea
                  id="invoice-terms"
                  rows={3}
                  value={values.terms}
                  disabled={busy}
                  placeholder="Payment terms, late fees, anything that should appear at the bottom."
                  onChange={(event) => setValues((current) => ({ ...current, terms: event.target.value }))}
                />
                {fieldErrors.terms && <p className="text-xs text-destructive">{fieldErrors.terms}</p>}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* The totals follow the page on a wide screen, because the figures are
            what somebody is watching while they type. */}
        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Totals</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceTotals
                totals={totals}
                currency={currency}
                warnings={liveTax.warnings}
                taxNotes={liveTax.notes}
                sellerStateCode={liveTax.sellerStateCode}
                placeOfSupplyStateCode={liveTax.placeOfSupplyStateCode}
                placeOfSupplyCountry={liveTax.placeOfSupplyCountry}
                placeOfSupplySource={liveTax.placeOfSupplySource}
              />
            </CardContent>
          </Card>

          <div className="space-y-2">
            <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => save("draft")}>
              {isSaving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}
              {isEdit && invoice!.status !== "draft" ? "Save changes" : "Save as draft"}
            </Button>

            {/* Only offered to somebody who may actually send, and only when the
                invoice is in a state where sending is the next step. */}
            {canSend && (!isEdit || invoice!.actions.submit) && (
              <>
                <Button
                  type="button"
                  className="w-full"
                  disabled={busy || !!sendBlockedReason}
                  onClick={() => save("send")}
                >
                  {isActing ? (
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                  ) : requiresApproval ? (
                    <Stamp className="mr-2 size-4" aria-hidden />
                  ) : (
                    <Send className="mr-2 size-4" aria-hidden />
                  )}
                  {sendLabel}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {sendBlockedReason
                    ? sendBlockedReason
                    : requiresApproval
                      ? "Your organization requires approval, so this goes to whoever can approve it — not to the client."
                      : "This takes the next invoice number, emails the client the PDF, and can't be undone — an invoice is voided, never deleted."}
                </p>
              </>
            )}

            {!canSend && (
              <p className="text-xs text-muted-foreground">
                Sending an invoice needs the &quot;Send invoices&quot; permission. You can save this as a draft for
                someone who has it.
              </p>
            )}
          </div>

          {/* BI-CL3's warning while there is still time to change the invoice.
              Built with the clients feature and used here for the first time: it
              renders nothing for a client with no limit, and says "this hasn't
              been checked" rather than implying all is well when nobody knows
              what the client owes — which is the case on a brand-new invoice,
              because the outstanding balance arrives with the first save. */}
          {client && (
            <CreditLimitWarning
              client={{ creditLimitMinor: client.creditLimitMinor }}
              clientName={client.companyName}
              currency={currency}
              newInvoiceTotalMinor={totals.totalMinor}
              currentOutstandingMinor={invoice?.credit?.outstandingMinor ?? null}
            />
          )}
        </div>
      </div>

      {/* The confirm step. The refusal carries the server's own figures, so the
          dialog shows what the server compared rather than working it out again. */}
      <Dialog open={!!overLimit} onOpenChange={(open) => !open && setOverLimit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {client?.companyName ?? "This client"} would go over their credit limit
            </DialogTitle>
            <DialogDescription>
              This is a warning, not a block. The invoice is saved as a draft either way — nothing has been sent yet.
            </DialogDescription>
          </DialogHeader>

          {overLimit && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Figure label="Credit limit" value={formatMinor(overLimit.refusal.limitMinor, overLimit.refusal.currency ?? currency)} />
              <Figure label="Already owed" value={formatMinor(overLimit.refusal.outstandingMinor, overLimit.refusal.currency ?? currency)} />
              <Figure label="With this invoice" value={formatMinor(overLimit.refusal.newTotalMinor, overLimit.refusal.currency ?? currency)} />
              <Figure label="Over by" value={formatMinor(overLimit.refusal.overByMinor, overLimit.refusal.currency ?? currency)} />
            </dl>
          )}

          <p className="text-xs text-muted-foreground">
            If you go ahead, OrbitOps records that you were warned and who decided to send it anyway.
          </p>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOverLimit(null)} disabled={isActing}>
              Go back
            </Button>
            <Button
              onClick={() => overLimit && send(overLimit.invoiceId, true)}
              disabled={isActing || overLimit?.refusal.confirmable === false}
            >
              {isActing ? "Sending..." : requiresApproval ? "Submit anyway" : "Send anyway"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
