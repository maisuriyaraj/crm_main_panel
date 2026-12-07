"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { formatCount, formatMoneyMinor } from "@/lib/ads/format";
import {
  LIFECYCLE_LABELS,
  figureReasonText,
  hasStages,
  type AdAttributionResponse,
  type AdAttributionRow,
  type AdAttributionStage,
  type AdFigure,
} from "@/lib/ads/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AdApiNotes } from "@/components/ads/currency-notice";

// The view that closes the loop with Leads: per campaign, how many leads it
// brought in, what each one cost, and how far they have got in the pipeline.
//
// The stage breakdown deliberately reads as the Leads board rather than as an
// ad report: each stage keeps the name the tenant gave it, and won and lost are
// marked as the ends of the road — a member should recognise their own pipeline
// here.
//
// Two honesty rules the API sets and this view keeps.
//
// **Cost per lead is left out rather than guessed.** Spend with no leads, leads
// with no spend, and spend across two currencies are three different situations,
// and the API names which one it is so the reason is worded the same everywhere.
// Nothing here ever divides one currency's spend by another's leads.
//
// **Lead counts are only the leads this member may see**, while spend is the
// whole ad account's. So somebody restricted to their own leads can read a cost
// per lead that looks far too high, and the view says that in plain words rather
// than letting the figure mislead.

// A campaign name links through to the Leads screen filtered to that campaign.
// `ad_campaign_id` is a filterable lead field, so the link carries the same
// condition tree the advanced filter dialog would have built — which is why it
// lands on a real filtered list rather than on a search box full of a name that
// two campaigns could share.
const leadsForCampaignHref = (org: string, campaignId: string) => {
  const filter = JSON.stringify({
    operator: "and",
    conditions: [{ field: "ad_campaign_id", op: "is", value: campaignId }],
  });
  return `${buildOrgRoute(org, pageRoutes.leads)}?filter=${encodeURIComponent(filter)}`;
};

// How many of a member's leads are counted here, said once in their own terms.
const SCOPE_NOTE: Record<string, string> = {
  own: "You see your own leads, so these counts are yours alone while the spend is the whole account's — which can make cost per lead read high.",
  team: "You see your team's leads, so these counts are your team's while the spend is the whole account's — which can make cost per lead read high.",
};

