"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Megaphone } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { providerOfSourceName } from "@/lib/ads/lead-forms";
import type { Lead } from "@/lib/leads/types";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Where a lead came from, when it came from an ad platform's own lead form.
//
// Read-only everywhere. Nobody sets this by hand: the source is the platform's name and
// the campaign is whatever the platform said the submission came from, both written when
// the lead arrived. Saying so matters because these leads behave differently from the
// ones a person typed in — nobody spoke to them, and the answers came from a form.

const PROVIDER_LABEL = { meta: "Meta", google: "Google" } as const;

// Links to the campaigns tab, filtered to that platform and searching the campaign's
// name, which is as close to "that campaign" as this product has: there is no page for a
// single campaign. Only offered to a member who may read the Ads module at all.
const campaignHref = (org: string, provider: "meta" | "google", name: string) => {
  const params = new URLSearchParams({ platform: provider, q: name });
  return `${buildOrgRoute(org, pageRoutes.adsManagerCampaigns)}?${params}`;
};

export function LeadOriginBadge({ lead, className }: { lead: Pick<Lead, "sourceName">; className?: string }) {
  const provider = providerOfSourceName(lead.sourceName);
  if (!provider) return null;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={className}>
            <Megaphone className="size-3" aria-hidden /> {PROVIDER_LABEL[provider]} form
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-wrap">
          This lead filled in a lead form on {PROVIDER_LABEL[provider]} and came in on its own.
          Nobody has spoken to them yet.
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// The line on the lead's own panel: which platform's form it came from, and the campaign
// it can be traced back to. The campaign shows for any lead that has one, including a
// campaign somebody linked by hand.
export function LeadOriginLine({ lead }: { lead: Pick<Lead, "sourceName" | "adCampaign"> }) {
  const params = useParams<{ orgnization: string }>();
  const { can } = useAuth();
  const provider = providerOfSourceName(lead.sourceName);
  const campaign = lead.adCampaign;

  if (!provider && !campaign) return null;

  const campaignName = campaign?.name ?? null;
  const campaignProvider = (campaign?.provider === "meta" || campaign?.provider === "google" ? campaign.provider : provider) ?? null;
  const linkable = campaignName && campaignProvider && can("ads.view");

  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
      {provider && (
        <>
          <span>Came from:</span>
          <span className="text-foreground">{PROVIDER_LABEL[provider]} lead form</span>
        </>
      )}
      {campaign && (
        <>
          <span>{provider ? "·" : ""} Campaign:</span>
          {linkable ? (
            <Link
              className="inline-flex items-center gap-1 text-foreground underline"
              href={campaignHref(params?.orgnization ?? "", campaignProvider, campaignName)}
            >
              {campaignName}
              <ExternalLink className="size-3" aria-hidden />
            </Link>
          ) : (
            <span className="text-foreground">{campaignName ?? campaign.id}</span>
          )}
        </>
      )}
    </p>
  );
}
