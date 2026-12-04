"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useAdManagerQuery } from "@/hooks/useAdManagerQuery";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { notify } from "@/lib/commonFunctions";
import { formatDay, formatMoneyMinor } from "@/lib/ads/format";
import {
  AD_SET_BADGE,
  describeAdSetError,
  describeTargeting,
  type AdSet,
  type AdSetStatus,
} from "@/lib/ads/ad-sets";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetAdCampaigns, type AdCampaign, type AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { reqToDeleteAdSet, reqToGetAdSets } from "@/lib/store/slices/adSetsSlice";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AdSetFormDialog } from "@/components/ads/ad-set-form-dialog";
import { AdSetPublishDialog } from "@/components/ads/ad-set-publish-dialog";
import { AdOptimisationPanel } from "@/components/ads/optimisation-panel";

// The Ad Sets tab: the ad sets inside one campaign, with what each is aimed at,
// what it may spend and when it runs.
//
// An ad set belongs to a campaign, so a campaign has to be picked before there
// is anything to list. The picker is filled from the campaigns the hourly sync
// already stored, which is also why a campaign that exists at a platform but has
// not been synced yet does not appear.
//
// Everything on this screen but Publish is OrbitOps' own record: drafts are
// made, changed and deleted with no ad platform involved, which is what makes it
// safe to work here before any account is connected.

const ALL = "__all__";

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: ALL, label: "Any status" },
  { value: "draft", label: "Drafts" },
  { value: "pending_publish", label: "Publishing" },
  { value: "published", label: "Published" },
  { value: "paused", label: "Paused" },
  { value: "error", label: "Errors" },
];

