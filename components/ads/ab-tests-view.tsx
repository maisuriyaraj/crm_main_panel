"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, Loader2, Plus } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useAdManagerQuery } from "@/hooks/useAdManagerQuery";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { notify } from "@/lib/commonFunctions";
import type { AdSet } from "@/lib/ads/ad-sets";
import type { AdTest, AdTestStatus } from "@/lib/ads/ab-tests";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToGetAdCampaigns, type AdCampaign, type AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { reqToGetAdSets } from "@/lib/store/slices/adSetsSlice";
import {
  reqToApplyAdTestWinner,
  reqToCancelAdTest,
  reqToDeleteAdTest,
  reqToGetAdTests,
  reqToStartAdTest,
} from "@/lib/store/slices/adAbTestsSlice";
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
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdTestCard } from "@/components/ads/ab-test-card";
import { AdTestFormDialog } from "@/components/ads/ab-test-form-dialog";

// The A/B testing tab: the tests running inside one campaign, each showing its variants,
// how they are doing and which one won.
//
// A test lives inside a campaign and compares that campaign's ad sets, so a campaign has
// to be picked before there is anything to list — the same shape as the Ad Sets tab, and
// filled from the same synced campaign list.
//
// Everything here but "Apply winner" is OrbitOps' own record: tests are made, started,
// cancelled and deleted with no ad platform involved. Applying the winner is the one
// action that reaches a platform, and it pauses ad sets that are spending, which is why
// it asks first.

