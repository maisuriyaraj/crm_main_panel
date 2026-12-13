"use client";

import { CircleAlert, Loader2, Pencil, Play, Trophy, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatCount, formatDay, formatMoneyMinor } from "@/lib/ads/format";
import {
  APPLIED_BADGES,
  DECIDED_REASON_TEXT,
  METRIC_LABELS,
  STATUS_BADGES,
  TEST_REASON_TEXT,
  VARIABLE_LABELS,
  formatConfidence,
  formatTestMetric,
  type AdTest,
  type AdTestVariant,
} from "@/lib/ads/ab-tests";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// One A/B test, as a card (SRS 6.9, AD-AB2): its variants with a progress bar and the
// metric value each one scored, and a Winner badge once there is a winner.
//
// Three rules the API's shape puts on this card:
//
//   - **A bar is a comparison, not a percentage of anything.** The API sends each
//     variant's `share` already scaled so the best variant has the longest bar — on
//     cost per click too, where the lowest figure is the best one. The card never does
//     that arithmetic itself, so no screen can get the direction wrong.
//   - **A figure that is not known reads as "Not available", never as zero.** A 0% CTR
//     means nobody clicked; an unknown one means nothing has been read.
//   - **"Winning" and "won" are different claims.** Before a winner is stored the card
//     says which variant is *leading* and how close it is. Only a stored winner gets the
//     Trophy, and the line under it says whether the gap was conclusive or the test
//     simply ran out of time.