function StatusBadge({ adSet }: { adSet: AdSet }) {
  const badge = AD_SET_BADGE[adSet.status];
  // The API's own message wins when there is one: it says what went wrong, while
  // the badge's hint only says what the status means.
  const detail = adSet.error || badge.hint;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className={cn("cursor-help", badge.className)}>
            {adSet.status_label || badge.label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{detail}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function AdSetRow({
  adSet,
  canManage,
  busyDelete,
  busyPublish,
  onEdit,
  onPublish,
  onDelete,
}: {
  adSet: AdSet;
  canManage: boolean;
  busyDelete: boolean;
  busyPublish: boolean;
  onEdit: () => void;
  onPublish: () => void;
  onDelete: () => void;
}) {
  const budget = adSet.budget;
  const typed = budget.set_figure === "daily" ? budget.daily_budget_minor : budget.lifetime_budget_minor;

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold">{adSet.name}</h3>
              <StatusBadge adSet={adSet} />
            </div>
            <p className="text-sm text-muted-foreground">{describeTargeting(adSet.targeting)}</p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Publish is kept visually apart from the rest: it is the only
                  button here that reaches an ad platform. */}
              {adSet.can_publish && (
                <Button size="sm" onClick={onPublish} disabled={busyPublish}>
                  {busyPublish ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
                  Publish
                </Button>
              )}
              {adSet.can_edit && (
                <Button size="sm" variant="outline" onClick={onEdit}>
                  <Pencil className="size-4" aria-hidden />
                  Edit
                </Button>
              )}
              {adSet.can_delete && (
                <Button size="sm" variant="outline" onClick={onDelete} disabled={busyDelete}>
                  {busyDelete ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                  Delete
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <p>
            <span className="text-muted-foreground">
              {budget.set_figure === "daily" ? "Per day" : "Whole run"}:{" "}
            </span>
            {formatMoneyMinor(typed, adSet.currency)}
          </p>
          <p>
            <span className="text-muted-foreground">Runs: </span>
            {formatDay(adSet.start_date)}
            {adSet.end_date ? ` – ${formatDay(adSet.end_date)}` : " onwards"}
          </p>
          <p>
            <span className="text-muted-foreground">Age: </span>
            {adSet.age_label}
          </p>
        </div>

        {/* Said in the row as well as the badge's tooltip: an error nobody
            hovers over is an error nobody reads. */}
        {adSet.error && <p className="text-sm text-destructive">{adSet.error}</p>}

        {adSet.live_at_platform && (
          <p className="text-xs text-muted-foreground">
            This ad set exists at {adSet.campaign?.provider_name ?? "the ad platform"}
            {adSet.published_at ? ` since ${formatDay(adSet.published_at)}` : ""}. Changes made there are not
            copied back here yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function AdSetsView({ platforms }: { platforms: { provider: AdProvider; name: string }[] }) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const { can } = useAuth();
  const canManage = can("ads.manage");
  const { platform, search } = useAdManagerQuery();

  const { campaigns, campaignsLoading } = useAppSelector((state) => state.adIntegrations);
  const { items, pagination, note, isLoading, error, deletingId, publishingId } = useAppSelector((state) => state.adSets);

  // WhatsApp is not a connection of its own: Click-to-WhatsApp ads are Meta ads,
  // so choosing it lists the Meta campaigns.
  const scope: AdProvider | undefined = platform === "all" ? undefined : platform === "whatsapp" ? "meta" : platform;

  const [campaignId, setCampaignId] = useState<string>("");
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdSet | null>(null);
  const [publishing, setPublishing] = useState<AdSet | null>(null);
  const [deleting, setDeleting] = useState<AdSet | null>(null);

  // The campaign picker. The search box in the Ad Manager header narrows it, so
  // an organization with hundreds of campaigns can still find one.
  useEffect(() => {
    dispatch(
      reqToGetAdCampaigns({
        data: { provider: scope ?? "all", search: search || undefined, limit: 100 },
      }),
    );
  }, [dispatch, scope, search]);

  const options: AdCampaign[] = useMemo(() => campaigns?.campaigns ?? [], [campaigns]);

  // The chosen campaign is dropped as soon as it is no longer in the list — a
  // different platform, or a search that excludes it — so the ad sets on screen
  // always belong to a campaign the picker is actually showing.
  useEffect(() => {
    if (options.length === 0) {
      if (campaignId) setCampaignId("");
      return;
    }
    if (!options.some((campaign) => campaign.id === campaignId)) {
      setCampaignId(options[0].id);
      setPage(1);
    }
  }, [options, campaignId]);

  const campaign = options.find((entry) => entry.id === campaignId) ?? null;

  const load = useCallback(() => {
    if (!campaignId) return;
    dispatch(
      reqToGetAdSets({
        data: {
          campaignId,
          status: status === ALL ? undefined : (status as AdSetStatus),
          page,
        },
      }),
    );
  }, [dispatch, campaignId, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const connectionsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManager);
  const campaignsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManagerCampaigns);

  const remove = () => {
    if (!deleting) return;
    const target = deleting;
    dispatch(
      reqToDeleteAdSet({
        data: { id: target.id },
        onSuccess: () => {
          notify(`"${target.name}" was deleted. Nothing was ever sent to an ad platform for it.`, { type: "success" });
          setDeleting(null);
        },
        onFailure: (failure) => {
          notify(describeAdSetError(failure, "The ad set wasn't deleted."), { type: "error" });
          setDeleting(null);
          load();
        },
      }),
    );
  };

  const newAdSet = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      {platform === "whatsapp" && (
        <Alert role="status">
          <AlertDescription>
            <p>
              Click-to-WhatsApp ads are Meta ads, so these are your Meta campaigns and their ad sets.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="ad-sets-campaign">Campaign</Label>
            <Select
              value={campaignId || undefined}
              onValueChange={(value) => {
                setCampaignId(value);
                setPage(1);
              }}
              disabled={options.length === 0}
            >
              <SelectTrigger id="ad-sets-campaign" className="w-72">
                <SelectValue placeholder={campaignsLoading ? "Loading campaigns…" : "No campaign to choose"} />
              </SelectTrigger>
              <SelectContent>
                {options.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.name || entry.external_id}
                    {platform === "all" ? ` · ${entry.provider_name}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="ad-sets-status">Status</Label>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
            >
              <SelectTrigger id="ad-sets-status" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTERS.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && campaign && (
          <Button onClick={newAdSet}>
            <Plus className="size-4" aria-hidden />
            New ad set
          </Button>
        )}
      </div>

      {search && options.length > 0 && (
        <p className="text-xs text-muted-foreground">
          The campaign list is narrowed to names matching &ldquo;{search}&rdquo;.
        </p>
      )}

      {/* No campaign means no ad set can exist yet, and the reason matters: a
          plan without a platform, a platform not connected, or simply nothing
          synced yet are three different things to do something about. */}
      {!campaignsLoading && options.length === 0 && (
        <Alert role="status">
          <AlertTitle>There is no campaign to put an ad set in</AlertTitle>
          <AlertDescription>
            <p>
              An ad set belongs to a campaign, and OrbitOps has no campaigns stored
              {search ? " matching that search" : ""}
              {scope ? ` for ${platforms.find((entry) => entry.provider === scope)?.name ?? scope}` : ""}.{" "}
              <Link className="underline" href={campaignsHref}>
                Check the Campaigns tab
              </Link>
              , or{" "}
              <Link className="underline" href={connectionsHref}>
                connect an ad platform
              </Link>{" "}
              if you haven&apos;t yet.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Google Ads has no ad set: its budget, dates, locations and languages
          live on the campaign itself. A draft can still be written and kept
          here, but it cannot be published, and saying so now is better than a
          refusal at the end. */}
      {campaign?.provider === "google" && (
        <Alert role="status">
          <CircleAlert aria-hidden />
          <AlertTitle>Google ad sets can be planned here, not published</AlertTitle>
          <AlertDescription>
            <p>
              Google Ads keeps the budget, dates, locations and languages on the campaign rather than on an
              ad set, so OrbitOps won&apos;t publish one to Google — it would have to change the campaign
              instead, which is not what you asked for. Drafts here are yours to plan with.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Auto-optimisation sits above the list, not inside the ad set form: it is a
          decision about this campaign's ad sets as a group, which is the only level at
          which moving budget between them means anything. */}
      {campaign && (
        <AdOptimisationPanel
          campaign={{
            id: campaign.id,
            name: campaign.name,
            provider: campaign.provider,
            provider_name: campaign.provider_name,
            currency: campaign.currency ?? campaign.account?.currency ?? null,
          }}
          canManage={canManage}
        />
      )}

      {error && (
        <div className="space-y-3">
          <Alert variant="destructive" role="status">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      )}

      {campaign && isLoading && items.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading ad sets…
        </p>
      )}

      {campaign && !isLoading && items.length === 0 && !error && (
        <Card>
          <CardContent className="space-y-2 pt-6">
            <p className="font-medium">
              {status === ALL
                ? `No ad sets in ${campaign.name || campaign.external_id} yet`
                : "No ad sets with that status"}
            </p>
            <p className="text-sm text-muted-foreground">
              {status === ALL
                ? "An ad set holds who the ads are shown to, what may be spent and when it runs. Saving one keeps it here as a draft — nothing is sent to the ad platform until you publish it."
                : "Try a different status."}
            </p>
            {canManage && status === ALL && (
              <Button className="mt-2" onClick={newAdSet}>
                <Plus className="size-4" aria-hidden />
                New ad set
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {items.map((adSet) => (
          <AdSetRow
            key={adSet.id}
            adSet={adSet}
            canManage={canManage}
            busyDelete={deletingId === adSet.id}
            busyPublish={publishingId === adSet.id}
            onEdit={() => {
              setEditing(adSet);
              setFormOpen(true);
            }}
            onPublish={() => setPublishing(adSet)}
            onDelete={() => setDeleting(adSet)}
          />
        ))}
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} ad set
            {pagination.total === 1 ? "" : "s"}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || isLoading} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages || isLoading}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {note && <p className="text-xs text-muted-foreground">{note}</p>}

      {campaign && (
        <AdSetFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          campaign={{
            id: campaign.id,
            name: campaign.name,
            provider: campaign.provider,
            provider_name: campaign.provider_name,
            currency: campaign.currency ?? campaign.account?.currency ?? null,
          }}
          adSet={editing}
          onSaved={load}
        />
      )}

      <AdSetPublishDialog
        adSet={publishing}
        onOpenChange={(open) => {
          if (!open) setPublishing(null);
        }}
        onPublished={load}
      />

      <AlertDialog open={!!deleting} onOpenChange={(open) => (open ? undefined : setDeleting(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleting?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the ad set from OrbitOps. It was never sent to an ad platform, so nothing
              changes there and no spending is affected. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Delete ad set</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
