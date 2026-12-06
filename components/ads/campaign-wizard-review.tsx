"use client";

import { Pencil } from "lucide-react";

import { formatDay, formatMoneyMinor } from "@/lib/ads/format";
import {
  objectiveLabel,
  type CampaignDraft,
  type CampaignWizardStep,
} from "@/lib/ads/campaign-drafts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

// The Review step: everything entered, in one place.
//
// Nothing here is editable in place. Each line links back to the step that owns
// it, so a change is made where its own rules live — a budget edited here would
// not know that a lifetime figure needs an end date.
export function CampaignReviewStep({
  draft,
  onJump,
}: {
  draft: CampaignDraft;
  onJump: (step: CampaignWizardStep) => void;
}) {
  const budget = draft.budget;
  const typed = budget.set_figure === "lifetime" ? budget.budget_lifetime_minor : budget.budget_daily_minor;
  const other = budget.set_figure === "lifetime" ? budget.budget_daily_minor : budget.budget_lifetime_minor;

  const rows: { step: CampaignWizardStep | null; label: string; value: React.ReactNode }[] = [
    {
      step: null,
      label: "Platform and ad account",
      value: (
        <>
          {draft.provider_name}
          {draft.account?.name ? ` · ${draft.account.name}` : ""}
          {draft.currency ? ` · ${draft.currency}` : ""}
        </>
      ),
    },
    {
      step: "objective",
      label: "Objective",
      value: objectiveLabel(draft.provider, draft.objective) ?? "Not set",
    },
    { step: "name", label: "Campaign name", value: draft.name || "Not set" },
    {
      step: "budget",
      label: "Budget",
      value: typed === null ? (
        "Not set"
      ) : (
        <>
          {formatMoneyMinor(typed, draft.currency)} {budget.set_figure === "daily" ? "a day" : "in total"}
          {other !== null && budget.days ? (
            <span className="text-muted-foreground">
              {" "}
              (about {formatMoneyMinor(other, draft.currency)}{" "}
              {budget.set_figure === "daily" ? "in total" : "a day"} over {budget.days}{" "}
              {budget.days === 1 ? "day" : "days"})
            </span>
          ) : null}
        </>
      ),
    },
    {
      step: "schedule",
      label: "Schedule",
      value: draft.schedule.starts_at ? (
        <>
          From {formatDay(draft.schedule.starts_at)}
          {draft.schedule.ends_at ? ` to ${formatDay(draft.schedule.ends_at)}` : ", with no end date"}
        </>
      ) : (
        "Not set"
      ),
    },
    {
      step: "audience",
      label: "Audience",
      value:
        draft.audience.ad_set_count > 0
          ? `${draft.audience.ad_set_count} ad ${draft.audience.ad_set_count === 1 ? "set" : "sets"} hold the targeting`
          : "Not set",
    },
    {
      step: "creatives",
      label: "Creative",
      value: draft.creative ? (
        <>
          {draft.creative.name} <span className="text-muted-foreground">({draft.creative.type})</span>
          {draft.creative.headline ? (
            <span className="block text-muted-foreground">{draft.creative.headline}</span>
          ) : null}
        </>
      ) : (
        "Not set"
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Check everything before this campaign goes to {draft.provider_name}. Nothing has been sent
        yet — it is still only saved in OrbitOps.
      </p>

      <Card>
        <CardContent className="p-0">
          {rows.map((row, index) => (
            <div key={row.label}>
              {index > 0 ? <Separator /> : null}
              <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm text-muted-foreground">{row.label}</p>
                  <p className="text-sm">{row.value}</p>
                </div>
                {/* The platform and the account have no step to go back to:
                    they were fixed when the draft was created. */}
                {row.step ? (
                  <Button variant="ghost" size="sm" onClick={() => onJump(row.step as CampaignWizardStep)}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
