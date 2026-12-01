"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";

import {
  CALL_TO_ACTIONS,
  PLATFORM_LABELS,
  ctrPlaceholder,
  describeCreativeError,
  formatBytes,
  formatDuration,
  type AdCreative,
} from "@/lib/ads/creatives";
import { reqToUpdateAdCreative } from "@/lib/store/slices/adCreativesSlice";
import { useAppDispatch } from "@/lib/store/hooks";
import { notify } from "@/lib/commonFunctions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AdCreativePreview } from "@/components/ads/creative-preview";
import { AdCreativeDestinationFields } from "@/components/ads/creative-destination-fields";

// One creative up close, with its ad copy editable (AD-CR4).
//
// The file itself cannot be changed here, and the dialog says so: a different
// picture is a different creative, so the library keeps a record of what was
// actually used. The API refuses a file on this route for the same reason.
export function AdCreativeDetailDialog({
  creative,
  open,
  onOpenChange,
  canManage,
}: {
  creative: AdCreative | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
}) {
  const dispatch = useAppDispatch();
  const [name, setName] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [headline, setHeadline] = useState("");
  const [description, setDescription] = useState("");
  const [callToAction, setCallToAction] = useState("none");
  const [destinationKind, setDestinationKind] = useState<"url" | "whatsapp">("url");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The form is filled from the creative each time one is opened, so editing one
  // and then opening another never shows the first one's words.
  useEffect(() => {
    if (!creative) return;
    setName(creative.name);
    setPrimaryText(creative.primaryText ?? "");
    setHeadline(creative.headline ?? "");
    setDescription(creative.description ?? "");
    setCallToAction(creative.callToAction ?? "none");
    setDestinationKind(creative.whatsappNumber ? "whatsapp" : "url");
    setDestinationUrl(creative.destinationUrl ?? "");
    setWhatsappNumber(creative.whatsappNumber ?? "");
    setError(null);
  }, [creative]);

  if (!creative) return null;

  const isCarousel = creative.type === "carousel";
  const previewKind: "image" | "video" = isCarousel
    ? creative.cards[0]?.mime?.startsWith("video/")
      ? "video"
      : "image"
    : creative.type === "video"
      ? "video"
      : "image";

  const save = () => {
    setSaving(true);
    setError(null);
    dispatch(
      reqToUpdateAdCreative({
        data: {
          id: creative.id,
          body: {
            name: name.trim() || undefined,
            // An empty box means "clear this", which the API reads from a blank
            // string, so these are sent as "" rather than left out.
            primary_text: primaryText.trim() || null,
            headline: headline.trim() || null,
            description: description.trim() || null,
            call_to_action: callToAction === "none" ? null : callToAction,
            // Only the side of the toggle that is showing is sent. The API
            // clears the other one, so the two can never both be live.
            ...(destinationKind === "url"
              ? { destination_url: destinationUrl.trim() || null }
              : { whatsapp_number: whatsappNumber.trim() || null }),
          },
        },
        onSuccess: () => {
          setSaving(false);
          notify("Creative saved", { type: "success" });
          onOpenChange(false);
        },
        onFailure: (failure) => {
          setSaving(false);
          setError(describeCreativeError(failure, "The creative could not be saved."));
        },
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={saving ? undefined : onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="truncate">{creative.name}</span>
            <Badge variant="secondary">{creative.formatLabel}</Badge>
          </DialogTitle>
          <DialogDescription>
            {canManage
              ? "The words and the destination can be changed. The file itself can't — upload a new creative instead, so the library keeps a record of what was used."
              : "You can see this creative but not change it."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <AdCreativePreview
              creativeId={creative.id}
              cardId={isCarousel ? creative.previewCardId : null}
              kind={previewKind}
              className="aspect-square w-full"
              controls={previewKind === "video"}
            />

            {isCarousel && creative.cards.length > 1 ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {creative.cardCount} cards, in this order
                </p>
                <div className="grid grid-cols-4 gap-1">
                  {creative.cards.map((card) => (
                    <AdCreativePreview
                      key={card.id}
                      creativeId={creative.id}
                      cardId={card.id}
                      kind={card.mime.startsWith("video/") ? "video" : "image"}
                      className="aspect-square w-full"
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <dl className="space-y-1 text-xs text-muted-foreground">
              <div className="flex justify-between gap-2">
                <dt>Checked for</dt>
                <dd className="text-right text-foreground">
                  {creative.platformTargets.map((platform) => PLATFORM_LABELS[platform]).join(", ")}
                </dd>
              </div>
              {(() => {
                const measured = isCarousel ? creative.cards[0] : creative.file;
                const size = isCarousel
                  ? creative.cards.reduce((sum, card) => sum + card.bytes, 0)
                  : (creative.file?.bytes ?? 0);
                return (
                  <>
                    {measured?.width && measured?.height ? (
                      <div className="flex justify-between gap-2">
                        <dt>Size</dt>
                        <dd className="text-foreground">
                          {measured.width}×{measured.height}
                        </dd>
                      </div>
                    ) : null}
                    {measured?.durationMs ? (
                      <div className="flex justify-between gap-2">
                        <dt>Length</dt>
                        <dd className="text-foreground">{formatDuration(measured.durationMs)}</dd>
                      </div>
                    ) : null}
                    {size ? (
                      <div className="flex justify-between gap-2">
                        <dt>File</dt>
                        <dd className="text-foreground">{formatBytes(size)}</dd>
                      </div>
                    ) : null}
                  </>
                );
              })()}
              <div className="flex justify-between gap-2">
                <dt>CTR</dt>
                <dd className="text-foreground">{ctrPlaceholder(creative)}</dd>
              </div>
            </dl>

            {creative.ctr == null ? (
              <p className="text-xs text-muted-foreground">
                A creative gets a click-through rate once it is used on an ad. Ads and ad sets aren&apos;t built yet,
                so no creative is linked to one.
              </p>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="creative-edit-name">Name</Label>
              <Input
                id="creative-edit-name"
                value={name}
                disabled={!canManage || saving}
                onChange={(event) => setName(event.target.value)}
                maxLength={255}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="creative-edit-primary-text">Primary text</Label>
              <Textarea
                id="creative-edit-primary-text"
                value={primaryText}
                disabled={!canManage || saving}
                onChange={(event) => setPrimaryText(event.target.value)}
                rows={4}
                maxLength={2000}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="creative-edit-headline">Headline</Label>
                <Input
                  id="creative-edit-headline"
                  value={headline}
                  disabled={!canManage || saving}
                  onChange={(event) => setHeadline(event.target.value)}
                  maxLength={255}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="creative-edit-cta">Call to action</Label>
                <Select value={callToAction} onValueChange={setCallToAction} disabled={!canManage || saving}>
                  <SelectTrigger id="creative-edit-cta">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CALL_TO_ACTIONS.map((entry) => (
                      <SelectItem key={entry.value} value={entry.value}>
                        {entry.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="creative-edit-description">Description</Label>
              <Textarea
                id="creative-edit-description"
                value={description}
                disabled={!canManage || saving}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                maxLength={500}
              />
            </div>

            <AdCreativeDestinationFields
              kind={destinationKind}
              onKindChange={setDestinationKind}
              url={destinationUrl}
              onUrlChange={setDestinationUrl}
              whatsapp={whatsappNumber}
              onWhatsappChange={setWhatsappNumber}
              idPrefix="creative-edit"
              disabled={!canManage || saving}
            />

            {error ? (
              <Alert variant="destructive">
                <CircleAlert className="size-4" aria-hidden />
                <AlertTitle>The change was refused</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {canManage ? "Cancel" : "Close"}
          </Button>
          {canManage ? (
            <Button type="button" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
              Save
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
