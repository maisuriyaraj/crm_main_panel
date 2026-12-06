"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleAlert, Loader2, TriangleAlert } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { countdownText } from "@/lib/ads/format";
import { manageFailureOf, type CampaignManageFailure } from "@/lib/ads/campaign-manage";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToArchiveAdCampaign, type AdCampaignRow } from "@/lib/store/slices/adIntegrationsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Retiring a campaign at the platform.
//
// This is deliberately not an ordinary "Are you sure?". Neither Meta nor Google can
// undo an archive, and OrbitOps cannot undo it either — there is no route, here or
// there, that brings a campaign back. So the thing that has to be done to go ahead
// is not "press the second button" but "say out loud that you know it is permanent":
// the tick box below is the API's own `confirm: true`, and the API accepts nothing
// else, not even the string "true".
//
// Everything else follows the toggle's rules: the button spins, the table does not
// move, and the row becomes Ended only once the platform says the campaign is.

export function AdCampaignArchiveDialog({
  row,
  open,
  onOpenChange,
  onArchived,
}: {
  row: AdCampaignRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onArchived: () => void;
}) {
  const dispatch = useAppDispatch();
  const params = useParams<{ orgnization: string }>();
  const org = params?.orgnization ?? "";
  const archivingId = useAppSelector((state) => state.adIntegrations.archivingId);
  const busy = archivingId === row.id;

  const [understood, setUnderstood] = useState(false);
  const [failure, setFailure] = useState<CampaignManageFailure | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);

  // Every opening starts unticked. Carrying a tick over from a dialog that was
  // opened and closed would be exactly the accident the tick exists to prevent.
  useEffect(() => {
    if (!open) return;
    setUnderstood(false);
    setFailure(null);
  }, [open]);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const cooling = waitSeconds > 0;
  const canArchive = understood && !busy && !cooling;

  const run = () => {
    // Checked again here, not only through the disabled button: this is the one
    // action in the feature that cannot be taken back.
    if (!understood || busy || cooling) return;
    setFailure(null);
    dispatch(
      reqToArchiveAdCampaign({
        data: { id: row.id },
        onSuccess: (result) => {
          notify(
            result.changed
              ? `${row.provider_name} confirmed: "${row.name ?? "that campaign"}" is archived.`
              : `That campaign was already archived at ${row.provider_name}.`,
            { type: "success" },
          );
          onOpenChange(false);
          onArchived();
        },
        onFailure: (error) => {
          const next = manageFailureOf(error, "The campaign was not archived.");
          setFailure(next);
          if (next.retryAfterSeconds) setWaitSeconds(next.retryAfterSeconds);
        },
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="size-5" aria-hidden />
            Archive &ldquo;{row.name ?? "this campaign"}&rdquo; permanently
          </DialogTitle>
          <DialogDescription>
            Archiving retires the campaign at {row.provider_name}. It stops spending and cannot be
            restarted.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {failure ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>Nothing was archived</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>
                  {failure.message}
                  {failure.advice ? ` ${failure.advice}` : ""}
                </p>
                {failure.code === "RECONNECT_REQUIRED" || failure.code === "NOT_CONNECTED" ? (
                  <p>
                    <Link className="underline" href={buildOrgRoute(org, pageRoutes.adsManager)}>
                      Connect again in Ads Manager
                    </Link>
                  </p>
                ) : null}
                {failure.providerReason ? (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help text-xs underline decoration-dotted">
                          {row.provider_name}&apos;s own reason
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{failure.providerReason}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          <Alert variant="destructive">
            <TriangleAlert aria-hidden />
            <AlertTitle>This cannot be undone</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4 text-sm">
                <li>
                  <strong>{row.provider_name} cannot reverse an archive</strong>, and neither can
                  OrbitOps. There is no button anywhere that brings this campaign back.
                </li>
                <li>
                  To advertise this way again you would build a new campaign — this one&apos;s
                  settings can be copied first with <strong>Duplicate</strong>, which costs nothing.
                </li>
                <li>
                  Its figures are kept. The campaign stays in this table as{" "}
                  <strong>Ended</strong>, with its spend and results, so past months still add up.
                </li>
              </ul>
            </AlertDescription>
          </Alert>

          {/* The API wants a real boolean `confirm: true` and refuses anything
              else. This tick is that value, and it is why there is no way to
              archive by pressing one button quickly. */}
          <div className="flex items-start gap-3 rounded-md border border-destructive/40 p-3">
            <Checkbox
              id="campaign-archive-confirm"
              checked={understood}
              onCheckedChange={(value) => setUnderstood(value === true)}
              disabled={busy}
              className="mt-0.5 border-destructive"
            />
            <Label htmlFor="campaign-archive-confirm" className="cursor-pointer text-sm leading-snug">
              I understand this permanently retires &ldquo;{row.name ?? "this campaign"}&rdquo; at{" "}
              {row.provider_name} and cannot be reversed.
            </Label>
          </div>
        </div>

        <DialogFooter>
          {cooling ? (
            <span className="mr-auto text-xs text-muted-foreground">
              This campaign was just changed. You can try again in {countdownText(waitSeconds)}.
            </span>
          ) : !understood ? (
            <span className="mr-auto text-xs text-muted-foreground">
              Tick the box above to continue.
            </span>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep this campaign
          </Button>
          <Button variant="destructive" onClick={run} disabled={!canArchive}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {busy ? `Waiting for ${row.provider_name}…` : "Archive permanently"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
