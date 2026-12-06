"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleAlert, Loader2, Save, TriangleAlert } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import type { AdCreativePlatform } from "@/lib/ads/creatives";
import {
  EDITABLE_STEPS,
  STEP_LABELS,
  describeDraftError,
  fieldErrorsOf,
  stepIsComplete,
  stepIsReachable,
  type CampaignDraft,
  type CampaignWizardStep,
} from "@/lib/ads/campaign-drafts";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  clearCurrentCampaignDraft,
  reqToGetAdCampaignDraft,
  reqToSaveAdCampaignDraftStep,
  type CampaignStepBody,
} from "@/lib/store/slices/adCampaignDraftsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdCampaignWizardRail } from "@/components/ads/campaign-wizard-rail";
import { AdCampaignWizardStart } from "@/components/ads/campaign-wizard-start";
import { CampaignAudienceStep } from "@/components/ads/campaign-wizard-audience";
import { CampaignCreativeStep } from "@/components/ads/campaign-wizard-creative";
import { AdCampaignPublish } from "@/components/ads/campaign-publish";
import { CampaignReviewStep } from "@/components/ads/campaign-wizard-review";
import {
  CampaignBudgetStep,
  CampaignNameStep,
  CampaignObjectiveStep,
  CampaignScheduleStep,
} from "@/components/ads/campaign-wizard-steps";

// The Create Campaign wizard.
//
// Three rules shape the whole screen:
//
//   1. Every step saves on its own, so closing the tab halfway through loses
//      nothing. The draft id is in the URL, which is what makes a reload resume
//      instead of start over.
//   2. The screen never offers a step the API would refuse. It walks the same
//      completeness rules the API walks, so a step whose earlier steps are empty
//      is disabled with a reason rather than filled in and then rejected.
//   3. Nothing here reaches Meta or Google. Publishing is a separate, deliberate
//      act, and it is not part of this screen yet.

