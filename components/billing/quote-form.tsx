"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetBillingCompany, reqToGetTaxRates } from "@/lib/store/slices/billingSettingsSlice";
import { reqToCreateQuote, reqToUpdateQuote } from "@/lib/store/slices/quotesSlice";
import { computeTotals, resolveTax, todayIso } from "@/lib/invoices/calc";
import {
  emptyQuoteForm,
  isBlankQuoteLine,
  mapQuoteApiErrorsToForm,
  mapQuoteFormToApi,
  quoteToFormValues,
  type QuoteFormServerError,
  type QuoteFormValues,
} from "@/lib/quotes/mappers";
import { quoteErrorMessage, type QuoteDetail } from "@/lib/quotes/types";
import {
  majorToMinor,
  parseQuantity,
  PLAN_CURRENCIES,
  formatMinor,
} from "@/lib/invoices/types";
import { buildOrgRoute, quoteRoute } from "@/lib/constants";
import type { BillingClient } from "@/lib/clients/types";

import { ClientPicker } from "@/components/billing/client-picker";
import { InvoiceLineItems, type LineError } from "@/components/billing/invoice-line-items";
import { InvoiceTemplatePicker } from "@/components/billing/invoice-template-picker";
import { InvoiceTotals } from "@/components/billing/invoice-totals";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// Making and editing a quote. Deliberately the invoice form's shape, reusing its line
// editor, client picker, template picker and totals panel: a quote is the same document
// in all but name and consequence, and a second line editor would drift from the first.
//
// **Three things differ, and all three are the difference between an offer and a bill.**
//
// Where an invoice has a due date, a quote has "valid until" — the opposite meaning. One
// says when money is wanted; the other says when the offer stops standing. Leaving it
// blank is a real answer: an open offer.
//
// The tax shown is INDICATIVE. It is worked out by the same rules as an invoice's, so the
// figure is honest, but nothing is filed from a quote and the real tax is worked out again
// when it becomes an invoice. The panel says so rather than letting the breakdown look
// like a tax invoice's.
//
// A quote is numbered the moment it is created, so the number box on a new quote is a
// place to type your own reference, not a blank waiting for a send.

