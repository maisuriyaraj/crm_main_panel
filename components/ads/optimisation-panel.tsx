"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Play, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { notify } from "@/lib/commonFunctions";
import { formatDay, formatDateTime, formatMoneyMinor } from "@/lib/ads/format";
import { inputFromMinor, minorFromInput } from "@/lib/ads/ad-sets";
import {
  METRIC_HELP,
  METRIC_LABELS,
  OPTIMISATION_REASON_TEXT,
  SHIFT_STATUS_LABELS,
  formatScore,
  type AdOptimisationMetric,
} from "@/lib/ads/optimisation";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  adOptimisationCleared,
  reqToGetAdBudgetShifts,
  reqToGetAdOptimisation,
  reqToRunAdOptimisation,
  reqToSaveAdOptimisation,
} from "@/lib/store/slices/adOptimisationSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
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

// "Let OrbitOps shift spend toward best performers."
//
// This is the only screen in the product that hands a decision about money to the
// software, so the panel is built around the limits rather than around the switch: the
// smallest and largest daily budget an ad set may have, and the most of its own budget
// that may move in one run, are typed by the person and are never filled in with a guess.
// The switch cannot be turned on until they are.
//
// Everything here is honest about what it does not know. An ad set that cannot take part
// says why on its own line, a run that moved nothing says what stopped it, and the log
// below keeps both — the shifts and the decisions not to shift.

const DEFAULT_SHIFT_PERCENT = 20;
const DEFAULT_LOOKBACK = 7;
const DEFAULT_MIN_CONVERSIONS = 3;

