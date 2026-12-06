"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CircleAlert, Loader2, Rocket, TriangleAlert } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { countdownText } from "@/lib/ads/format";
import {
  publishFailureOf,
  type CampaignDraft,
  type PublishFailure,
} from "@/lib/ads/campaign-drafts";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToGetAdCampaignDraft,
  reqToPublishAdCampaignDraft,
} from "@/lib/store/slices/adCampaignDraftsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Publishing the campaign: the only thing in this wizard that reaches Meta or
// Google, and the only thing that can create something which spends money.
//
// It follows the on/off switch's rules, for the same reasons:
//
//   1. No optimistic state. Nothing on screen says "published" until the
//      platform has described the campaign back. While waiting, the button is
//      disabled and spinning, and the page does not move.
//   2. A failure leaves everything exactly where it was, with the API's own
//      plain message and the platform's own reason in a tooltip.
//   3. The API allows one attempt per campaign every ten seconds, so the button
//      counts down rather than letting someone hit that refusal.
//
// One rule is this screen's own, because a campaign is heavier than a toggle:
// "Start running immediately" is **off** by default, so the wizard's last click
// creates a paused campaign unless someone deliberately says otherwise.

export function AdCampaignPublish({ draft, canManage }: { draft: CampaignDraft; canManage: boolean }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const org = params?.orgnization ?? "";

  const isPublishing = useAppSelector((state) => state.adCampaignDrafts.isPublishing);
  const [activate, setActivate] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [failure, setFailure] = useState<PublishFailure | null>(null);

  // The cool-down the API asked for, counted down here so the button comes back
  // by itself rather than being pressed into a refusal.
  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const connectionsHref = buildOrgRoute(org, pageRoutes.adsManager);
  // Where a published campaign is found: the table, narrowed to that one campaign
  // by its own id. There is no per-campaign page in the panel, so the row is the
  // destination — and an id is used rather than the name, because two campaigns
  // can share a name and the person must land on the one they just published.
  const publishedHref = (campaign: CampaignDraft) =>
    `${buildOrgRoute(org, pageRoutes.adsManagerCampaigns)}?platform=${campaign.provider}&ids=${encodeURIComponent(campaign.id)}`;

  const cooling = waitSeconds > 0;
  const ready = draft.wizard.can_publish;
  // An unconfirmed publish is the one failure that must not be retried from
  // here: a campaign probably exists at the platform, and publishing again
  // could create a second one.
  const unconfirmed = failure?.outcome === "unconfirmed";
  const disabled = !canManage || !ready || isPublishing || cooling || unconfirmed;

  const blockedReason = !canManage
    ? "Publishing a campaign needs the ads management permission."
    : !ready
      ? "Finish every step first. The steps still to do are marked in the list on the left."
      : unconfirmed
        ? `Check this campaign in ${draft.provider_name} before publishing again.`
        : cooling
          ? `Just sent. You can try again in ${countdownText(waitSeconds)}.`
          : isPublishing
            ? `Waiting for ${draft.provider_name} to confirm…`
            : activate
              ? `Create this campaign at ${draft.provider_name} and start it running.`
              : `Create this campaign at ${draft.provider_name}, paused.`;

  const run = () => {
    if (disabled) return;
    setFailure(null);
    dispatch(
      reqToPublishAdCampaignDraft({
        data: { id: draft.id, activate },
        onSuccess: (result) => {
          notify(
            result.activated
              ? `${draft.provider_name} confirmed: "${result.campaign.name}" is published and running.`
              : `${draft.provider_name} confirmed: "${result.campaign.name}" is published and paused. Switch it on from the campaigns table when you're ready.`,
            { type: "success" },
          );
          router.push(publishedHref(result.campaign));
        },
        onFailure: (error) => {
          const next = publishFailureOf(error);
          setFailure(next);
          if (next.retryAfterSeconds) setWaitSeconds(next.retryAfterSeconds);
          // Everything is also said on the panel below, which stays on screen;
          // the toast is for the case where the panel has scrolled away.
          notify([next.message, next.advice].filter(Boolean).join(" "), { type: "error" });
          // A refused publish changes the stored draft — its status and its
          // reason — so it is read again rather than guessed at here. The
          // unconfirmed case is the exception: re-reading it would swap this
          // panel for the whole-page warning mid-sentence, and the person is
          // already reading the same instructions here.
          if (next.outcome !== "unconfirmed") {
            dispatch(reqToGetAdCampaignDraft({ data: { id: draft.id } }));
          }
        },
      }),
    );
  };

  return (
    <div className="space-y-4">
      {/* The dangerous case, shown as its own block rather than a line of
          advice: a campaign may be live at the platform and OrbitOps cannot
          say what it is doing. Retrying could create a second one, so there
          is no retry button here at all. */}
      {unconfirmed && failure ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Check {draft.provider_name} before doing anything else</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{failure.message}</p>
            <p>
              <strong>This campaign probably exists at {draft.provider_name} already.</strong> Open{" "}
              {draft.provider_name}&apos;s own manager and look: check whether the campaign is
              there, whether it is paused or running, and that there is only one of it.
              {failure.externalId ? (
                <>
                  {" "}
                  Its id at {draft.provider_name} is{" "}
                  <code className="rounded bg-muted px-1 py-0.5 text-xs">{failure.externalId}</code>.
                </>
              ) : null}
            </p>
            <p>
              Publishing again from here is deliberately not offered, because it could create a
              second campaign spending the same budget. If the campaign is there and you want to
              keep it, pause or change it in {draft.provider_name}. If it is not there, discard
              this draft and start again.
            </p>
            {failure.providerReason ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="cursor-help text-xs underline decoration-dotted">
                      Why OrbitOps couldn&apos;t read it back
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{failure.providerReason}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : null}
            <p className="pt-1">
              <Link className="underline" href={buildOrgRoute(org, pageRoutes.adsManagerCampaigns)}>
                Back to campaigns
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* The connection ended part-way. Nothing to retry until the platform is
          connected again, which is the connections screen's job, not this one's. */}
      {failure?.outcome === "reconnect" ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>{draft.provider_name} needs connecting again</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{failure.message}</p>
            <p>
              This draft is safe and still yours to publish. Connect the platform again, then come
              back to this page — the link in your browser opens this same draft.
            </p>
            <p>
              <Link className="underline" href={connectionsHref}>
                Connect again in Ads Manager
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* An ordinary refusal: the platform says nothing was created, so the
          draft is still editable and trying again is reasonable. */}
      {failure && !unconfirmed && failure.outcome !== "reconnect" ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>This campaign was not published</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              {failure.message}
              {failure.advice ? ` ${failure.advice}` : ""}
            </p>
            <p>
              Nothing was charged and nothing is running. Your draft is still here, exactly as it
              was, so you can change a step and publish again.
            </p>
            {failure.providerReason ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="cursor-help text-xs underline decoration-dotted">
                      {draft.provider_name}&apos;s own reason
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{failure.providerReason}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* The reason the last attempt failed, as the API stored it on the draft.
          Kept separate from the alerts above because it survives a reload: a
          draft reopened tomorrow still says why it did not go out. */}
      {!failure && draft.draft_status === "publish_failed" && draft.publish_failed_reason ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>The last attempt to publish did not work</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{draft.publish_failed_reason}</p>
            {/* Nothing reached the platform: a campaign that did would carry
                an id, and the wizard shows that case as its own page instead. */}
            <p>Nothing was created at {draft.provider_name}, so you can fix a step and try again.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">Publish to {draft.provider_name}</p>
            <p className="text-sm text-muted-foreground">
              This creates the campaign in your {draft.provider_name} ad account
              {draft.account?.name ? ` (${draft.account.name})` : ""}. Until you press it, nothing
              has left OrbitOps.
            </p>
          </div>

          {/* Off by default, the same way the API defaults `activate` to false.
              A campaign created paused costs nothing until somebody switches
              it on, which should be a separate decision from building it. */}
          <div className="flex items-start gap-3 rounded-md border p-3">
            <Checkbox
              id="campaign-activate"
              checked={activate}
              onCheckedChange={(value) => setActivate(value === true)}
              disabled={disabled}
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label htmlFor="campaign-activate" className="cursor-pointer text-sm">
                Start running immediately
              </Label>
              <p className="text-xs text-muted-foreground">
                {activate
                  ? `This campaign will start spending as soon as ${draft.provider_name} accepts it.`
                  : `Left unticked, the campaign is created paused. You can switch it on from the campaigns table whenever you want — nothing is spent until then.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button onClick={run} disabled={disabled}>
                      {isPublishing ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Rocket aria-hidden />
                      )}
                      {isPublishing
                        ? `Waiting for ${draft.provider_name}…`
                        : activate
                          ? "Publish and start running"
                          : "Publish, paused"}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{blockedReason}</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            {cooling && !isPublishing ? (
              <span className="text-xs text-muted-foreground">
                You can try again in {countdownText(waitSeconds)}.
              </span>
            ) : null}
          </div>

          {isPublishing ? (
            <p className="text-xs text-muted-foreground">
              Don&apos;t close this page. OrbitOps is waiting for {draft.provider_name} to confirm
              what it created, and will only say the campaign is published once it has.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
