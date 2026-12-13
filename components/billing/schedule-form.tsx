"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Info, Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { useDateFormat } from "@/hooks/useDateFormat";
import { reqToGetBillingCompany, reqToGetTaxRates } from "@/lib/store/slices/billingSettingsSlice";
import {
  reqToCreateInvoiceSchedule,
  reqToUpdateInvoiceSchedule,
} from "@/lib/store/slices/invoiceSchedulesSlice";
import { computeTotals, resolveTax, todayIso } from "@/lib/invoices/calc";
import {
  anchorDayFor,
  anchorExplanation,
  upcomingRunDates,
  weeklyAnchorExplanation,
} from "@/lib/invoice-schedules/calc";
import {
  emptyScheduleForm,
  isBlankScheduleLine,
  mapScheduleApiErrorsToForm,
  mapScheduleFormToApi,
  scheduleToFormValues,
  type ScheduleFormServerError,
  type ScheduleFormValues,
} from "@/lib/invoice-schedules/mappers";
import {
  SCHEDULE_FREQUENCIES,
  SCHEDULE_FREQUENCY_LABEL,
  scheduleErrorMessage,
  type InvoiceScheduleDetail,
  type ScheduleFrequency,
} from "@/lib/invoice-schedules/types";
import { formatMinor, majorToMinor, parseQuantity, PLAN_CURRENCIES } from "@/lib/invoices/types";
import { buildOrgRoute, invoiceScheduleRoute } from "@/lib/constants";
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

// Setting up and editing a standing billing arrangement. Deliberately the invoice form's
// shape, reusing its line editor, client picker, template picker and totals panel: what an
// arrangement bills is an invoice in all but when it is raised, and a second line editor
// would drift from the first.
//
// **Four things differ from an invoice form, and each one is money.**
//
// There is no single date, there is a RHYTHM: how often, from when, until when (or never).
// The form shows the dates it will actually bill on, because the month-end clamp is far
// easier to believe when the dates are in front of you than when it is described.
//
// The total is an ESTIMATE and is labelled one everywhere it appears. Nothing is stored:
// the server works it out on read against today's tax rules, and the invoice a run raises
// works it out again on the day. A figure presented as settled would be a figure nobody
// agreed to.
//
// The lines are FROZEN once saved. A run never reads the catalogue, so the prices typed
// here are the prices the client keeps being billed until somebody deliberately refreshes
// them. The form says so, because "I updated the price list" is the reasonable assumption
// and it is wrong.
//
// `auto_send` is off unless asked for, and the form says what it means in full. An
// arrangement that emails clients with nobody present is the one mistake in this feature
// that reaches a client.