const ALL = "__all__";

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: ALL, label: "Any status" },
  { value: "draft", label: "Drafts" },
  { value: "running", label: "Running" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export function AdAbTestsView({ platforms }: { platforms: { provider: AdProvider; name: string }[] }) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const { can } = useAuth();
  const canManage = can("ads.manage");
  const { platform, search } = useAdManagerQuery();

  const { campaigns, campaignsLoading } = useAppSelector((state) => state.adIntegrations);
  const { items, note, isLoading, error, startingId, cancellingId, applyingId, deletingId } = useAppSelector(
    (state) => state.adAbTests,
  );
  // The campaign's ad sets, so the form can offer them as variants.
  const adSets = useAppSelector((state) => state.adSets.items);

  // WhatsApp is not a connection of its own: Click-to-WhatsApp ads are Meta ads, so
  // choosing it lists the Meta campaigns.
  const scope: AdProvider | undefined = platform === "all" ? undefined : platform === "whatsapp" ? "meta" : platform;

  const [campaignId, setCampaignId] = useState<string>("");
  const [status, setStatus] = useState<string>(ALL);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdTest | null>(null);
  const [deleting, setDeleting] = useState<AdTest | null>(null);
  const [cancelling, setCancelling] = useState<AdTest | null>(null);
  const [applying, setApplying] = useState<AdTest | null>(null);

  useEffect(() => {
    dispatch(
      reqToGetAdCampaigns({
        data: { provider: scope ?? "all", search: search || undefined, limit: 100 },
      }),
    );
  }, [dispatch, scope, search]);

  const options: AdCampaign[] = useMemo(() => campaigns?.campaigns ?? [], [campaigns]);

  // The chosen campaign is dropped as soon as it leaves the list — a different platform,
  // or a search that excludes it — so the tests on screen always belong to a campaign
  // the picker is actually showing.
  useEffect(() => {
    if (options.length === 0) {
      if (campaignId) setCampaignId("");
      return;
    }
    if (!options.some((campaign) => campaign.id === campaignId)) {
      setCampaignId(options[0].id);
    }
  }, [options, campaignId]);

  const campaign = options.find((entry) => entry.id === campaignId) ?? null;

  const load = useCallback(() => {
    if (!campaignId) return;
    dispatch(
      reqToGetAdTests({
        data: { campaignId, status: status === ALL ? undefined : (status as AdTestStatus) },
      }),
    );
  }, [dispatch, campaignId, status]);

  useEffect(() => {
    load();
  }, [load]);

  // The ad sets to choose variants from. Loaded whenever the campaign changes, because
  // the form needs them before it opens rather than after.
  useEffect(() => {
    if (!campaignId) return;
    dispatch(reqToGetAdSets({ data: { campaignId, limit: 100 } }));
  }, [dispatch, campaignId]);

  const campaignAdSets: AdSet[] = useMemo(
    () => adSets.filter((adSet) => adSet.campaign_id === campaignId),
    [adSets, campaignId],
  );

  const connectionsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManager);
  const campaignsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManagerCampaigns);
  const adSetsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManagerAdSets);

  const describe = (failure: unknown, fallback: string) =>
    (failure as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

  const start = (test: AdTest) => {
    dispatch(
      reqToStartAdTest({
        data: { id: test.id },
        onSuccess: () => notify(`"${test.name}" is running. Nothing was sent to an ad platform.`, { type: "success" }),
        onFailure: (failure) => {
          notify(describe(failure, "The test wasn't started."), { type: "error" });
          load();
        },
      }),
    );
  };

  const confirmCancel = () => {
    if (!cancelling) return;
    const target = cancelling;
    dispatch(
      reqToCancelAdTest({
        data: { id: target.id },
        onSuccess: () => {
          notify(`"${target.name}" was cancelled. Every variant's ad set is still running as it was.`, {
            type: "success",
          });
          setCancelling(null);
        },
        onFailure: (failure) => {
          notify(describe(failure, "The test wasn't cancelled."), { type: "error" });
          setCancelling(null);
          load();
        },
      }),
    );
  };

  const confirmApply = () => {
    if (!applying) return;
    const target = applying;
    dispatch(
      reqToApplyAdTestWinner({
        data: { id: target.id },
        onSuccess: (result) => {
          // A partial apply is a real outcome, not a failure: some ad sets were paused
          // and some were not, and the message says which.
          notify(result.message || "The winner was applied.", {
            type: result.status === "applied" ? "success" : "info",
          });
          setApplying(null);
        },
        onFailure: (failure) => {
          notify(describe(failure, "Nothing was changed at the ad platform."), { type: "error" });
          setApplying(null);
          // A refused apply can still have paused some ad sets, so the list is reloaded
          // rather than guessed at.
          load();
        },
      }),
    );
  };

  const confirmDelete = () => {
    if (!deleting) return;
    const target = deleting;
    dispatch(
      reqToDeleteAdTest({
        data: { id: target.id },
        onSuccess: () => {
          notify(`"${target.name}" was deleted.`, { type: "success" });
          setDeleting(null);
        },
        onFailure: (failure) => {
          notify(describe(failure, "The test wasn't deleted."), { type: "error" });
          setDeleting(null);
          load();
        },
      }),
    );
  };

  const newTest = () => {
    setEditing(null);
    setFormOpen(true);
  };

  // How many of the losing variants would actually be paused, so the confirmation can
  // name a number rather than say "the others".
  const losersOf = (test: AdTest) =>
    test.variants.filter(
      (variant) => variant.id !== test.winner?.variant_id && variant.ad_set?.live_at_platform,
    );

  return (
    <div className="space-y-5">
      {platform === "whatsapp" && (
        <Alert role="status">
          <AlertDescription>
            <p>Click-to-WhatsApp ads are Meta ads, so these are your Meta campaigns and their tests.</p>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="ab-tests-campaign">Campaign</Label>
            <Select
              value={campaignId || undefined}
              onValueChange={(value) => setCampaignId(value)}
              disabled={options.length === 0}
            >
              <SelectTrigger id="ab-tests-campaign" className="w-72">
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
            <Label htmlFor="ab-tests-status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="ab-tests-status" className="w-40">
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

        {canManage && campaign && campaignAdSets.length >= 2 && (
          <Button onClick={newTest}>
            <Plus className="size-4" aria-hidden />
            New test
          </Button>
        )}
      </div>

      {/* No campaign means no test can exist yet, and the three reasons are different
          things to do something about. */}
      {!campaignsLoading && options.length === 0 && (
        <Alert role="status">
          <AlertTitle>There is no campaign to test in</AlertTitle>
          <AlertDescription>
            <p>
              A test runs inside a campaign, and OrbitOps has no campaigns stored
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

      {/* A test needs two ad sets to compare. This is the commonest reason somebody
          cannot start one, so it says what to do rather than hiding the button. */}
      {campaign && campaignAdSets.length < 2 && (
        <Alert role="status">
          <CircleAlert aria-hidden />
          <AlertTitle>A test needs at least two ad sets</AlertTitle>
          <AlertDescription>
            <p>
              A variant is an ad set, because that is the smallest thing the ad platforms report figures for.
              &ldquo;{campaign.name || "This campaign"}&rdquo; has{" "}
              {campaignAdSets.length === 0 ? "none" : "only one"}.{" "}
              <Link className="underline" href={adSetsHref}>
                Build its ad sets first
              </Link>
              , one for each version you want to try.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Google keeps the budget and targeting on the campaign and never gets an ad group
          from OrbitOps, so a Google test can be recorded but not scored. Said up front
          rather than as a card full of empty bars. */}
      {campaign?.provider === "google" && (
        <Alert role="status">
          <CircleAlert aria-hidden />
          <AlertTitle>Google tests can be planned here, not scored</AlertTitle>
          <AlertDescription>
            <p>
              OrbitOps doesn&apos;t create ad groups in Google Ads, so Google reports no per-variant figures
              it can read. A test here is yours to plan and record; the figures and the winner need Meta.
            </p>
          </AlertDescription>
        </Alert>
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
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading tests…
        </p>
      )}

      {campaign && !isLoading && items.length === 0 && !error && campaignAdSets.length >= 2 && (
        <Alert role="status">
          <AlertTitle>No tests yet</AlertTitle>
          <AlertDescription>
            <p>
              {status === ALL
                ? "Run two versions of one thing against each other — a headline, an image, a button or an audience — and OrbitOps will tell you which did better."
                : "No test matches that status. Clear the filter to see the rest."}
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-4">
        {items.map((test) => (
          <AdTestCard
            key={test.id}
            test={test}
            canManage={canManage}
            busyStart={startingId === test.id}
            busyCancel={cancellingId === test.id}
            busyApply={applyingId === test.id}
            busyDelete={deletingId === test.id}
            onEdit={() => {
              setEditing(test);
              setFormOpen(true);
            }}
            onStart={() => start(test)}
            onCancel={() => setCancelling(test)}
            onApply={() => setApplying(test)}
            onDelete={() => setDeleting(test)}
          />
        ))}
      </div>

      {note && items.length > 0 && <p className="text-xs text-muted-foreground">{note}</p>}

      {campaign && (
        <AdTestFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          campaign={{
            id: campaign.id,
            name: campaign.name,
            provider: campaign.provider,
            provider_name: campaign.provider_name,
          }}
          adSets={campaignAdSets}
          test={editing}
          onSaved={load}
        />
      )}

      {/* Cancelling changes nothing at the platform, so the confirmation says so: the
          worry it answers is "will this stop my ads?". */}
      <AlertDialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel &ldquo;{cancelling?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              The test stops measuring and gets no winner. Nothing changes at the ad platform — every
              variant&apos;s ad set keeps running exactly as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction onClick={confirmCancel}>Cancel the test</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Applying pauses live ad sets, so the confirmation names how many and says it
          cannot be undone from here. */}
      <AlertDialog open={!!applying} onOpenChange={(open) => !open && setApplying(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apply the winner?</AlertDialogTitle>
            <AlertDialogDescription>
              {applying
                ? `${applying.variants.find((variant) => variant.id === applying.winner?.variant_id)?.label ?? "The winner"} keeps running. OrbitOps will pause ${losersOf(applying).length === 1 ? "the other variant's ad set" : `the other ${losersOf(applying).length} variants' ad sets`} at ${applying.campaign?.provider_name ?? "the ad platform"}, and waits for the platform to confirm each one. Starting them again has to be done at the platform.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Leave them running</AlertDialogCancel>
            <AlertDialogAction onClick={confirmApply}>Pause the others</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleting?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              The test and its variants are removed. The ad sets themselves are untouched, and any that this
              test paused stay paused at the ad platform.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
