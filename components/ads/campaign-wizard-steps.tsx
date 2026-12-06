"use client";

import { useMemo, useState } from "react";
import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatMoneyMinor } from "@/lib/ads/format";
import { impliedBudgetMinor, inputFromMinor, minorFromInput } from "@/lib/ads/ad-sets";
import {
  CAMPAIGN_OBJECTIVES,
  budgetStepError,
  scheduleStepError,
  type CampaignBudgetBasis,
  type CampaignDraft,
} from "@/lib/ads/campaign-drafts";
import type { CampaignStepBody } from "@/lib/store/slices/adCampaignDraftsSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

// Each step is one small form that reports two things to the wizard shell: the
// body to PATCH, and whether what has been typed is ready to send.
//
// The rules checked here are the API's own rules, repeated rather than invented
// — so a budget that needs an end date says so beside the field instead of
// coming back as a refusal after Save. The API checks them again regardless;
// this only means nobody is let into a save that cannot succeed.
export interface StepFormProps {
  draft: CampaignDraft;
  // Null while what is on screen cannot be saved.
  onReady: (body: CampaignStepBody | null) => void;
  fieldErrors: Record<string, string>;
}

// ─── Objective ──────────────────────────────────────────────────────────────

export function CampaignObjectiveStep({ draft, onReady, fieldErrors }: StepFormProps) {
  const options = CAMPAIGN_OBJECTIVES[draft.provider] ?? [];
  const [value, setValue] = useState(draft.objective ?? "");

  const choose = (next: string) => {
    setValue(next);
    onReady(next ? { objective: next } : null);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        What should this campaign do? {draft.provider_name} offers its own list, and the objective
        decides what the rest of the campaign can be. It cannot be changed after the campaign is
        published.
      </p>

      <RadioGroup value={value} onValueChange={choose} className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <Label
            key={option.value}
            htmlFor={`objective-${option.value}`}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-normal transition-colors",
              value === option.value ? "border-primary bg-accent/50" : "hover:bg-muted/50",
            )}
          >
            <RadioGroupItem id={`objective-${option.value}`} value={option.value} className="mt-0.5" />
            <span className="space-y-1">
              <span className="block text-sm font-medium">{option.label}</span>
              <span className="block text-sm text-muted-foreground">{option.blurb}</span>
            </span>
          </Label>
        ))}
      </RadioGroup>

      {fieldErrors.objective ? <FieldError>{fieldErrors.objective}</FieldError> : null}
    </div>
  );
}

// ─── Name ───────────────────────────────────────────────────────────────────

export function CampaignNameStep({ draft, onReady, fieldErrors }: StepFormProps) {
  const [value, setValue] = useState(draft.name ?? "");

  const change = (next: string) => {
    setValue(next);
    onReady(next.trim() ? { name: next.trim() } : null);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="campaign-name">Campaign name</Label>
        <Input
          id="campaign-name"
          value={value}
          maxLength={255}
          onChange={(event) => change(event.target.value)}
          placeholder="Diwali offer — Mumbai"
        />
        <p className="text-sm text-muted-foreground">
          This is the name {draft.provider_name} will show too, so make it one your team will
          recognise in both places.
        </p>
      </div>
      {fieldErrors.name ? <FieldError>{fieldErrors.name}</FieldError> : null}
    </div>
  );
}

// ─── Budget ─────────────────────────────────────────────────────────────────