export function AdAnalyticsAttribution({ data }: { data: AdAttributionResponse }) {
  const params = useParams<{ orgnization: string }>();
  const { can } = useAuth();
  const org = params?.orgnization ?? "";
  // Only offered to somebody who may open the Leads screen at all: a link to a
  // page that answers "no access" is worse than no link.
  const canOpenLeads = can("leads.view");
  const scopeNote = SCOPE_NOTE[data.lead_scope];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Lead attribution</h2>
        <p className="text-xs text-muted-foreground">
          The leads each campaign brought in, what they cost, and how far they have got in your pipeline.
        </p>
      </div>

      {/* One card per currency, because each ad account bills in its own and a
          single total over two of them would be invented rather than measured. */}
      {data.totals.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.totals.map((total) => (
            <Card key={total.currency}>
              <CardContent className="space-y-1 pt-6 text-sm">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {total.currency} · {total.campaigns} {total.campaigns === 1 ? "campaign" : "campaigns"}
                </p>
                <p className="text-xl font-semibold">{formatCount(total.leads)} leads</p>
                <p className="text-muted-foreground">
                  {formatMoneyMinor(total.spend_minor, total.currency)} spent ·{" "}
                  {figureValue(total.cost_per_lead_minor, total.currency)} per lead
                </p>
                {/* Why there is no figure, said plainly rather than shown as zero. */}
                {!total.cost_per_lead_minor.available && (
                  <p className="text-xs text-muted-foreground">
                    {figureReasonText(total.cost_per_lead_minor.unavailable_reason)}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {data.data.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="py-10 text-center text-sm text-muted-foreground">
              {data.empty_state?.message ??
                "No lead has been attributed to a campaign in this period. A lead is attributed when it arrives through an ad platform's own lead form, or when somebody links it to a campaign by hand."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.data.map((row) => (
            <CampaignRow
              key={row.campaign_id}
              row={row}
              href={canOpenLeads ? leadsForCampaignHref(org, row.campaign_id) : null}
            />
          ))}
        </div>
      )}

      {/* A campaign whose spend covers two currencies is named rather than
          quietly folded into a total it cannot belong to. */}
      {data.excluded_from_totals.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Left out of the totals because their spend covers more than one currency:{" "}
          {data.excluded_from_totals.map((campaign) => campaign.name ?? campaign.campaign_id).join(", ")}.
        </p>
      )}

      {scopeNote && <p className="text-xs text-muted-foreground">{scopeNote}</p>}
      <AdApiNotes notes={data.notes} />
    </div>
  );
}

// A figure that may not be known, shown as itself or as a dash.
const figureValue = (figure: AdFigure, currency: string | null) =>
  figure.available && figure.value !== null ? formatMoneyMinor(figure.value, currency) : "—";

function CampaignRow({ row, href }: { row: AdAttributionRow; href: string | null }) {
  const cplNote = !row.cost_per_lead_minor.available
    ? figureReasonText(row.cost_per_lead_minor.unavailable_reason)
    : null;
  // More than one entry means the campaign billed in two currencies this period,
  // and then there is no single spend figure to show either.
  const mixed = row.spend_by_currency.length > 1;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-sm font-medium">
              {href ? (
                <Link className="inline-flex items-center gap-1 underline" href={href}>
                  {row.name ?? "Untitled campaign"}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                </Link>
              ) : (
                (row.name ?? "Untitled campaign")
              )}
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {row.provider_name}
              {href && " · opens these leads on the Leads screen"}
            </p>
          </div>

          <dl className="flex flex-wrap items-start gap-x-6 gap-y-1 text-sm">
            <Figure label="Leads" value={formatCount(row.leads)} />
            <Figure
              label="Spend"
              value={
                mixed
                  ? row.spend_by_currency
                      .map((entry) => formatMoneyMinor(entry.spend_minor, entry.currency))
                      .join(" + ")
                  : formatMoneyMinor(row.spend_minor, row.currency)
              }
            />
            <Figure
              label="Cost per lead"
              value={figureValue(row.cost_per_lead_minor, row.currency)}
              note={cplNote}
            />
          </dl>
        </div>
      </CardHeader>
      <CardContent>
        {hasStages(row) ? (
          <StageBar stages={row.stages} total={row.leads} />
        ) : (
          <p className="text-xs text-muted-foreground">
            {row.leads === 0
              ? "No lead has been attributed to this campaign in this period."
              : "These leads haven't been given a stage on any pipeline yet."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string | null }) {
  const body = (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
  if (!note) return body;
  // The reason a figure is missing is worth reading but not worth taking a line
  // on every row, so it hangs off the "—" it explains.
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{body}</TooltipTrigger>
        <TooltipContent className="max-w-xs text-wrap">{note}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Won and lost are the ends of the road rather than deeper points of the funnel,
// so a stage is coloured by what it means — and the lifecycle each stage counts
// towards is the API's own reading of it, the same one the Leads screen makes.
const LIFECYCLE_COLOR: Record<string, string> = {
  active: "var(--chart-1)",
  closed: "var(--chart-2)",
  dead: "var(--chart-4)",
};

// How far this campaign's leads have got, as one bar of the tenant's own stages.
function StageBar({ stages, total }: { stages: AdAttributionStage[]; total: number }) {
  const counted = stages.filter((stage) => stage.leads > 0);
  // Shares are worked out against the stages actually counted, so the bar is
  // always full even if a lead has no stage at all.
  const sum = counted.reduce((acc, stage) => acc + stage.leads, 0) || 1;

  return (
    <div className="space-y-2">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
        {counted.map((stage) => (
          <span
            key={stage.stage_id ?? stage.name}
            className="h-full"
            style={{
              width: `${(stage.leads / sum) * 100}%`,
              backgroundColor: LIFECYCLE_COLOR[stage.lifecycle] ?? "var(--chart-1)",
            }}
          />
        ))}
      </div>

      {/* The bar in writing, because a segment two pixels wide tells nobody
          anything and a screen reader reads nothing off it at all. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {counted.map((stage) => (
          <li key={stage.stage_id ?? stage.name} className="flex items-center gap-1.5">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: LIFECYCLE_COLOR[stage.lifecycle] ?? "var(--chart-1)" }}
              aria-hidden
            />
            <span className={stage.lifecycle === "active" ? undefined : "font-medium"}>{stage.name}</span>
            <span className="tabular-nums text-muted-foreground">{formatCount(stage.leads)}</span>
            <span className="text-muted-foreground">({LIFECYCLE_LABELS[stage.lifecycle]})</span>
          </li>
        ))}
      </ul>

      {total > sum && (
        <p className="text-xs text-muted-foreground">
          {formatCount(total - sum)} of these leads have no stage on any pipeline yet.
        </p>
      )}
    </div>
  );
}

export function AdAnalyticsAttributionSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}
