"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { countdownText } from "@/lib/ads/format";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToToggleAdCampaign, type AdCampaignRow } from "@/lib/store/slices/adIntegrationsSlice";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// The campaign on/off switch. Three rules it exists to keep:
//
//   1. The switch shows what the ad platform last said, never what was clicked.
//      Clicking puts it into a waiting state; it only moves once Meta or Google
//      has confirmed the change, because a switch that flips while a campaign
//      keeps spending money is worse than a slow one.
//   2. A failure changes nothing on screen and says why, including the
//      platform's own reason when it gave one.
//   3. The API allows one change per campaign every few seconds. Rather than let
//      someone hit that, the switch counts down and stays disabled.

// The API's codes, in words a person can act on. The message the API sends is
// already plain English, so it is preferred; these cover the cases where the
// screen has something extra to say.
const EXTRA_ADVICE: Record<string, string> = {
  TOGGLE_NOT_CONFIRMED: "Check the campaign in the ad platform before trying again.",
  RECONNECT_REQUIRED: "Connect the platform again in Ads Manager, then try again.",
  STATUS_NOT_TOGGLEABLE: "Only a running or paused campaign can be switched here.",
};

const bodyOf = (error: unknown) =>
  (error as { response?: { data?: { message?: string; code?: string; data?: Record<string, unknown> } } })?.response?.data;

export function AdCampaignToggle({ row, canManage }: { row: AdCampaignRow; canManage: boolean }) {
  const dispatch = useAppDispatch();
  const togglingId = useAppSelector((state) => state.adIntegrations.togglingId);
  const [waitSeconds, setWaitSeconds] = useState(0);

  const busy = togglingId === row.id;

  // The cool-down the API asked for, counted down in the browser so the switch
  // comes back by itself.
  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const cooling = waitSeconds > 0;
  const disabled = !canManage || !row.toggle.available || busy || cooling;

  const reason = !canManage
    ? "You do not have permission to change campaigns."
    : !row.toggle.available
      ? row.toggle.unavailable_reason === "status_unknown"
        ? "The platform has not reported a status for this campaign yet."
        : `This campaign cannot be switched on or off: the platform reports it as "${row.provider_status ?? "unknown"}".`
      : cooling
        ? `Just changed. You can change it again in ${countdownText(waitSeconds)}.`
        : busy
          ? `Waiting for ${row.provider_name} to confirm…`
          : row.toggle.on
            ? `Pause this campaign at ${row.provider_name}.`
            : `Resume this campaign at ${row.provider_name}.`;

  const run = () => {
    if (disabled) return;
    const action = row.toggle.on ? "pause" : "resume";
    dispatch(
      reqToToggleAdCampaign({
        data: { id: row.id, action },
        onSuccess: (result) => {
          notify(
            result.changed
              ? `${row.provider_name} confirmed: campaign ${action === "pause" ? "paused" : "running"}.`
              : `That campaign was already ${action === "pause" ? "paused" : "running"}.`,
            { type: "success" },
          );
          // Even a confirmed change is held for the API's own gap, so a second
          // click cannot be refused.
          setWaitSeconds(10);
        },
        onFailure: (error) => {
          const body = bodyOf(error);
          const code = body?.code;
          if (code === "TOGGLE_TOO_SOON") {
            const wait = Number(body?.data?.retry_after_seconds);
            setWaitSeconds(Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : 10);
          }
          const providerReason = body?.data?.provider_reason;
          notify(
            [
              body?.message ?? "The campaign was not changed.",
              code ? EXTRA_ADVICE[code] : undefined,
              providerReason ? `Platform reason: ${String(providerReason)}` : undefined,
            ]
              .filter(Boolean)
              .join(" "),
            { type: "error" },
          );
        },
      }),
    );
  };

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center gap-2">
            <Switch
              checked={row.toggle.on}
              disabled={disabled}
              onCheckedChange={run}
              aria-label={row.toggle.on ? `Pause ${row.name ?? "this campaign"}` : `Resume ${row.name ?? "this campaign"}`}
            />
            {busy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden />}
            {cooling && !busy && (
              <span className="text-[11px] text-muted-foreground" aria-hidden>
                {countdownText(waitSeconds)}
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