export function CampaignBudgetStep({ draft, onReady, fieldErrors }: StepFormProps) {
  const [basis, setBasis] = useState<CampaignBudgetBasis>(draft.budget.basis ?? "daily");
  const [amount, setAmount] = useState(() =>
    inputFromMinor(
      (draft.budget.basis === "lifetime" ? draft.budget.budget_lifetime_minor : draft.budget.budget_daily_minor) ?? null,
    ),
  );
  const [touched, setTouched] = useState(false);

  const currency = draft.currency;
  const error = budgetStepError({
    basis,
    amount,
    scheduleStartsAt: draft.schedule.starts_at,
    scheduleEndsAt: draft.schedule.ends_at,
  });

  // The figure that was not typed, worked out by the same helper the ad set
  // form uses — the API does the same sum, so the number on screen is the one
  // that gets stored.
  const { minor: implied, days } = useMemo(
    () =>
      impliedBudgetMinor({
        mode: basis,
        amountMinor: minorFromInput(amount),
        startDate: draft.schedule.starts_at ?? "",
        endDate: draft.schedule.ends_at,
      }),
    [basis, amount, draft.schedule.starts_at, draft.schedule.ends_at],
  );

  const push = (nextBasis: CampaignBudgetBasis, nextAmount: string) => {
    const problem = budgetStepError({
      basis: nextBasis,
      amount: nextAmount,
      scheduleStartsAt: draft.schedule.starts_at,
      scheduleEndsAt: draft.schedule.ends_at,
    });
    const value = minorFromInput(nextAmount);
    if (problem || value === null) {
      onReady(null);
      return;
    }
    onReady(
      nextBasis === "daily"
        ? { budget_basis: "daily", budget_daily_minor: value }
        : { budget_basis: "lifetime", budget_lifetime_minor: value },
    );
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label>How is the budget set?</Label>
        <RadioGroup
          value={basis}
          onValueChange={(next) => {
            const value = next as CampaignBudgetBasis;
            // Choosing "lifetime" on a campaign with no end date is itself the
            // error, so the switch counts as touching the form.
            setTouched(true);
            setBasis(value);
            push(value, amount);
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          {(
            [
              { value: "daily" as CampaignBudgetBasis, label: "Daily", blurb: "Spend up to this much each day." },
              {
                value: "lifetime" as CampaignBudgetBasis,
                label: "Lifetime",
                blurb: "Spend this much in total, across the whole run.",
              },
            ]
          ).map((option) => (
            <Label
              key={option.value}
              htmlFor={`basis-${option.value}`}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-normal transition-colors",
                basis === option.value ? "border-primary bg-accent/50" : "hover:bg-muted/50",
              )}
            >
              <RadioGroupItem id={`basis-${option.value}`} value={option.value} className="mt-0.5" />
              <span className="space-y-1">
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="block text-sm text-muted-foreground">{option.blurb}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="campaign-budget">
          {basis === "daily" ? "Daily amount" : "Total amount"}
          {currency ? ` (${currency})` : ""}
        </Label>
        <Input
          id="campaign-budget"
          inputMode="decimal"
          className="w-full sm:w-56"
          value={amount}
          onChange={(event) => {
            setTouched(true);
            setAmount(event.target.value);
            push(basis, event.target.value);
          }}
          placeholder="0.00"
        />
        <p className="text-sm text-muted-foreground">
          In the ad account&apos;s own currency, which is what {draft.provider_name} will bill in.
        </p>
      </div>

      {implied !== null ? (
        <Card>
          <CardContent className="p-4 text-sm">
            {basis === "daily" ? (
              <>
                Over {days} {days === 1 ? "day" : "days"}, that is about{" "}
                <strong>{formatMoneyMinor(implied, currency)}</strong> in total.
              </>
            ) : (
              <>
                Over {days} {days === 1 ? "day" : "days"}, that is about{" "}
                <strong>{formatMoneyMinor(implied, currency)}</strong> a day.
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {touched && error ? <FieldError>{error}</FieldError> : null}
      {fieldErrors.budget_daily_minor ? <FieldError>{fieldErrors.budget_daily_minor}</FieldError> : null}
      {fieldErrors.budget_lifetime_minor ? <FieldError>{fieldErrors.budget_lifetime_minor}</FieldError> : null}
      {fieldErrors.budget_basis ? <FieldError>{fieldErrors.budget_basis}</FieldError> : null}
    </div>
  );
}

// ─── Schedule ───────────────────────────────────────────────────────────────

export function CampaignScheduleStep({ draft, onReady, fieldErrors }: StepFormProps) {
  const [startsAt, setStartsAt] = useState(draft.schedule.starts_at ?? "");
  const [endsAt, setEndsAt] = useState(draft.schedule.ends_at ?? "");
  const [touched, setTouched] = useState(false);

  const basis = draft.budget.basis;
  const error = scheduleStepError({ startsAt, endsAt: endsAt || null, basis });

  const push = (nextStart: string, nextEnd: string) => {
    const problem = scheduleStepError({ startsAt: nextStart, endsAt: nextEnd || null, basis });
    if (problem) {
      onReady(null);
      return;
    }
    // An empty end date is sent as null rather than left out, so clearing one
    // that was set actually clears it.
    onReady({ schedule_starts_at: nextStart, schedule_ends_at: nextEnd || null });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="campaign-start">Start date</Label>
          <Input
            id="campaign-start"
            type="date"
            className="w-44"
            value={startsAt}
            max={endsAt || undefined}
            onChange={(event) => {
              setTouched(true);
              setStartsAt(event.target.value);
              push(event.target.value, endsAt);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="campaign-end">End date (optional)</Label>
          <Input
            id="campaign-end"
            type="date"
            className="w-44"
            value={endsAt}
            min={startsAt || undefined}
            onChange={(event) => {
              setTouched(true);
              setEndsAt(event.target.value);
              push(startsAt, event.target.value);
            }}
          />
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        {basis === "lifetime"
          ? "This campaign has a lifetime budget, so it needs an end date: a total with no period is not a budget."
          : "Leave the end date empty to keep the campaign running until it is paused."}
      </p>

      {touched && error ? <FieldError>{error}</FieldError> : null}
      {fieldErrors.schedule_starts_at ? <FieldError>{fieldErrors.schedule_starts_at}</FieldError> : null}
      {fieldErrors.schedule_ends_at ? <FieldError>{fieldErrors.schedule_ends_at}</FieldError> : null}
    </div>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
