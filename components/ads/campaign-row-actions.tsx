"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Copy, Loader2, MoreHorizontal, Pencil, Archive } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { canArchiveCampaign, canEditCampaign, describeManageFailure, isRetired, manageFailureOf } from "@/lib/ads/campaign-manage";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToDuplicateAdCampaign, type AdCampaignRow } from "@/lib/store/slices/adIntegrationsSlice";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AdCampaignEditDialog } from "@/components/ads/campaign-edit-dialog";
import { AdCampaignArchiveDialog } from "@/components/ads/campaign-archive-dialog";

// What can be done to one campaign in the table, beyond switching it on and off.
//
// Every row in this table is a campaign that exists at Meta or Google: the API
// leaves drafts out of this list entirely, because a draft has no figures and
// cannot be toggled. So these three actions never have to ask whether a row is a
// draft — an unpublished campaign is only ever reached through the wizard, which
// owns its own edit and discard.
//
// Edit and Archive call a platform and wait for it to confirm. Duplicate does not
// call one at all: it makes a new draft, which is why it is the safe one and why it
// hands straight over to the wizard rather than changing anything here.

export function AdCampaignRowActions({
  row,
  canManage,
  onChanged,
}: {
  row: AdCampaignRow;
  canManage: boolean;
  // Called after the platform has confirmed something, so the table reads itself
  // back rather than this component guessing at a new row.
  onChanged: () => void;
}) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useParams<{ orgnization: string }>();
  const org = params?.orgnization ?? "";

  const { editingId, archivingId, duplicatingId } = useAppSelector((state) => state.adIntegrations);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const busy = editingId === row.id || archivingId === row.id || duplicatingId === row.id;
  const retired = isRetired(row);

  const duplicate = () => {
    dispatch(
      reqToDuplicateAdCampaign({
        data: { id: row.id },
        onSuccess: (result) => {
          notify(
            `Copied to a new draft, "${result.campaign.name}"${
              result.ad_sets_copied
                ? ` with ${result.ad_sets_copied} ad ${result.ad_sets_copied === 1 ? "set" : "sets"}`
                : ""
            }. Nothing exists at ${row.provider_name} until you publish it.`,
            { type: "success" },
          );
          // Straight into the wizard on the copy, at whichever step the API says
          // comes next — so the budget or the dates can be changed before anyone
          // publishes, which is the whole reason a copy is a draft.
          router.push(
            `${buildOrgRoute(org, pageRoutes.adsManagerCampaignNew)}?draft=${result.campaign.id}`,
          );
        },
        onFailure: (error) => {
          notify(describeManageFailure(manageFailureOf(error, "Couldn't copy this campaign")), {
            type: "error",
          });
        },
      }),
    );
  };

  if (!canManage) {
    // Nothing here is a read, so without the permission there is no menu at all
    // rather than a menu of disabled rows.
    return null;
  }

  return (
    <>
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              disabled={busy}
              aria-label={`Actions for ${row.name ?? "this campaign"}`}
            >
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <MoreHorizontal aria-hidden />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {canEditCampaign(row) ? (
              <DropdownMenuItem onSelect={() => setEditing(true)}>
                <Pencil aria-hidden /> Edit name, budget or dates
              </DropdownMenuItem>
            ) : (
              <DisabledItem reason={`${row.provider_name} has archived this campaign, so it cannot be changed.`}>
                <Pencil aria-hidden /> Edit name, budget or dates
              </DisabledItem>
            )}

            {/* The safe one: no platform is called, so a copy can always be made
                — even of a campaign the platform has already retired. */}
            <DropdownMenuItem onSelect={duplicate}>
              <Copy aria-hidden /> Duplicate as a new draft
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            {canArchiveCampaign(row) ? (
              <DropdownMenuItem
                onSelect={() => setArchiving(true)}
                className="text-destructive focus:text-destructive"
              >
                <Archive aria-hidden /> Archive permanently
              </DropdownMenuItem>
            ) : (
              // Already retired: there is nothing to do, so the action says so
              // rather than offering a click that would change nothing.
              <DisabledItem reason={`This campaign is already archived at ${row.provider_name}.`}>
                <Archive aria-hidden /> Archive permanently
              </DisabledItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Mounted only while open, so a closed dialog holds no half-typed budget
          and reopening always starts from what the row says now. */}
      {editing && !retired ? (
        <AdCampaignEditDialog row={row} open={editing} onOpenChange={setEditing} onSaved={onChanged} />
      ) : null}
      {archiving && !retired ? (
        <AdCampaignArchiveDialog
          row={row}
          open={archiving}
          onOpenChange={setArchiving}
          onArchived={onChanged}
        />
      ) : null}
    </>
  );
}

// A menu row that cannot be chosen, with the reason on hover. Radix closes the menu
// on select, so a disabled item is a plain span rather than a DropdownMenuItem that
// does nothing.
function DisabledItem({ reason, children }: { reason: string; children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex cursor-not-allowed items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-muted-foreground opacity-60 [&_svg]:size-4">
            {children}
          </span>
        </TooltipTrigger>
        <TooltipContent side="left" className="max-w-xs">
          {reason}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
