"use client";

import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatMoneyMinor } from "@/lib/ads/format";
import type { AdCampaignBudgetProgress } from "@/lib/store/slices/adIntegrationsSlice";

// How much of a campaign's budget has gone. The same colours and the same words
// as the plan usage meters elsewhere in the app, so "nearly used up" reads the
// same wherever a limit appears — and, as there, the state is always in words
// too, never carried by the colour alone.
//
// What the figure covers is not the same for both kinds of budget: a daily
// budget is measured against today, a lifetime budget against the whole
// campaign. The API says which, so this never has to guess.

const PERIOD_TEXT: Record<string, string> = {
  today: "spent today",
  campaign_to_date: "spent so far",
};

const PERIOD_FULL: Record<string, string> = {
  today: "A daily budget starts again each day, so this is today's spend against today's budget.",
  campaign_to_date: "A lifetime budget is spent once over the campaign's whole run, so this is every day of it.",
};

// Amber from four fifths, red once it is gone. The thresholds match the plan
// usage meters, and 100% is "spent", not "over": a platform can run a little
// past a daily budget and that is worth seeing rather than hiding.
const toneOf = (percent: number) => (percent >= 100 ? "destructive" : percent >= 80 ? "warning" : "success");
const stateText = (percent: number) =>
  percent >= 100 ? "Budget used up" : percent >= 80 ? "Nearly used up" : "Within budget";
const textTone = (percent: number) =>
  percent >= 100 ? "text-destructive" : percent >= 80 ? "text-foreground" : "text-muted-foreground";

export function AdBudgetBar({
  progress,
  currency,
  compact = false,
}: {
  progress: AdCampaignBudgetProgress | null | undefined;
  currency: string | null;
  compact?: boolean;
}) {
  // No budget at the platform is not a budget of nothing: a Meta campaign can
  // keep its budget on its ad sets instead. Saying so beats a bar at 0%.
  if (!progress || !progress.available || progress.spent_percent === null) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-help text-xs text-muted-foreground underline decoration-dotted">No budget set</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            This campaign has no budget of its own at the ad platform — on Meta the budget can sit on
            the ad sets instead — so there is nothing to measure spend against.
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  const percent = progress.spent_percent;
  const period = progress.period ?? "campaign_to_date";
  const alert = progress.alert;
  // An alert already sent, in words. "Told at 80%" and "spending ahead of schedule" are
  // different facts and can both be true, so they are both said.
  const alertText = alert
    ? [
        alert.level_sent >= 100
          ? "Everyone who can see Ads has been told this budget is used up."
          : alert.level_sent >= 80
            ? "Everyone who can see Ads was told at 80%."
            : null,
        alert.ahead_of_pace ? "It is spending fast enough to run out before its run ends." : null,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const spent = formatMoneyMinor(progress.spent_minor, currency);
  const budget = formatMoneyMinor(progress.budget_minor, currency);
  const label = `${spent} of ${budget} ${PERIOD_TEXT[period] ?? "spent"} — ${percent}%`;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn("w-full cursor-help space-y-1", compact ? "min-w-28" : "min-w-40")}>
            <Progress
              // The bar itself stops at full; the number beside it still says
              // the real figure when a platform has overspent.
              value={Math.min(percent, 100)}
              tone={toneOf(percent)}
              aria-label={label}
            />
            {/* The words go with the bar everywhere, narrow cell included:
                a colour on its own is no use to somebody who cannot see it. */}
            <p className={cn("text-[11px] leading-tight", textTone(percent))}>
              {percent}% · {stateText(percent)}
              {/* Spending ahead of its run is the one state worth acting on while there
                  is still budget left, so it is on the row and not only in the tooltip. */}
              {alert?.ahead_of_pace && <span className="text-warning"> · ahead of schedule</span>}
            </p>
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs space-y-1">
          <p>{label}</p>
          <p className="text-xs">{PERIOD_FULL[period]}</p>
          <p className="text-xs">{stateText(percent)}.</p>
          {/* What was already said about this budget, so nobody wonders whether anyone
              was told. The alerts go to everyone who can see the Ads screens. */}
          {alertText && <p className="text-xs">{alertText}</p>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
