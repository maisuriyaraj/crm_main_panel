"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  Eye,
  MousePointerClick,
  Percent,
  Receipt,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

import { formatCount, formatMoneyMinor, formatPercent } from "@/lib/ads/format";
import {
  METRIC_HELP,
  METRIC_LABELS,
  METRIC_ORDER,
  UNAVAILABLE_TEXT,
  changeTone,
  formatChangePct,
  formatMetricValue,
  isNewSinceLastPeriod,
  type AdKpiCard,
  type AdMetricKey,
} from "@/lib/ads/insights";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// A coloured icon per card, so the row is readable at a glance. The colour is
// only identity — it says which figure this is, never whether the figure is
// good news. That is the arrow's job, and it comes from the API.
const METRIC_ICONS: Record<AdMetricKey, { icon: LucideIcon; className: string }> = {
  reach: { icon: Users, className: "text-chart-1 bg-chart-1/10" },
  impressions: { icon: Eye, className: "text-chart-2 bg-chart-2/10" },
  clicks: { icon: MousePointerClick, className: "text-chart-3 bg-chart-3/10" },
  ctr: { icon: Percent, className: "text-chart-4 bg-chart-4/10" },
  cpc: { icon: Receipt, className: "text-chart-5 bg-chart-5/10" },
  cpm: { icon: Receipt, className: "text-chart-1 bg-chart-1/10" },
  roas: { icon: TrendingUp, className: "text-chart-2 bg-chart-2/10" },
  spend: { icon: BadgeIndianRupee, className: "text-primary bg-primary/10" },
  average_roas: { icon: TrendingUp, className: "text-chart-4 bg-chart-4/10" },
};

const ARROWS = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight };

// Good, bad or neither, worked out from the API's `favorable_direction`. This is
// why a falling CPC can be green and a falling ROAS red without this file
// knowing anything about either metric.
const TONE_CLASS = {
  good: "text-success",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

const formatHelpers = { money: formatMoneyMinor, count: formatCount, percent: formatPercent };

function KpiChange({ card }: { card: AdKpiCard }) {
  if (!card.available) return null;
  if (isNewSinceLastPeriod(card)) {
    return <p className="text-xs text-muted-foreground">New this period</p>;
  }
  if (!card.comparable || !card.direction) {
    return <p className="text-xs text-muted-foreground">No earlier period to compare</p>;
  }
  const Arrow = ARROWS[card.direction];
  const tone = changeTone(card);
  const pct = formatChangePct(card);
  return (
    <p className={cn("flex items-center gap-1 text-xs", TONE_CLASS[tone])}>
      <Arrow className="size-3.5" aria-hidden />
      <span>{pct ?? "—"}</span>
      <span className="text-muted-foreground">vs previous period</span>
    </p>
  );
}

function KpiCard({ card }: { card: AdKpiCard }) {
  const { icon: Icon, className } = METRIC_ICONS[card.metric];
  const reason = card.unavailable_reason;

  return (
    <Card>
      <CardContent className="space-y-2 pt-6">
        <div className="flex items-start justify-between gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <p className="cursor-help text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {METRIC_LABELS[card.metric]}
              </p>
            </TooltipTrigger>
            <TooltipContent>{METRIC_HELP[card.metric]}</TooltipContent>
          </Tooltip>
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", className)}>
            <Icon className="size-4" aria-hidden />
          </span>
        </div>

        {/* An unavailable figure is said in words, in ordinary text. It is not
            styled as an error and never shown as 0: nothing is broken, the
            number simply does not exist for this period. */}
        {card.available ? (
          <p className="text-2xl font-semibold tabular-nums">{formatMetricValue(card, formatHelpers)}</p>
        ) : (
          <p className="text-base font-medium text-muted-foreground">Not available</p>
        )}

        {card.available ? (
          <KpiChange card={card} />
        ) : (
          <p className="text-xs text-muted-foreground">{reason ? UNAVAILABLE_TEXT[reason] : "This figure isn't collected yet."}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function AdKpiCardsSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
      {METRIC_ORDER.map((metric) => (
        <Card key={metric}>
          <CardContent className="space-y-3 pt-6">
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="size-8 rounded-lg" />
            </div>
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// The nine cards the product asks for, in the order it asks for them.
export function AdKpiCards({ cards }: { cards: Record<AdMetricKey, AdKpiCard> }) {
  return (
    <TooltipProvider>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
        {METRIC_ORDER.map((metric) => {
          const card = cards[metric];
          if (!card) return null;
          return <KpiCard key={metric} card={card} />;
        })}
      </div>
    </TooltipProvider>
  );
}