export function ScheduleForm({
  schedule,
  orgSlug,
}: {
  // Left out for a new arrangement.
  schedule?: InvoiceScheduleDetail | null;
  orgSlug: string;
}) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { formatDate } = useDateFormat();

  const { isSaving } = useAppSelector((state) => state.invoiceSchedules);
  const { company, taxRates } = useAppSelector((state) => state.billingSettings);

  const isEdit = !!schedule;

  const [values, setValues] = useState<ScheduleFormValues>(() =>
    schedule ? scheduleToFormValues(schedule) : emptyScheduleForm(company?.defaultCurrency ?? null),
  );
  const [client, setClient] = useState<BillingClient | null>(null);
  const [serverErrors, setServerErrors] = useState<ScheduleFormServerError[]>([]);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  useEffect(() => {
    if (!company) dispatch(reqToGetBillingCompany({}));
    if (!taxRates.length) dispatch(reqToGetTaxRates({}));
  }, [company, dispatch, taxRates.length]);

  // A new arrangement starts today unless somebody says otherwise. Only filled in while
  // the box is still empty, so this can never overwrite a date that was typed.
  useEffect(() => {
    if (!isEdit && !values.startDate) {
      setValues((current) => (current.startDate ? current : { ...current, startDate: todayIso() }));
    }
  }, [isEdit, values.startDate]);

  useEffect(() => {
    if (!isEdit && !values.currency && company?.defaultCurrency) {
      setValues((current) =>
        current.currency ? current : { ...current, currency: company.defaultCurrency },
      );
    }
  }, [company?.defaultCurrency, isEdit, values.currency]);

  const baseCurrency = company?.defaultCurrency ?? "INR";
  const currency = values.currency || schedule?.currency || baseCurrency;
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
      return `This schedule bills in ${baseCurrency}, your own currency, so it takes no exchange rate. Clear this box.`;
    }
    return null;
  })();

  // The same rules an invoice's tax follows, because an arrangement that worked tax out
  // differently would show a total its own invoices could not match.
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

  const totals = useMemo(
    () =>
      computeTotals({
        lines: values.lines.filter((line) => !isBlankScheduleLine(line)).map((line) => ({
          quantity: parseQuantity(line.quantity) || 1,
          rateMinor: majorToMinor(line.rate),
          discountMinor: majorToMinor(line.discount),
          taxRateBp: line.taxRatePercent === null ? null : Math.round(line.taxRatePercent * 100),
        })),
        discountMinor: majorToMinor(values.discount),
        // An arrangement carries no shipping charge: it bills the same thing each cycle,
        // and a delivery charge belongs on a line that describes it. The server's schema
        // has no such field at all.
        shippingMinor: 0,
        taxMode: liveTax.mode,
        roundOffApplied: values.roundOffApplied,
      }),
    [liveTax.mode, values.discount, values.lines, values.roundOffApplied],
  );

  // ─── The rhythm, said in dates ─────────────────────────────────────────────

  // Worked out the way the server works it out, so the dates shown are the dates it will
  // bill on. The anchor comes from the start date rather than a field of its own: a tenant
  // who says "monthly from the 31st" has already said which day they mean.
  const anchorDay = anchorDayFor(values.frequency, values.startDate);

  const upcoming = useMemo(
    () =>
      upcomingRunDates(
        {
          frequency: values.frequency,
          startDate: values.startDate,
          endDate: values.endDate || null,
          anchorDay,
          // An arrangement being edited has already billed up to here, so the preview
          // starts after its last run rather than at its start date.
          after: isEdit ? schedule?.lastRunDate ?? null : null,
          today: todayIso(),
        },
        4,
      ),
    [anchorDay, isEdit, schedule?.lastRunDate, values.endDate, values.frequency, values.startDate],
  );

  const clampNote =
    values.frequency === "weekly"
      ? weeklyAnchorExplanation(anchorDay)
      : anchorExplanation(values.frequency, anchorDay);

  // Dates that cannot be, caught here as well as on the server so they are said while
  // somebody is typing rather than on save.
  const endBeforeStart =
    values.endDate && values.startDate && values.endDate < values.startDate
      ? "The end date can't be before the start date."
      : null;

  const neverRuns =
    !endBeforeStart && values.startDate && !upcoming.length
      ? "With those dates this schedule would never bill anything. Check the start and end dates."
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

    const body = mapScheduleFormToApi(values, {
      baseCurrency,
      // A PATCH must not carry `client_id`: the update schema does not accept it, and the
      // server's strict schema would refuse the whole request. Billing somebody else is a
      // new arrangement, not an edit of this one.
      omitClient: isEdit,
    });

    const onFailure = (error: any) => {
      setServerErrors(mapScheduleApiErrorsToForm(error?.response?.data?.errors));
      notify(scheduleErrorMessage(error, "Couldn't save that schedule"), { type: "error" });
    };

    if (isEdit && schedule) {
      dispatch(
        reqToUpdateInvoiceSchedule({
          data: { id: schedule.id, values: body },
          onSuccess: (saved: InvoiceScheduleDetail) => {
            notify(`${saved.name} saved`, { type: "success" });
            router.push(buildOrgRoute(orgSlug, invoiceScheduleRoute(saved.id)));
          },
          onFailure,
        }),
      );
      return;
    }

    dispatch(
      reqToCreateInvoiceSchedule({
        data: body,
        onSuccess: (saved: InvoiceScheduleDetail) => {
          notify(
            saved.nextRunDate
              ? `${saved.name} set up. The first invoice is due on ${saved.nextRunDate}.`
              : `${saved.name} set up.`,
            { type: "success" },
          );
          router.push(buildOrgRoute(orgSlug, invoiceScheduleRoute(saved.id)));
        },
        onFailure,
      }),
    );
  };

  const nothingToBill = values.lines.every(isBlankScheduleLine);
  const blockingTax = liveTax.warnings.filter((warning) => warning.blocking);
  const nameMissing = !values.name.trim();

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>What this arrangement is</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="schedule-name">Name</Label>
            <Input
              id="schedule-name"
              value={values.name}
              onChange={(event) =>
                setValues((current) => ({ ...current, name: event.target.value }))
              }
              placeholder="Acme monthly retainer"
              disabled={isSaving}
            />
            {errorFor("name") ? (
              <p className="text-xs text-destructive">{errorFor("name")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                A schedule has no number, so the name is how you find it later. Name it after
                what it bills.
              </p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label>Client</Label>
            <ClientPicker
              value={values.clientId}
              onSelect={(picked) => {
                setClient(picked);
                setValues((current) => ({ ...current, clientId: picked.id }));
              }}
              selectedClient={
                schedule?.client
                  ? {
                      id: schedule.client.id,
                      companyName: schedule.client.companyName,
                      contactPerson: schedule.client.contactPerson,
                    }
                  : null
              }
              disabled={isSaving || isEdit}
              error={errorFor("client_id")}
            />
            {isEdit && (
              <p className="text-xs text-muted-foreground">
                The client can&apos;t be changed. Billing somebody else is a new schedule, so
                the record of what was agreed with this one stays intact.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How often, and for how long</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-frequency">How often</Label>
            <Select
              value={values.frequency}
              onValueChange={(next) =>
                setValues((current) => ({ ...current, frequency: next as ScheduleFrequency }))
              }
              disabled={isSaving}
            >
              <SelectTrigger id="schedule-frequency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCHEDULE_FREQUENCIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {SCHEDULE_FREQUENCY_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errorFor("frequency") && (
              <p className="text-xs text-destructive">{errorFor("frequency")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="schedule-start">First bill on</Label>
            <Input
              id="schedule-start"
              type="date"
              value={values.startDate}
              onChange={(event) =>
                setValues((current) => ({ ...current, startDate: event.target.value }))
              }
              disabled={isSaving}
            />
            {errorFor("start_date") ? (
              <p className="text-xs text-destructive">{errorFor("start_date")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                This date is the first invoice, not a cycle after it.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="schedule-end">Stop after (optional)</Label>
            <Input
              id="schedule-end"
              type="date"
              value={values.endDate}
              onChange={(event) =>
                setValues((current) => ({ ...current, endDate: event.target.value }))
              }
              disabled={isSaving}
            />
            {endBeforeStart ? (
              <p className="text-xs text-destructive">{endBeforeStart}</p>
            ) : errorFor("end_date") ? (
              <p className="text-xs text-destructive">{errorFor("end_date")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Leave blank to run until you stop it. A cycle landing exactly on this date
                still bills.
              </p>
            )}
          </div>

          {/* The dates it will actually bill on. Shown rather than described, because the
              month-end clamp is believable when you can see February land on the 28th and
              March go back to the 31st. */}
          {upcoming.length > 0 && (
            <div className="sm:col-span-3">
              <Alert>
                <CalendarClock className="size-4" aria-hidden />
                <AlertTitle>
                  Next {upcoming.length === 1 ? "bill" : `${upcoming.length} bills`}
                </AlertTitle>
                <AlertDescription>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium text-foreground">
                      {upcoming.map((date) => formatDate(date)).join("  ·  ")}
                    </span>
                    {clampNote && <span>{clampNote}</span>}
                    {!values.endDate && <span>It keeps going until you pause or cancel it.</span>}
                  </div>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {neverRuns && (
            <div className="sm:col-span-3">
              <Alert variant="destructive">
                <AlertTitle>This schedule would never bill</AlertTitle>
                <AlertDescription>{neverRuns}</AlertDescription>
              </Alert>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What it bills, and in what currency</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {showCurrencyPicker ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-currency">Currency</Label>
                <Select
                  value={currency}
                  onValueChange={(next) =>
                    setValues((current) => ({
                      ...current,
                      currency: next,
                      exchangeRate: next === baseCurrency ? "" : current.exchangeRate,
                    }))
                  }
                  disabled={isSaving}
                >
                  <SelectTrigger id="schedule-currency">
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
                  <Label htmlFor="schedule-exchange-rate">
                    Exchange rate · 1 {currency} = ? {baseCurrency}
                  </Label>
                  <Input
                    id="schedule-exchange-rate"
                    value={values.exchangeRate}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, exchangeRate: event.target.value }))
                    }
                    inputMode="decimal"
                    disabled={isSaving}
                  />
                  {exchangeRateProblem ? (
                    <p className="text-xs text-destructive">{exchangeRateProblem}</p>
                  ) : (
                    // Said here because nobody is present each cycle to retype it: unlike
                    // an invoice's rate, this one is fixed for the life of the arrangement.
                    <p className="text-xs text-muted-foreground">
                      Fixed now and used for every invoice this raises. Nobody is there each
                      cycle to type today&apos;s rate.
                    </p>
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
                Bill in another currency
              </button>
            </div>
          )}

          <div className="sm:col-span-2">
            <InvoiceLineItems
              lines={values.lines}
              lineTotals={totals.lineTotals}
              currency={currency}
              taxRates={taxRates}
              onChange={(lines) => setValues((current) => ({ ...current, lines }))}
              errors={lineErrors}
              disabled={isSaving}
            />
          </div>

          {/* The snapshot rule, said where the prices are typed. "I updated the price
              list" is the reasonable assumption and it is the wrong one. */}
          <div className="sm:col-span-2">
            <Alert>
              <Info className="size-4" aria-hidden />
              <AlertTitle>These prices are fixed once you save</AlertTitle>
              <AlertDescription>
                Every invoice this raises uses the prices above, even if your price list
                changes later. That is deliberate: nobody is present when it bills, so a
                repriced item must not quietly change what the client is charged. When you do
                want today&apos;s prices, use &quot;Update prices from catalogue&quot; on the
                schedule.
              </AlertDescription>
            </Alert>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="schedule-discount">Discount on each invoice</Label>
            <Input
              id="schedule-discount"
              value={values.discount}
              onChange={(event) =>
                setValues((current) => ({ ...current, discount: event.target.value }))
              }
              inputMode="decimal"
              placeholder="0.00"
              disabled={isSaving}
            />
            {errorFor("discount_minor") && (
              <p className="text-xs text-destructive">{errorFor("discount_minor")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="schedule-terms-days">Days to pay (optional)</Label>
            <Input
              id="schedule-terms-days"
              value={values.paymentTermsDays}
              onChange={(event) =>
                setValues((current) => ({ ...current, paymentTermsDays: event.target.value }))
              }
              inputMode="numeric"
              placeholder="Use the client's own terms"
              disabled={isSaving}
            />
            {errorFor("payment_terms_days") ? (
              <p className="text-xs text-destructive">{errorFor("payment_terms_days")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Leave blank to use whatever terms the client already has.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader>
            <CardTitle>How each invoice goes out</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <InvoiceTemplatePicker
              value={values.templateChoice}
              onChange={(next) => setValues((current) => ({ ...current, templateChoice: next }))}
              disabled={isSaving}
            />

            {/* Off unless asked for, and spelled out in full. This is the only switch in
                the feature whose consequence lands in a client's inbox. */}
            <div className="rounded-lg border p-3">
              <label className="flex items-start gap-3">
                <Checkbox
                  checked={values.autoSend}
                  onCheckedChange={(checked) =>
                    setValues((current) => ({ ...current, autoSend: checked === true }))
                  }
                  disabled={isSaving}
                />
                <span className="space-y-1">
                  <span className="block text-sm font-medium">Email each invoice automatically</span>
                  <span className="block text-xs text-muted-foreground">
                    {values.autoSend
                      ? "Each invoice is numbered and emailed to the client on its date, with nobody checking it first. If you require approval on invoices, it waits for that instead."
                      : "Each invoice is raised as a draft for somebody to look at and send. Nothing reaches the client on its own."}
                  </span>
                </span>
              </label>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="schedule-notes">Notes on each invoice</Label>
              <Textarea
                id="schedule-notes"
                value={values.notes}
                onChange={(event) =>
                  setValues((current) => ({ ...current, notes: event.target.value }))
                }
                rows={3}
                disabled={isSaving}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="schedule-terms">Terms on each invoice</Label>
              <Textarea
                id="schedule-terms"
                value={values.terms}
                onChange={(event) =>
                  setValues((current) => ({ ...current, terms: event.target.value }))
                }
                rows={3}
                disabled={isSaving}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3">
          {/* Labelled an estimate in the panel's own heading as well as in the note,
              because this is a figure nobody has agreed to and nobody owes. */}
          <InvoiceTotals
            totals={totals}
            currency={currency}
            warnings={liveTax.warnings}
            taxNotes={[
              "An estimate of what the next invoice would come to. Nothing is owed on a schedule, and nothing here is saved.",
              "The tax is worked out against today's rules and your client's details as they are now. Each invoice works it out again on the day it is raised, so the real figure can differ.",
            ]}
            placeOfSupplyStateCode={liveTax.placeOfSupplyStateCode}
            placeOfSupplyCountry={liveTax.placeOfSupplyCountry}
            placeOfSupplySource={liveTax.placeOfSupplySource}
            sellerStateCode={liveTax.sellerStateCode}
          />

          <Card>
            <CardContent className="flex flex-col gap-2 pt-6">
              <Button
                onClick={save}
                disabled={
                  isSaving ||
                  nameMissing ||
                  nothingToBill ||
                  !values.clientId ||
                  !!exchangeRateProblem ||
                  !!endBeforeStart ||
                  !!neverRuns ||
                  blockingTax.length > 0
                }
              >
                {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {isEdit ? "Save changes" : "Set up this schedule"}
              </Button>
              <Button variant="ghost" onClick={() => router.back()} disabled={isSaving}>
                Cancel
              </Button>
              {nameMissing && (
                <p className="text-xs text-muted-foreground">Give the schedule a name first.</p>
              )}
              {nothingToBill && (
                <p className="text-xs text-muted-foreground">Add at least one line to bill.</p>
              )}
              {blockingTax.length > 0 && (
                <p className="text-xs text-destructive">{blockingTax[0].message}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