export function QuoteForm({
  quote,
  orgSlug,
}: {
  // Left out for a new quote.
  quote?: QuoteDetail | null;
  orgSlug: string;
}) {
  const dispatch = useAppDispatch();
  const router = useRouter();

  const { isSaving } = useAppSelector((state) => state.quotes);
  const { company, taxRates } = useAppSelector((state) => state.billingSettings);

  const isEdit = !!quote;

  const [values, setValues] = useState<QuoteFormValues>(() =>
    quote ? quoteToFormValues(quote) : emptyQuoteForm(company?.defaultCurrency ?? null),
  );
  const [client, setClient] = useState<BillingClient | null>(null);
  const [serverErrors, setServerErrors] = useState<QuoteFormServerError[]>([]);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  useEffect(() => {
    if (!company) dispatch(reqToGetBillingCompany({}));
    if (!taxRates.length) dispatch(reqToGetTaxRates({}));
  }, [company, dispatch, taxRates.length]);

  // A new quote is dated today unless somebody says otherwise. Only filled in while the
  // box is still empty, so this can never overwrite a date that was typed.
  useEffect(() => {
    if (!isEdit && !values.issueDate) {
      setValues((current) => (current.issueDate ? current : { ...current, issueDate: todayIso() }));
    }
  }, [isEdit, values.issueDate]);

  useEffect(() => {
    if (!isEdit && !values.currency && company?.defaultCurrency) {
      setValues((current) =>
        current.currency ? current : { ...current, currency: company.defaultCurrency },
      );
    }
  }, [company?.defaultCurrency, isEdit, values.currency]);

  const baseCurrency = company?.defaultCurrency ?? "INR";
  const currency = values.currency || quote?.currency || baseCurrency;
  const isForeignCurrency = !!currency && currency !== baseCurrency;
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
      return `This quote is in ${baseCurrency}, your own currency, so it takes no exchange rate. Clear this box.`;
    }
    return null;
  })();

  // The same rules an invoice's tax follows, because a quote that worked tax out
  // differently would offer a total the invoice could not match.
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

  // On a quote the live answer always stands, unlike an invoice's, which freezes once the
  // client holds a copy: a quote's figures are indicative until the day it is converted,
  // so showing anything but today's rules would be the one misleading number on the page.
  const taxMode = liveTax.mode;

  const totals = useMemo(
    () =>
      computeTotals({
        lines: values.lines.filter((line) => !isBlankQuoteLine(line)).map((line) => ({
          quantity: parseQuantity(line.quantity) || 1,
          rateMinor: majorToMinor(line.rate),
          discountMinor: majorToMinor(line.discount),
          // Basis points, which is what the server stores and what the slab grouping
          // needs: 18% is 1800.
          taxRateBp: line.taxRatePercent === null ? null : Math.round(line.taxRatePercent * 100),
        })),
        discountMinor: majorToMinor(values.discount),
        shippingMinor: majorToMinor(values.shipping),
        taxMode,
        roundOffApplied: values.roundOffApplied,
      }),
    [taxMode, values.discount, values.lines, values.roundOffApplied, values.shipping],
  );

  // A date that cannot be: the offer ending before it was made. Caught here as well as on
  // the server so it is said while somebody is typing rather than on save.
  const validUntilProblem =
    values.validUntil && values.issueDate && values.validUntil < values.issueDate
      ? "The offer can't stop being valid before the day the quote is dated."
      : null;

  const lineErrors: LineError[] = serverErrors
    .filter((error) => error.path.startsWith("line_items."))
    .map((error) => {
      const [, index, field] = error.path.split(".");
      return { index: Number(index), field: field ?? "", message: error.message };
    })
    .filter((error) => Number.isFinite(error.index));

  const errorFor = (path: string) => serverErrors.find((error) => error.path === path)?.message;

  const save = () => {
    setServerErrors([]);

    const body = mapQuoteFormToApi(values, {
      baseCurrency,
      // A PATCH must not carry `client_id`: the update schema does not accept it, and the
      // server's strict schema would refuse the whole request. Moving a quote to another
      // client is a new quote, not an edit of this one.
      omitClient: isEdit,
    });

    const onFailure = (error: any) => {
      const errors = mapQuoteApiErrorsToForm(error?.response?.data?.errors);
      setServerErrors(errors);
      notify(quoteErrorMessage(error, "Couldn't save that quote"), { type: "error" });
    };

    if (isEdit && quote) {
      dispatch(
        reqToUpdateQuote({
          data: { id: quote.id, values: body },
          onSuccess: (saved: QuoteDetail) => {
            notify(`Quote ${saved.quoteNumber} saved`, { type: "success" });
            router.push(buildOrgRoute(orgSlug, quoteRoute(saved.id)));
          },
          onFailure,
        }),
      );
      return;
    }

    dispatch(
      reqToCreateQuote({
        data: body,
        onSuccess: (saved: QuoteDetail) => {
          // The number is in the message because it already exists: a quote takes one at
          // creation, unlike an invoice, which waits until it is sent.
          notify(`Quote ${saved.quoteNumber} saved as a draft`, { type: "success" });
          router.push(buildOrgRoute(orgSlug, quoteRoute(saved.id)));
        },
        onFailure,
      }),
    );
  };

  const nothingToQuote = values.lines.every(isBlankQuoteLine);
  const blockingTax = liveTax.warnings.filter((warning) => warning.blocking);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Who it is for</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Client</Label>
            <ClientPicker
              value={values.clientId}
              onSelect={(picked) => {
                setClient(picked);
                setValues((current) => ({ ...current, clientId: picked.id }));
              }}
              selectedClient={
                quote?.client
                  ? {
                      id: quote.client.id,
                      companyName: quote.client.companyName,
                      contactPerson: quote.client.contactPerson,
                    }
                  : null
              }
              // The client cannot be changed on a saved quote: the server does not accept
              // it on a PATCH, because changing whom an offer is to is a new offer.
              disabled={isEdit}
              error={errorFor("client_id")}
            />
            {isEdit && (
              <p className="text-xs text-muted-foreground">
                The client can&apos;t be changed on a saved quote. Make a new quote if you
                need to offer this to somebody else.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quote-number">Quote number</Label>
            <Input
              id="quote-number"
              value={values.quoteNumber}
              onChange={(event) =>
                setValues((current) => ({ ...current, quoteNumber: event.target.value }))
              }
              placeholder="Taken from your series"
              disabled={isSaving}
            />
            {errorFor("quote_number") ? (
              <p className="text-xs text-destructive">{errorFor("quote_number")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Leave it blank to take the next one in your quote series. Type your own only
                to match a reference you already use.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quote-issue-date">Quote date</Label>
            <Input
              id="quote-issue-date"
              type="date"
              value={values.issueDate}
              onChange={(event) =>
                setValues((current) => ({ ...current, issueDate: event.target.value }))
              }
              disabled={isSaving}
            />
            {errorFor("issue_date") && (
              <p className="text-xs text-destructive">{errorFor("issue_date")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quote-valid-until">Valid until</Label>
            <Input
              id="quote-valid-until"
              type="date"
              value={values.validUntil}
              onChange={(event) =>
                setValues((current) => ({ ...current, validUntil: event.target.value }))
              }
              disabled={isSaving}
            />
            {validUntilProblem || errorFor("valid_until") ? (
              <p className="text-xs text-destructive">
                {validUntilProblem ?? errorFor("valid_until")}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                When the offer stops standing. Leave it blank to keep it open with no end
                date.
              </p>
            )}
          </div>

          {showCurrencyPicker ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="quote-currency">Currency</Label>
                <Select
                  value={currency}
                  onValueChange={(next) =>
                    setValues((current) => ({
                      ...current,
                      currency: next,
                      exchangeRate: next === baseCurrency ? "" : current.exchangeRate,
                    }))
                  }
                >
                  <SelectTrigger id="quote-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PLAN_CURRENCIES.map((code) => (
                      <SelectItem key={code} value={code}>
                        {code}
                        {code === baseCurrency ? " (yours)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isForeignCurrency && (
                <div className="space-y-1.5">
                  <Label htmlFor="quote-exchange-rate">
                    Exchange rate · 1 {currency} = ? {baseCurrency}
                  </Label>
                  <Input
                    id="quote-exchange-rate"
                    value={values.exchangeRate}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, exchangeRate: event.target.value }))
                    }
                    inputMode="decimal"
                    disabled={isSaving}
                  />
                  {exchangeRateProblem && (
                    <p className="text-xs text-destructive">{exchangeRateProblem}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="sm:col-span-2">
              <button
                type="button"
                className="text-sm underline text-muted-foreground"
                onClick={() => setCurrencyPickerOpen(true)}
              >
                Quote in another currency
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What you are offering</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* The invoice's own line editor, unchanged. A quote line and an invoice line
              are the same thing — which is exactly what makes conversion possible. */}
          <InvoiceLineItems
            lines={values.lines}
            lineTotals={totals.lineTotals}
            currency={currency}
            taxRates={taxRates}
            onChange={(lines) => setValues((current) => ({ ...current, lines }))}
            errors={lineErrors}
            disabled={isSaving}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Notes and terms</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="quote-notes">Notes</Label>
              <Textarea
                id="quote-notes"
                value={values.notes}
                onChange={(event) =>
                  setValues((current) => ({ ...current, notes: event.target.value }))
                }
                rows={3}
                disabled={isSaving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quote-terms">Terms</Label>
              <Textarea
                id="quote-terms"
                value={values.terms}
                onChange={(event) =>
                  setValues((current) => ({ ...current, terms: event.target.value }))
                }
                rows={3}
                disabled={isSaving}
              />
              <p className="text-xs text-muted-foreground">
                Printed on the quote. A good place to say what the price depends on.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>How it looks</Label>
              <InvoiceTemplatePicker
                value={values.templateChoice}
                onChange={(templateChoice) =>
                  setValues((current) => ({ ...current, templateChoice }))
                }
                disabled={isSaving}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What it comes to</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="quote-discount">Discount</Label>
                <Input
                  id="quote-discount"
                  value={values.discount}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, discount: event.target.value }))
                  }
                  inputMode="decimal"
                  disabled={isSaving}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quote-shipping">Shipping</Label>
                <Input
                  id="quote-shipping"
                  value={values.shipping}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, shipping: event.target.value }))
                  }
                  inputMode="decimal"
                  disabled={isSaving}
                />
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Checkbox
                id="quote-round-off"
                checked={values.roundOffApplied}
                onCheckedChange={(checked) =>
                  setValues((current) => ({ ...current, roundOffApplied: checked === true }))
                }
                disabled={isSaving}
              />
              <Label htmlFor="quote-round-off" className="font-normal">
                Round the total to the nearest {currency === "INR" ? "rupee" : "unit"}
              </Label>
            </div>

            {/* The invoice's own totals panel, so a quote and the invoice it becomes show
                their figures identically. The note below is what makes the difference
                clear: these numbers are a forecast, not a filing. */}
            <InvoiceTotals
              totals={totals}
              currency={currency}
              warnings={liveTax.warnings}
              taxNotes={liveTax.notes}
              placeOfSupplyStateCode={liveTax.placeOfSupplyStateCode}
              placeOfSupplyCountry={liveTax.placeOfSupplyCountry}
              placeOfSupplySource={liveTax.placeOfSupplySource}
              sellerStateCode={liveTax.sellerStateCode}
            />

            <Alert>
              <AlertTitle>This tax is indicative</AlertTitle>
              <AlertDescription>
                Nothing is filed from a quote. When it becomes an invoice the tax is worked
                out again at that day&apos;s rates, so the bill can differ from{" "}
                {formatMinor(totals.totalMinor, currency)} — and you will be told by how
                much.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>

      {/* A blocking tax warning stops an invoice being sent, but never a quote: an offer
          files nothing, so it can be drafted while the GST details are still missing. It
          is shown because it will block the invoice later. */}
      {blockingTax.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>Fix this before you invoice</AlertTitle>
          <AlertDescription className="space-y-1">
            {blockingTax.map((warning) => (
              <p key={warning.code}>{warning.message}</p>
            ))}
            <p className="text-muted-foreground">
              You can still save and send the quote. The tax above shows as none until this
              is sorted out.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={() => router.back()} disabled={isSaving}>
          Cancel
        </Button>
        <Button
          onClick={save}
          disabled={
            isSaving
            || nothingToQuote
            || !values.clientId
            || !!validUntilProblem
            || !!exchangeRateProblem
          }
        >
          {isSaving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
          {isEdit ? "Save the quote" : "Save as a draft"}
        </Button>
      </div>
    </div>
  );
}