function WinnerBadge({ test }: { test: AdTest }) {
  if (!test.winner) return null;
  const reason = test.winner.reason;
  const detail =
    test.winner.message || (reason ? DECIDED_REASON_TEXT[reason] : null) || "This variant won the test.";
  const confidence = formatConfidence(test.winner.confidence);
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="cursor-help border-transparent bg-chart-2/15 text-chart-2">
            <Trophy className="size-3" aria-hidden />
            Winner
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          {detail}
          {confidence ? ` Confidence: ${confidence}.` : ""}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function VariantRow({
  variant,
  test,
  currency,
}: {
  variant: AdTestVariant;
  test: AdTest;
  currency: string | null;
}) {
  const money = (minor: number | null) => formatMoneyMinor(minor, currency);
  const value = formatTestMetric(test.success_metric, variant.metric_value, money);
  const leading = test.leading && test.leading.variant_id === variant.id;

  // Null share means nothing is known for this variant, which is not the same as a
  // share of zero — so the bar is left empty and the figure beside it says why.
  const percent = variant.share === null ? 0 : Math.round(variant.share * 100);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{variant.label}</span>
          {variant.is_winner && <WinnerBadge test={test} />}
          {!variant.is_winner && leading && !test.winner && (
            <Badge variant="outline" className="border-transparent bg-chart-1/15 text-chart-1">
              Leading
            </Badge>
          )}
          {variant.applied_action === "paused" && (
            <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">
              Paused
            </Badge>
          )}
          {variant.applied_action === "kept" && (
            <Badge variant="outline" className="border-transparent bg-chart-2/15 text-chart-2">
              Kept running
            </Badge>
          )}
          {variant.ad_set && !variant.ad_set.live_at_platform && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="cursor-help border-transparent bg-muted text-muted-foreground">
                    Not published
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">{TEST_REASON_TEXT.not_live_at_platform}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            variant.metric_available ? "" : "text-muted-foreground",
          )}
        >
          {value}
        </span>
      </div>

      <Progress
        value={percent}
        tone={variant.is_winner ? "success" : "default"}
        aria-label={`${variant.label}: ${value} ${METRIC_LABELS[test.success_metric]}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">
          {variant.value || variant.ad_set?.name || "—"}
        </span>
        {/* The raw counts behind the rate, so a 4% CTR on 50 impressions is never
            mistaken for a 4% CTR on 50,000. */}
        {variant.figures && (
          <span className="tabular-nums">
            {formatCount(variant.figures.impressions)} impressions · {formatCount(variant.figures.clicks)} clicks
            {variant.figures.conversions !== null ? ` · ${formatCount(variant.figures.conversions)} conversions` : ""}
            {variant.figures.spend_minor !== null ? ` · ${money(variant.figures.spend_minor)}` : ""}
          </span>
        )}
      </div>
    </div>
  );
}

export function AdTestCard({
  test,
  canManage,
  busyStart,
  busyCancel,
  busyApply,
  busyDelete,
  onEdit,
  onStart,
  onCancel,
  onApply,
  onDelete,
}: {
  test: AdTest;
  canManage: boolean;
  busyStart: boolean;
  busyCancel: boolean;
  busyApply: boolean;
  busyDelete: boolean;
  onEdit: () => void;
  onStart: () => void;
  onCancel: () => void;
  onApply: () => void;
  onDelete: () => void;
}) {
  const badge = STATUS_BADGES[test.status];
  const currency = test.campaign?.currency ?? null;
  const applied = test.applied ? APPLIED_BADGES[test.applied.status] : null;
  const anyBusy = busyStart || busyCancel || busyApply || busyDelete;

  // Why there is no result yet, in one sentence. The API's own wording wins; the
  // local text is a fallback so the card always says something.
  const noFigures =
    !test.figures_available &&
    (test.figures_unavailable_message ||
      (test.figures_unavailable_reason ? TEST_REASON_TEXT[test.figures_unavailable_reason] : null));

  const leadingNote =
    !test.winner && test.leading && (test.leading.message || (test.leading.reason ? TEST_REASON_TEXT[test.leading.reason] : null));

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold">{test.name}</h3>
              <Badge variant="outline" className={badge.className}>
                {test.status_label || badge.label}
              </Badge>
              {applied && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className={cn("cursor-help", applied.className)}>
                        {applied.label}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      {test.applied?.note || applied.label}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Testing <strong>{test.variable_label || VARIABLE_LABELS[test.variable]}</strong>, judged on{" "}
              {test.success_metric_label || METRIC_LABELS[test.success_metric]}
              {test.higher_is_better ? " (higher is better)" : " (lower is better)"} ·{" "}
              {formatDay(test.starts_on)} to {formatDay(test.ends_on)}
              {test.days ? ` · ${test.days} days` : ""}
            </p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {test.can_start && (
                <Button size="sm" onClick={onStart} disabled={anyBusy}>
                  {busyStart ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
                  Start
                </Button>
              )}
              {test.can_apply && (
                <Button size="sm" onClick={onApply} disabled={anyBusy}>
                  {busyApply ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trophy className="size-4" aria-hidden />}
                  Apply winner
                </Button>
              )}
              {test.can_edit && (
                <Button size="sm" variant="outline" onClick={onEdit} disabled={anyBusy}>
                  <Pencil className="size-4" aria-hidden />
                  Edit
                </Button>
              )}
              {test.can_cancel && (
                <Button size="sm" variant="outline" onClick={onCancel} disabled={anyBusy}>
                  {busyCancel ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />}
                  Cancel
                </Button>
              )}
              {test.can_delete && (
                <Button size="sm" variant="ghost" onClick={onDelete} disabled={anyBusy}>
                  {busyDelete ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  Delete
                </Button>
              )}
            </div>
          )}
        </div>

        {/* How far through its run the test is — the test's own progress, which is a
            different thing from each variant's share of the figures. */}
        {test.has_started && test.progress !== null && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{test.has_ended ? "Run finished" : "Run progress"}</span>
              <span className="tabular-nums">{Math.round(test.progress * 100)}%</span>
            </div>
            <Progress value={Math.round(test.progress * 100)} aria-label="How far through its run the test is" />
          </div>
        )}

        <div className="space-y-4">
          {test.variants.map((variant) => (
            <VariantRow key={variant.id} variant={variant} test={test} currency={currency} />
          ))}
        </div>

        {/* Why there are no figures. Said plainly, because a card of empty bars with no
            explanation reads as a broken feature rather than a platform that has not
            been set up. */}
        {noFigures && (
          <Alert role="status">
            <CircleAlert aria-hidden />
            <AlertTitle>No figures yet</AlertTitle>
            <AlertDescription>
              <p>{noFigures}</p>
            </AlertDescription>
          </Alert>
        )}

        {/* The winner's own line, or how close the leader is. Never both. */}
        {test.winner && (
          <p className="text-sm">
            <strong>
              {test.variants.find((variant) => variant.id === test.winner?.variant_id)?.label ?? "A variant"}
            </strong>{" "}
            won.{" "}
            {test.winner.message ||
              (test.winner.reason ? DECIDED_REASON_TEXT[test.winner.reason] : "")}{" "}
            {formatConfidence(test.winner.confidence)
              ? `Confidence ${formatConfidence(test.winner.confidence)}.`
              : ""}
          </p>
        )}

        {!test.winner && test.figures_available && leadingNote && (
          <p className="text-sm text-muted-foreground">
            {leadingNote}
            {test.leading?.confidence !== null && test.leading?.confidence !== undefined
              ? ` Confidence so far: ${formatConfidence(test.leading.confidence)} — a winner is called at ${formatConfidence(test.confidence_required)}.`
              : ""}
          </p>
        )}

        {/* AD-AB3, said on the card so nobody is surprised by a pause they set up weeks
            ago. */}
        {test.auto_apply_winner && !test.applied && (
          <p className="text-xs text-muted-foreground">
            When this test has a winner, OrbitOps will pause the other variants&apos; ad sets automatically.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
