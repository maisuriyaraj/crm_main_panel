"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CircleAlert, Loader2, Trash2, Upload } from "lucide-react";

import {
  ACCEPT_ANY_MEDIA,
  ACCEPT_IMAGE,
  ACCEPT_VIDEO,
  CALL_TO_ACTIONS,
  PLATFORM_LABELS,
  carouselLimits,
  carouselShapeProblem,
  describeCreativeError,
  formatBytes,
  formatDuration,
  measureFile,
  preCheckFile,
  type AdCreativePlatform,
  type AdCreativeSpecs,
  type AdCreativeType,
  type MeasuredFile,
} from "@/lib/ads/creatives";
import { reqToCreateAdCreative } from "@/lib/store/slices/adCreativesSlice";
import { useAppDispatch } from "@/lib/store/hooks";
import { notify } from "@/lib/commonFunctions";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AdCreativeDestinationFields } from "@/components/ads/creative-destination-fields";

const TYPES: { value: AdCreativeType; label: string; blurb: string }[] = [
  { value: "image", label: "Image", blurb: "One picture." },
  { value: "video", label: "Video", blurb: "One video." },
  { value: "carousel", label: "Carousel", blurb: "Several pictures people swipe through." },
];

const PLATFORMS: AdCreativePlatform[] = ["meta", "google", "whatsapp"];

interface ChosenFile {
  file: File;
  measured: MeasuredFile | null;
  // Every problem the browser could find, one per platform, so a person sees
  // all of them at once instead of one per attempt.
  problems: string[];
  measuring: boolean;
}

