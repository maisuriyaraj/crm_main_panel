"use client";

import { Check, Lock } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  CAMPAIGN_WIZARD_STEPS,
  LOCKED_STEPS,
  STEP_LABELS,
  stepBlockedReason,
  stepIsComplete,
  stepIsReachable,
  type CampaignDraft,
  type CampaignWizardStep,
} from "@/lib/ads/campaign-drafts";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// The nine steps down the side, and which of them can be opened.
//
// A step is only offered once every step before it has something saved — the
// same rule the API applies, so nobody is invited into a step the API will then
// refuse. A step that cannot be opened says why rather than just sitting there
// greyed out.
export function AdCampaignWizardRail({
  draft,
  current,
  onJump,
  frozen = false,
}: {
  draft: CampaignDraft;
  current: CampaignWizardStep;
  onJump: (step: CampaignWizardStep) => void;
  // True while the campaign is being published. Every step is held: the call
  // on its way decides what this campaign is, and its answer belongs on the
  // step that is waiting for it.
  frozen?: boolean;
}) {
  return (
    <TooltipProvider>
      <ol className="space-y-1">
        {CAMPAIGN_WIZARD_STEPS.map((step, index) => {
          const done = stepIsComplete(draft, step);
          const locked = LOCKED_STEPS.includes(step);
          const reachable = stepIsReachable(draft, step) && !frozen;
          const isCurrent = step === current;
          const reason = frozen
            ? `Waiting for ${draft.provider_name} to answer. Nothing can be changed until it has.`
            : stepBlockedReason(draft, step);

          const row = (
            <button
              type="button"
              disabled={!reachable}
              onClick={() => onJump(step)}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                isCurrent ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground",
                reachable && !isCurrent && "hover:bg-muted hover:text-foreground",
                !reachable && "cursor-not-allowed opacity-60",
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs",
                  done ? "border-primary bg-primary text-primary-foreground" : "border-border",
                )}
                aria-hidden
              >
                {done ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">{STEP_LABELS[step]}</span>
              {/* The platform and the account were fixed when the draft was
                  created: changing what a campaign bills to is a new draft, not
                  an edit. */}
              {locked && <Lock className="size-3.5 shrink-0" aria-hidden />}
            </button>
          );

          return (
            <li key={step}>
              {reason ? (
                <Tooltip>
                  {/* A disabled button fires no pointer events, so the tooltip
                      hangs off a wrapper instead. */}
                  <TooltipTrigger asChild>
                    <span className="block">{row}</span>
                  </TooltipTrigger>
                  <TooltipContent side="right">{reason}</TooltipContent>
                </Tooltip>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ol>
    </TooltipProvider>
  );
}