export function AdOptimisationPanel({
  campaign,
  canManage,
}: {
  campaign: { id: string; name: string | null; provider: "meta" | "google"; provider_name: string; currency: string | null };
  canManage: boolean;
}) {
  const dispatch = useAppDispatch();
  const { panel, isLoading, isSaving, isRunning, lastRun, shifts, shiftsLoading, error } = useAppSelector(
    (state) => state.adOptimisation,
  );

  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [metric, setMetric] = useState<AdOptimisationMetric>("roas");
  const [lookback, setLookback] = useState(String(DEFAULT_LOOKBACK));
  const [shiftPercent, setShiftPercent] = useState(String(DEFAULT_SHIFT_PERCENT));
  const [minBudget, setMinBudget] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [minSpend, setMinSpend] = useState("");
  const [minConversions, setMinConversions] = useState(String(DEFAULT_MIN_CONVERSIONS));
  const [confirmRun, setConfirmRun] = useState(false);

  const money = useCallback(
    (minor: number | null) => formatMoneyMinor(minor, campaign.currency),
    [campaign.currency],
  );

  // The panel is only fetched once it is opened: a campaign nobody is optimising should
  // not cost a request on every visit to the tab.
  useEffect(() => {
    if (!open) return;
    dispatch(reqToGetAdOptimisation({ data: { campaignId: campaign.id } }));
    dispatch(reqToGetAdBudgetShifts({ data: { campaignId: campaign.id, limit: 10 } }));
  }, [dispatch, open, campaign.id]);

  // Changing campaign closes the panel and drops what was on it, so one campaign's
  // settings and log are never shown under another's name.
  useEffect(() => {
    setOpen(false);
    dispatch(adOptimisationCleared());
  }, [dispatch, campaign.id]);

  // The form follows the saved settings whenever they arrive or change.
  useEffect(() => {
    if (!panel) return;
    const settings = panel.settings;
    setEnabled(settings.enabled);
    setMetric(settings.metric);
    setLookback(String(settings.lookback_days));
    setShiftPercent(String(settings.max_shift_percent));
    setMinBudget(settings.min_daily_budget_minor === null ? "" : inputFromMinor(settings.min_daily_budget_minor));
    setMaxBudget(settings.max_daily_budget_minor === null ? "" : inputFromMinor(settings.max_daily_budget_minor));
    setMinSpend(settings.min_spend_minor ? inputFromMinor(settings.min_spend_minor) : "");
    setMinConversions(String(settings.min_conversions));
  }, [panel]);

  const reload = useCallback(() => {
    dispatch(reqToGetAdOptimisation({ data: { campaignId: campaign.id } }));
    dispatch(reqToGetAdBudgetShifts({ data: { campaignId: campaign.id, limit: 10 } }));
  }, [dispatch, campaign.id]);

  const minMinor = minorFromInput(minBudget);
  const maxMinor = minorFromInput(maxBudget);

  // Checked here as well as in the API, so a mistake is caught beside the field. The
  // limits are required even while the switch is off: a setting saved without them could
  // be switched on later with nothing holding it back.
  const problem = (): string | null => {
    if (minMinor === null) return "Enter the smallest daily budget an ad set may have.";
    if (maxMinor === null) return "Enter the largest daily budget an ad set may have.";
    if (maxMinor <= minMinor) return "The largest daily budget must be more than the smallest.";
    const days = Number(lookback);
    if (!Number.isInteger(days) || days < 2 || days > 30) return "Use between 2 and 30 days of figures.";
    const percent = Number(shiftPercent);
    if (!Number.isInteger(percent) || percent < 1 || percent > 50) return "Move between 1% and 50% of an ad set's budget in a run.";
    const conversions = Number(minConversions);
    if (!Number.isInteger(conversions) || conversions < 0) return "The fewest conversions must be a whole number.";
    return null;
  };

  const save = () => {
    const wrong = problem();
    if (wrong) {
      notify(wrong, { type: "error" });
      return;
    }
    dispatch(
      reqToSaveAdOptimisation({
        data: {
          campaign_id: campaign.id,
          enabled,
          metric,
          lookback_days: Number(lookback),
          max_shift_percent: Number(shiftPercent),
          min_daily_budget_minor: minMinor as number,
          max_daily_budget_minor: maxMinor as number,
          min_spend_minor: minorFromInput(minSpend) ?? 0,
          min_conversions: Number(minConversions),
        },
        onSuccess: () => {
          notify(
            enabled
              ? "Auto-optimisation is on. It runs once a day, inside the limits you set."
              : "Auto-optimisation is off. Your limits are saved for when you turn it on.",
            { type: "success" },
          );
          dispatch(reqToGetAdBudgetShifts({ data: { campaignId: campaign.id, limit: 10 } }));
        },
        onFailure: (failure) => {
          const message = (failure as { response?: { data?: { message?: string } } })?.response?.data?.message;
          notify(message || "The settings weren't saved.", { type: "error" });
        },
      }),
    );
  };

  const runNow = () => {
    setConfirmRun(false);
    dispatch(
      reqToRunAdOptimisation({
        data: { campaignId: campaign.id },
        onSuccess: (result) => {
          notify(result.message || "The run finished.", { type: result.status === "applied" ? "success" : "info" });
          dispatch(reqToGetAdBudgetShifts({ data: { campaignId: campaign.id, limit: 10 } }));
        },
        onFailure: (failure) => {
          const message = (failure as { response?: { data?: { message?: string } } })?.response?.data?.message;
          notify(message || "The run couldn't be finished.", { type: "error" });
          reload();
        },
      }),
    );
  };

  const blockedText = panel?.unavailable_message
    || (panel?.unavailable_reason ? OPTIMISATION_REASON_TEXT[panel.unavailable_reason] : null);

  return (
    <Card>
      <CardContent className="pt-6">
        <Collapsible open={open} onOpenChange={setOpen}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold">Let OrbitOps shift spend toward best performers</h3>
              <p className="text-sm text-muted-foreground">
                Once a day, part of the weakest ad set&apos;s daily budget moves to the strongest one — inside
                limits you set, and never outside them.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {panel?.settings.enabled && <Badge variant="outline" className="border-transparent bg-chart-2/15 text-chart-2">On</Badge>}
              {panel && !panel.settings.enabled && <Badge variant="outline">Off</Badge>}
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm">
                  {open ? "Hide" : "Set up"}
                </Button>
              </CollapsibleTrigger>
            </div>
          </div>

          <CollapsibleContent className="space-y-5 pt-5">
            {isLoading && !panel && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
              </p>
            )}

            {error && (
              <Alert variant="destructive" role="status">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Google has no per-ad-group budget to move, so the panel says so instead of
                offering a switch that could never do anything. */}
            {campaign.provider === "google" && (
              <Alert role="status">
                <TriangleAlert aria-hidden />
                <AlertTitle>Not something Google Ads can do</AlertTitle>
                <AlertDescription>
                  <p>{OPTIMISATION_REASON_TEXT.not_supported_by_platform}</p>
                </AlertDescription>
              </Alert>
            )}

            {panel && campaign.provider !== "google" && (
              <>
                {/* Why it cannot run, said before anything is filled in — including the
                    cases that are nobody's fault, like an ad platform OrbitOps has not
                    finished setting up. */}
                {blockedText && (
                  <Alert role="status">
                    <AlertDescription>
                      <p>{blockedText}</p>
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex items-start gap-3 rounded-lg border p-3">
                  <Switch
                    id="ad-optimisation-enabled"
                    checked={enabled}
                    onCheckedChange={setEnabled}
                    disabled={!canManage || isSaving}
                  />
                  <div className="space-y-1">
                    <Label htmlFor="ad-optimisation-enabled" className="font-medium">
                      Let OrbitOps shift spend toward best performers
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      With this off, nothing moves and your limits are kept for later. Turning it on moves
                      nothing by itself either — the first run happens within a day, and it checks every limit
                      again when it does.
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-metric">Decide by</Label>
                    <Select
                      value={metric}
                      onValueChange={(value) => setMetric(value as AdOptimisationMetric)}
                      disabled={!canManage || isSaving}
                    >
                      <SelectTrigger id="ad-optimisation-metric">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="roas">{METRIC_LABELS.roas}</SelectItem>
                        <SelectItem value="cpa">{METRIC_LABELS.cpa}</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">{METRIC_HELP[metric]}</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-lookback">Days of figures to decide on</Label>
                    <Input
                      id="ad-optimisation-lookback"
                      value={lookback}
                      onChange={(event) => setLookback(event.target.value)}
                      inputMode="numeric"
                      disabled={!canManage || isSaving}
                    />
                    <p className="text-xs text-muted-foreground">
                      Between 2 and 30. One day of one ad set is mostly chance; a month stops reacting.
                      Today is left out, because the platforms keep correcting it.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-min">
                      Smallest daily budget an ad set may have{campaign.currency ? ` (${campaign.currency})` : ""}
                    </Label>
                    <Input
                      id="ad-optimisation-min"
                      value={minBudget}
                      onChange={(event) => setMinBudget(event.target.value)}
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={!canManage || isSaving}
                    />
                    <p className="text-xs text-muted-foreground">No ad set is ever taken below this.</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-max">
                      Largest daily budget an ad set may have{campaign.currency ? ` (${campaign.currency})` : ""}
                    </Label>
                    <Input
                      id="ad-optimisation-max"
                      value={maxBudget}
                      onChange={(event) => setMaxBudget(event.target.value)}
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={!canManage || isSaving}
                    />
                    <p className="text-xs text-muted-foreground">No ad set is ever taken above this.</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-percent">Most that may move in one run (%)</Label>
                    <Input
                      id="ad-optimisation-percent"
                      value={shiftPercent}
                      onChange={(event) => setShiftPercent(event.target.value)}
                      inputMode="numeric"
                      disabled={!canManage || isSaving}
                    />
                    <p className="text-xs text-muted-foreground">
                      Of the weakest ad set&apos;s own daily budget, so one bad week cannot empty it.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ad-optimisation-minspend">
                      Least spend before an ad set counts{campaign.currency ? ` (${campaign.currency})` : ""}
                    </Label>
                    <Input
                      id="ad-optimisation-minspend"
                      value={minSpend}
                      onChange={(event) => setMinSpend(event.target.value)}
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={!canManage || isSaving}
                    />
                    <p className="text-xs text-muted-foreground">
                      An ad set that has spent less than this over the window is left alone: its figure is
                      not evidence yet.
                    </p>
                  </div>

                  {metric === "cpa" && (
                    <div className="space-y-2">
                      <Label htmlFor="ad-optimisation-minconv">Fewest conversions before a cost is believed</Label>
                      <Input
                        id="ad-optimisation-minconv"
                        value={minConversions}
                        onChange={(event) => setMinConversions(event.target.value)}
                        inputMode="numeric"
                        disabled={!canManage || isSaving}
                      />
                      <p className="text-xs text-muted-foreground">One conversion is not a cost per conversion.</p>
                    </div>
                  )}
                </div>

                {/* Which ad sets would take part, and why any would not. Said before the
                    switch is turned on, rather than as a surprise in the log later. */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">
                    Ad sets in this campaign ({panel.eligible_count} can take part)
                  </h4>
                  {panel.ad_sets.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      This campaign has no published ad sets yet, so there is nothing to compare.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-sm">
                      {panel.ad_sets.map((adSet) => (
                        <li key={adSet.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b py-1 last:border-0">
                          <span className={cn(adSet.eligible ? "" : "text-muted-foreground")}>{adSet.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {adSet.eligible
                              ? `${money(adSet.daily_budget_minor)} a day`
                              : adSet.message || (adSet.reason ? OPTIMISATION_REASON_TEXT[adSet.reason] : "Cannot take part")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    {panel.last_run?.at
                      ? `Last run ${formatDateTime(panel.last_run.at)}${panel.last_run.note ? ` — ${panel.last_run.note}` : ""}`
                      : "It has never run for this campaign."}
                  </p>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        onClick={() => setConfirmRun(true)}
                        disabled={isRunning || !panel.can_run}
                        title={panel.can_run ? undefined : blockedText ?? undefined}
                      >
                        {isRunning ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
                        Run now
                      </Button>
                      <Button onClick={save} disabled={isSaving}>
                        {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
                        Save settings
                      </Button>
                    </div>
                  )}
                </div>

                {/* What the last run did, in full: the two ad sets, the figures behind the
                    decision and the amount. A run that moved nothing says what stopped it. */}
                {lastRun && (
                  <Alert role="status" variant={lastRun.status === "failed" ? "destructive" : "default"}>
                    <AlertTitle>
                      {lastRun.status === "applied"
                        ? "Budget moved"
                        : lastRun.status === "partial"
                          ? "Only half of the move went through"
                          : lastRun.status === "failed"
                            ? "The ad platform refused the change"
                            : "Nothing was moved"}
                    </AlertTitle>
                    <AlertDescription>
                      <p>{lastRun.message || (lastRun.reason ? OPTIMISATION_REASON_TEXT[lastRun.reason] : "")}</p>
                      {lastRun.from && lastRun.to && (
                        <p className="text-xs">
                          {money(lastRun.amount_minor ?? null)} from &ldquo;{lastRun.from.name}&rdquo; (
                          {formatScore(lastRun.metric ?? metric, lastRun.from.score, money)}) to &ldquo;
                          {lastRun.to.name}&rdquo; ({formatScore(lastRun.metric ?? metric, lastRun.to.score, money)}),
                          on the {lastRun.window.from} to {lastRun.window.to} figures.
                        </p>
                      )}
                    </AlertDescription>
                  </Alert>
                )}

                {/* The log the requirement asks for. The decisions that moved nothing are
                    kept here too: they are the answer to "why did my budgets not change?". */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">What it has done</h4>
                  {shiftsLoading && shifts.length === 0 && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" aria-hidden /> Loading the log…
                    </p>
                  )}
                  {!shiftsLoading && shifts.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Nothing yet. Every decision will be kept here, including the ones that move no money.
                    </p>
                  )}
                  <ul className="space-y-2">
                    {shifts.map((shift) => {
                      const look = SHIFT_STATUS_LABELS[shift.status];
                      return (
                        <li key={shift.id} className="space-y-1 rounded-lg border p-3 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            {shift.direction === "increase" && <ArrowUp className="size-4 text-chart-2" aria-hidden />}
                            {shift.direction === "decrease" && <ArrowDown className="size-4 text-chart-4" aria-hidden />}
                            <span className="font-medium">{shift.ad_set_name || "An ad set"}</span>
                            <Badge variant="outline" className={look.className}>{look.label}</Badge>
                            <span className="text-xs text-muted-foreground">
                              {formatDateTime(shift.created_at)} · {shift.by === "member" ? "run by a member" : "daily run"}
                            </span>
                          </div>
                          {shift.status === "applied" && (
                            <p>
                              {money(shift.from_daily_budget_minor)} → {money(shift.to_daily_budget_minor)} a day ·{" "}
                              {METRIC_LABELS[shift.metric]} {formatScore(shift.metric, shift.metric_value, money)} over{" "}
                              {formatDay(shift.window.from)} – {formatDay(shift.window.to)}
                            </p>
                          )}
                          {shift.message && <p className="text-xs text-muted-foreground">{shift.message}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </>
            )}
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      <AlertDialog open={confirmRun} onOpenChange={setConfirmRun}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Run it now?</AlertDialogTitle>
            <AlertDialogDescription>
              OrbitOps will read how each ad set has done over the last {lookback} days and move up to{" "}
              {shiftPercent}% of the weakest one&apos;s daily budget to the strongest, at {campaign.provider_name}.
              Both ad sets keep a budget between {money(minMinor)} and {money(maxMinor)} a day. This changes
              what your ads spend from today.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runNow}>Run it now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