export function AdCampaignWizard({ availablePlatforms }: { availablePlatforms: AdCreativePlatform[] }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const searchParams = useSearchParams();
  const { can } = useAuth();
  const org = params?.orgnization ?? "";
  const canManage = can("ads.manage");

  const draftId = searchParams.get("draft");
  const { current: draft, currentLoading, currentError, isSaving, isPublishing } = useAppSelector(
    (state) => state.adCampaignDrafts,
  );

  const [step, setStep] = useState<CampaignWizardStep | null>(null);
  // What the step on screen would send. Null while it cannot be saved.
  const [body, setBody] = useState<CampaignStepBody | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const campaignsHref = buildOrgRoute(org, pageRoutes.adsManagerCampaigns);

  // A draft id in the URL is read back from the API rather than trusted from
  // wherever the link came from, so a reload shows what is actually stored.
  useEffect(() => {
    if (!draftId) {
      dispatch(clearCurrentCampaignDraft());
      setStep(null);
      return;
    }
    if (draft?.id === draftId) return;
    dispatch(
      reqToGetAdCampaignDraft({
        data: { id: draftId },
        onFailure: (error) => notify(describeDraftError(error, "Couldn't open that draft"), { type: "error" }),
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId]);

  // Opening on the first unfinished step is what makes "continue a draft" feel
  // like continuing. The API works that step out, so the screen does not have to
  // and cannot disagree with it.
  useEffect(() => {
    if (!draft) return;
    setStep((chosen) => chosen ?? landingStep(draft));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id]);

  const index = step ? EDITABLE_STEPS.indexOf(step) : -1;
  const previous = index > 0 ? EDITABLE_STEPS[index - 1] : null;
  const next = index >= 0 && index < EDITABLE_STEPS.length - 1 ? EDITABLE_STEPS[index + 1] : null;

  const go = (target: CampaignWizardStep) => {
    // A publish already on its way decides what this campaign is. Moving off
    // the step that is waiting for it would hide the answer.
    if (isPublishing) return;
    setBody(null);
    setFieldErrors({});
    setStep(target);
  };

  const openDraft = (opened: CampaignDraft) => {
    setStep(landingStep(opened));
    router.replace(`${buildOrgRoute(org, pageRoutes.adsManagerCampaignNew)}?draft=${opened.id}`);
  };

  // Saves this step, then does whatever was asked next. A step that is already
  // stored and unchanged is not re-sent: there is nothing to save.
  const save = (after: (saved: CampaignDraft) => void) => {
    if (!draft || !step) return;
    if (!body) {
      if (stepIsComplete(draft, step)) {
        after(draft);
        return;
      }
      notify(`Fill in ${STEP_LABELS[step]} first`, { type: "error" });
      return;
    }
    setFieldErrors({});
    dispatch(
      reqToSaveAdCampaignDraftStep({
        data: { id: draft.id, step, body },
        onSuccess: (saved) => {
          setBody(null);
          after(saved);
        },
        onFailure: (error) => {
          setFieldErrors(fieldErrorsOf(error));
          notify(describeDraftError(error, "Couldn't save this step"), { type: "error" });
        },
      }),
    );
  };

  const saveAndExit = () =>
    save(() => {
      notify("Draft saved. You can pick it up from here any time.", { type: "success" });
      router.push(campaignsHref);
    });

  const saveAndContinue = () =>
    save((saved) => {
      if (!next) return;
      // The API decides what may be written next; a step it would refuse is not
      // walked into even when the save just succeeded.
      if (!stepIsReachable(saved, next)) {
        notify(`${STEP_LABELS[saved.wizard.next]} needs filling in before ${STEP_LABELS[next]}`, { type: "error" });
        go(saved.wizard.next);
        return;
      }
      go(next);
    });

  // The review step has nothing of its own to fill in: reaching it is what it
  // records, so it is saved as soon as it is opened.
  //
  // Not after a failed publish, though. Saving any step clears the reason the
  // API stored on the draft, and that reason is the only record of what went
  // wrong — it must survive until a step is deliberately changed.
  useEffect(() => {
    if (!draft || step !== "review") return;
    if (draft.wizard.reached === "review") return;
    if (draft.draft_status !== "draft") return;
    dispatch(reqToSaveAdCampaignDraftStep({ data: { id: draft.id, step: "review", body: {} } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, draft?.id, draft?.wizard.reached, draft?.draft_status]);

  const stepBody = useMemo(() => {
    if (!draft || !step) return null;
    switch (step) {
      case "objective":
        return <CampaignObjectiveStep draft={draft} onReady={setBody} fieldErrors={fieldErrors} />;
      case "name":
        return <CampaignNameStep draft={draft} onReady={setBody} fieldErrors={fieldErrors} />;
      case "budget":
        return <CampaignBudgetStep draft={draft} onReady={setBody} fieldErrors={fieldErrors} />;
      case "schedule":
        return <CampaignScheduleStep draft={draft} onReady={setBody} fieldErrors={fieldErrors} />;
      case "audience":
        return <CampaignAudienceStep draft={draft} onReady={setBody} />;
      case "creatives":
        return <CampaignCreativeStep draft={draft} onReady={setBody} availablePlatforms={availablePlatforms} />;
      case "review":
        return (
          <div className="space-y-6">
            <CampaignReviewStep draft={draft} onJump={go} />
            <AdCampaignPublish draft={draft} canManage={canManage} />
          </div>
        );
      default:
        return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, step, fieldErrors, availablePlatforms, canManage]);

  // No draft chosen yet: the opener, which offers the saved ones first.
  if (!draftId) {
    return <AdCampaignWizardStart onOpened={openDraft} canManage={canManage} />;
  }

  if (currentError) {
    return (
      <div className="space-y-4">
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t open that draft</AlertTitle>
          <AlertDescription>{currentError}</AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => router.push(buildOrgRoute(org, pageRoutes.adsManagerCampaignNew))}>
          Back to your drafts
        </Button>
      </div>
    );
  }

  if (!draft || currentLoading || !step) {
    return (
      <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  // A campaign that reached the platform but could not be read back: the API
  // stores the id and marks the publish failed, so it is live-but-unknown. This
  // is the one state nobody should be told to "change from the campaigns
  // table", because OrbitOps does not know what it is doing there.
  const unknownAtPlatform =
    draft.live_at_platform && draft.draft_status === "publish_failed";

  if (unknownAtPlatform) {
    return (
      <div className="space-y-4">
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Check this campaign in {draft.provider_name}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              {draft.publish_failed_reason ??
                `${draft.provider_name} created this campaign but OrbitOps could not read it back.`}
            </p>
            <p>
              <strong>It probably exists at {draft.provider_name} already</strong>
              {draft.external_id ? (
                <>
                  , with the id{" "}
                  <code className="rounded bg-muted px-1 py-0.5 text-xs">{draft.external_id}</code>
                </>
              ) : null}
              . Open {draft.provider_name}&apos;s own manager and check whether it is there,
              whether it is paused or running, and that there is only one of it. Publishing it
              again is not offered, because that could create a second campaign spending the same
              budget.
            </p>
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => router.push(campaignsHref)}>
          Back to campaigns
        </Button>
      </div>
    );
  }

  // A draft that has been published is no longer the wizard's to edit.
  if (!draft.can_edit) {
    return (
      <div className="space-y-4">
        <Alert>
          <CircleAlert aria-hidden />
          <AlertTitle>This campaign can no longer be edited here</AlertTitle>
          <AlertDescription>
            {draft.live_at_platform
              ? `It already exists at ${draft.provider_name}, so changes to it are made from the campaigns table.`
              : "It is being published right now. Wait for that to finish."}
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => router.push(campaignsHref)}>
          Back to campaigns
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
      <aside className="space-y-3">
        <AdCampaignWizardRail draft={draft} current={step} onJump={go} frozen={isPublishing} />
        <p className="px-3 text-xs text-muted-foreground">
          {step === "review"
            ? `Still saved in OrbitOps only. Publishing is what sends this campaign to ${draft.provider_name}.`
            : `Saved in OrbitOps only. Nothing reaches ${draft.provider_name} until this campaign is published.`}
        </p>
      </aside>

      <Card>
        <CardHeader>
          <CardTitle>{STEP_LABELS[step]}</CardTitle>
          <CardDescription>
            {draft.name || "Untitled campaign"} · {draft.provider_name}
            {draft.account?.name ? ` · ${draft.account.name}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {!canManage ? (
            <Alert>
              <CircleAlert aria-hidden />
              <AlertTitle>You can see this draft but not change it</AlertTitle>
              <AlertDescription>Changing campaigns needs the ads management permission.</AlertDescription>
            </Alert>
          ) : null}

          {stepBody}

          {/* Nothing may leave this page while a publish is in flight: the
              campaign's fate is decided by a call already on its way, and
              walking away would leave nobody watching for the answer. */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button variant="ghost" onClick={() => previous && go(previous)} disabled={!previous || isPublishing}>
              <ArrowLeft aria-hidden /> Back
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={saveAndExit} disabled={isSaving || isPublishing || !canManage}>
                {isSaving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                Save draft and exit
              </Button>
              {next ? (
                <Button onClick={saveAndContinue} disabled={isSaving || !canManage}>
                  {isSaving ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Save and continue <ArrowRight aria-hidden />
                </Button>
              ) : (
                // Publish lives in the panel above, beside the choice of
                // whether the campaign starts running. This only leaves.
                <Button
                  variant="outline"
                  onClick={() => router.push(campaignsHref)}
                  disabled={isSaving || isPublishing}
                >
                  Finish later
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Where a draft reopens: the first step the API will still accept, except that
// platform and account cannot be shown, so the first real page stands in.
const landingStep = (draft: CampaignDraft): CampaignWizardStep => {
  const wanted = draft.wizard.next;
  return EDITABLE_STEPS.includes(wanted) ? wanted : "objective";
};