// The upload dialog (AD-CR1, AD-CR3, AD-CR4).
//
// The file is measured in the browser and checked against the same platform
// limits the API uses, so a person is told what is wrong before anything is
// uploaded. **That check is only a courtesy.** The server measures the real
// bytes and checks every platform again, so its answer is the one that decides
// — and its refusal is shown word for word, because it already names the
// platform, the limit and the file's own figure.
export function AdCreativeUploadDialog({
  open,
  onOpenChange,
  specs,
  availablePlatforms,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  specs: AdCreativeSpecs | null;
  // Only the platforms the organization's plan includes: aiming a creative at
  // one it does not would be refused by the API anyway.
  availablePlatforms: AdCreativePlatform[];
  onUploaded: () => void;
}) {
  const dispatch = useAppDispatch();
  const inputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<AdCreativeType>("image");
  const [targets, setTargets] = useState<AdCreativePlatform[]>(() => availablePlatforms.slice(0, 1));
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [name, setName] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [headline, setHeadline] = useState("");
  const [description, setDescription] = useState("");
  const [callToAction, setCallToAction] = useState<string>("none");
  const [destinationKind, setDestinationKind] = useState<"url" | "whatsapp">("url");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // Everything starts fresh each time the dialog opens, so a half-filled
  // attempt never leaks into the next one.
  useEffect(() => {
    if (!open) return;
    setType("image");
    setTargets(availablePlatforms.slice(0, 1));
    setFiles([]);
    setName("");
    setPrimaryText("");
    setHeadline("");
    setDescription("");
    setCallToAction("none");
    setDestinationKind("url");
    setDestinationUrl("");
    setWhatsappNumber("");
    setProgress(null);
    setServerError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const limits = useMemo(() => carouselLimits(targets, specs), [targets, specs]);
  const isCarousel = type === "carousel";
  const maxFiles = isCarousel ? limits.maxCards : 1;

  // Re-checking on every change of type or platform is the point: ticking
  // Google can make a file that was fine a moment ago too large.
  useEffect(() => {
    setFiles((current) =>
      current.map((entry) => ({
        ...entry,
        problems: entry.measuring ? [] : preCheckFile(entry.file, entry.measured, type, targets, specs).problems,
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, targets, specs]);

  const addFiles = async (incoming: FileList | null) => {
    if (!incoming || !incoming.length) return;
    setServerError(null);
    const room = Math.max(maxFiles - files.length, 0);
    const picked = Array.from(incoming).slice(0, room);
    if (!picked.length) {
      notify(
        isCarousel
          ? `A carousel for these platforms can hold at most ${maxFiles} cards.`
          : "This creative holds one file. Choose the Carousel type to upload several.",
        { type: "error" },
      );
      return;
    }

    // Shown straight away as "measuring", then filled in: reading a video's
    // metadata takes a moment and an empty row would look like nothing happened.
    const placeholders: ChosenFile[] = picked.map((file) => ({ file, measured: null, problems: [], measuring: true }));
    setFiles((current) => [...current, ...placeholders]);

    const measured = await Promise.all(picked.map((file) => measureFile(file)));
    setFiles((current) =>
      current.map((entry) => {
        const index = picked.indexOf(entry.file);
        if (index === -1 || !entry.measuring) return entry;
        const result = measured[index];
        return {
          ...entry,
          measured: result,
          measuring: false,
          problems: preCheckFile(entry.file, result, type, targets, specs).problems,
        };
      }),
    );
  };

  const removeFile = (index: number) => setFiles((current) => current.filter((_, position) => position !== index));

  // The order the cards are in here is the order they are uploaded in, and the
  // order they keep: the API has no separate reorder call.
  const moveFile = (index: number, direction: -1 | 1) =>
    setFiles((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const togglePlatform = (platform: AdCreativePlatform) =>
    setTargets((current) =>
      current.includes(platform) ? current.filter((entry) => entry !== platform) : [...current, platform],
    );

  const shapeProblem = isCarousel ? carouselShapeProblem(files, targets, specs) : null;
  const measuring = files.some((entry) => entry.measuring);
  const fileProblems = files.flatMap((entry) => entry.problems);
  const carouselUnsupported = isCarousel && limits.unsupported.length > 0;
  const tooFewCards = isCarousel && files.length > 0 && files.length < limits.minCards;

  const blockers: string[] = [
    ...(targets.length === 0 ? ["Choose at least one platform this creative is for."] : []),
    ...(carouselUnsupported
      ? [
          `${limits.unsupported.map((platform) => PLATFORM_LABELS[platform]).join(" and ")} has no carousel ad, so a carousel can't be aimed at it.`,
        ]
      : []),
    ...(files.length === 0 ? ["Choose a file."] : []),
    ...(tooFewCards ? [`A carousel needs at least ${limits.minCards} cards. This one has ${files.length}.`] : []),
    ...(shapeProblem ? [shapeProblem] : []),
    ...fileProblems,
  ];

  const canSubmit = blockers.length === 0 && !measuring && progress === null;

  const submit = () => {
    if (!canSubmit) return;
    setServerError(null);
    setProgress(0);
    dispatch(
      reqToCreateAdCreative({
        data: {
          type,
          platformTargets: targets,
          files: files.map((entry) => entry.file),
          copy: {
            name: name.trim() || undefined,
            primary_text: primaryText.trim() || undefined,
            headline: headline.trim() || undefined,
            description: description.trim() || undefined,
            call_to_action: callToAction === "none" ? undefined : callToAction,
            // Only the side of the toggle that is showing is sent, so the API
            // never sees both at once.
            destination_url: destinationKind === "url" ? destinationUrl.trim() || undefined : undefined,
            whatsapp_number: destinationKind === "whatsapp" ? whatsappNumber.trim() || undefined : undefined,
          },
          onProgress: setProgress,
        },
        onSuccess: () => {
          setProgress(null);
          notify("Creative uploaded", { type: "success" });
          onUploaded();
          onOpenChange(false);
        },
        onFailure: (error) => {
          setProgress(null);
          setServerError(describeCreativeError(error, "The creative could not be uploaded."));
        },
      }),
    );
  };

  const accept = type === "video" ? ACCEPT_VIDEO : type === "image" ? ACCEPT_IMAGE : ACCEPT_ANY_MEDIA;

  return (
    <Dialog open={open} onOpenChange={progress === null ? onOpenChange : undefined}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload media</DialogTitle>
          <DialogDescription>
            Add a picture, a video or a carousel to your library, and write the words that go with it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label>Type</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {TYPES.map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  onClick={() => {
                    setType(entry.value);
                    // A carousel's files and a single file are not
                    // interchangeable, so switching type starts the picker over
                    // rather than silently dropping extras.
                    setFiles([]);
                  }}
                  className={`rounded-md border p-3 text-left text-sm transition-colors ${
                    type === entry.value ? "border-primary bg-primary/5" : "hover:bg-accent"
                  }`}
                  aria-pressed={type === entry.value}
                >
                  <span className="font-medium">{entry.label}</span>
                  <span className="block text-xs text-muted-foreground">{entry.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Which platforms is this for?</Label>
            <p className="text-xs text-muted-foreground">
              This decides which requirements the file is checked against. A creative aimed at two platforms must
              satisfy both.
            </p>
            <div className="flex flex-wrap gap-4">
              {PLATFORMS.filter((platform) => availablePlatforms.includes(platform)).map((platform) => (
                <label key={platform} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={targets.includes(platform)} onCheckedChange={() => togglePlatform(platform)} />
                  {PLATFORM_LABELS[platform]}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>{isCarousel ? `Cards (${files.length} of up to ${maxFiles})` : "File"}</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inputRef.current?.click()}
                disabled={files.length >= maxFiles || progress !== null}
              >
                <Upload className="mr-2 size-4" aria-hidden />
                {isCarousel ? "Add cards" : "Choose file"}
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              multiple={isCarousel}
              className="hidden"
              onChange={(event) => {
                void addFiles(event.target.files);
                // Cleared so choosing the same file twice still fires a change.
                event.target.value = "";
              }}
            />

            {files.length === 0 ? (
              <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                No file chosen yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {files.map((entry, index) => (
                  <li key={`${entry.file.name}-${index}`} className="rounded-md border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{entry.file.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {[
                            formatBytes(entry.file.size),
                            entry.measured ? `${entry.measured.width}×${entry.measured.height}` : null,
                            formatDuration(entry.measured?.durationMs ?? null),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          {entry.measuring ? " · checking…" : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isCarousel ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => moveFile(index, -1)}
                              disabled={index === 0 || progress !== null}
                              aria-label="Move earlier"
                            >
                              <ArrowUp className="size-4" aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => moveFile(index, 1)}
                              disabled={index === files.length - 1 || progress !== null}
                              aria-label="Move later"
                            >
                              <ArrowDown className="size-4" aria-hidden />
                            </Button>
                          </>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeFile(index)}
                          disabled={progress !== null}
                          aria-label={`Remove ${entry.file.name}`}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      </div>
                    </div>
                    {entry.problems.length ? (
                      <ul className="mt-2 space-y-1">
                        {entry.problems.map((problem) => (
                          <li key={problem} className="text-xs text-destructive">
                            {problem}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="creative-name">Name</Label>
              <Input
                id="creative-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={files[0]?.file.name ?? "Named after the file if you leave this blank"}
                maxLength={255}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="creative-primary-text">Primary text</Label>
              <Textarea
                id="creative-primary-text"
                value={primaryText}
                onChange={(event) => setPrimaryText(event.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="The words above the picture in the ad."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="creative-headline">Headline</Label>
              <Input
                id="creative-headline"
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
                maxLength={255}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="creative-cta">Call to action</Label>
              <Select value={callToAction} onValueChange={setCallToAction}>
                <SelectTrigger id="creative-cta">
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

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="creative-description">Description</Label>
              <Textarea
                id="creative-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                maxLength={500}
              />
            </div>
          </div>

          <AdCreativeDestinationFields
            kind={destinationKind}
            onKindChange={setDestinationKind}
            url={destinationUrl}
            onUrlChange={setDestinationUrl}
            whatsapp={whatsappNumber}
            onWhatsappChange={setWhatsappNumber}
            idPrefix="creative-new"
          />

          {serverError ? (
            <Alert variant="destructive">
              <CircleAlert className="size-4" aria-hidden />
              <AlertTitle>The upload was refused</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          {progress !== null ? (
            <div className="space-y-1">
              <Progress value={progress} />
              <p className="text-xs text-muted-foreground">
                {progress < 100 ? `Uploading… ${progress}%` : "Checking the file…"}
              </p>
            </div>
          ) : null}

          {blockers.length && files.length ? (
            <p className="text-xs text-muted-foreground">
              Fix the problems listed above before uploading. Your ad platform checks the file again, so it can still
              be refused there.
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={progress !== null}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={!canSubmit}>
            {progress !== null ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
