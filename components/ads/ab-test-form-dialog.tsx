"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import {
  METRIC_HELP,
  METRIC_LABELS,
  VARIABLE_HELP,
  VARIABLE_LABELS,
  defaultTestWindow,
  type AdTest,
  type AdTestMetric,
  type AdTestVariable,
  type AdTestVariantInput,
  type AdTestWriteBody,
} from "@/lib/ads/ab-tests";
import type { AdSet } from "@/lib/ads/ad-sets";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToCreateAdTest, reqToUpdateAdTest } from "@/lib/store/slices/adAbTestsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Switch } from "@/components/ui/switch";

// The A/B test form: one thing to test, two or more versions of it, how the winner is
// judged, and how long it runs.
//
// Saving puts the test in OrbitOps and nowhere else — a variant names an ad set that
// already exists, so nothing here reaches Meta or Google and the whole form works with
// no account connected.
//
// The one idea the form has to get across is that **a variant is an ad set**. People
// expect to type two headlines here and have OrbitOps make the ads; it cannot, because
// an ad set is the smallest thing the platforms report figures for. So each variant
// picks an ad set and then describes, in words, what is different about it.

const VARIABLES: AdTestVariable[] = ["headline", "creative", "cta", "audience"];
const METRICS: AdTestMetric[] = ["ctr", "cpc", "conversions"];

// "Variant A", "Variant B", … for a row that has just been added.
const letterFor = (index: number) => `Variant ${String.fromCharCode(65 + index)}`;

type Row = AdTestVariantInput & { key: string };

const emptyRow = (index: number): Row => ({
  key: `row-${Date.now()}-${index}`,
  ad_set_id: "",
  label: letterFor(index),
  value: "",
});

export function AdTestFormDialog({
  open,
  onOpenChange,
  campaign,
  adSets,
  test,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: { id: string; name: string | null; provider: string; provider_name: string };
  // The campaign's own ad sets, to choose variants from. Only these: a test can
  // compare ad sets in the campaign it runs in and nowhere else.
  adSets: AdSet[];
  test?: AdTest | null;
  onSaved?: () => void;
}) {
  const dispatch = useAppDispatch();
  const isSaving = useAppSelector((state) => state.adAbTests.isSaving);
  const editing = !!test;

  const [name, setName] = useState("");
  const [variable, setVariable] = useState<AdTestVariable>("headline");
  const [metric, setMetric] = useState<AdTestMetric>("ctr");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [autoApply, setAutoApply] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  // The form is filled from the test being edited, or from a sensible blank: two
  // variants, because that is the fewest a test can have, and a fortnight, because a
  // run shorter than a week compares a weekend against a weekday.
  useEffect(() => {
    if (!open) return;
    setProblem(null);
    if (test) {
      setName(test.name);
      setVariable(test.variable);
      setMetric(test.success_metric);
      setStartsOn(test.starts_on);
      setEndsOn(test.ends_on);
      setAutoApply(test.auto_apply_winner);
      setRows(
        test.variants.map((variant, index) => ({
          key: `existing-${variant.id}`,
          ad_set_id: variant.ad_set?.id ?? "",
          label: variant.label || letterFor(index),
          value: variant.value ?? "",
          creative_id: variant.creative_id ?? null,
        })),
      );
      return;
    }
    const window = defaultTestWindow();
    setName("");
    setVariable("headline");
    setMetric("ctr");
    setStartsOn(window.starts_on);
    setEndsOn(window.ends_on);
    setAutoApply(false);
    setRows([emptyRow(0), emptyRow(1)]);
  }, [open, test]);

  // An ad set already chosen on another row cannot be chosen again: the same ad set
  // twice would be a test against itself, and the API refuses it.
  const takenIds = useMemo(() => new Set(rows.map((row) => row.ad_set_id).filter(Boolean)), [rows]);

  const limits = useAppSelector((state) => state.adAbTests.variantLimits);
  const maxVariants = limits?.max ?? 10;
  const minVariants = limits?.min ?? 2;

  // Only a test whose variants can still be swapped shows the variant rows as
  // editable. Once it is running, the API allows nothing but the auto-apply toggle,
  // and the form says so rather than offering fields that would be refused.
  const structuralLocked = editing && !test?.can_edit;

  const setRow = (key: string, changes: Partial<Row>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  };

  const addRow = () => setRows((current) => [...current, emptyRow(current.length)]);

  const removeRow = (key: string) => setRows((current) => current.filter((row) => row.key !== key));

  const validate = (): string | null => {
    if (!name.trim()) return "Give the test a name.";
    if (!startsOn || !endsOn) return "Set the days the test runs between.";
    if (startsOn > endsOn) return "The test must end on or after the day it starts.";
    if (structuralLocked) return null;
    if (rows.length < minVariants) return `A test needs at least ${minVariants} variants to compare.`;
    if (rows.some((row) => !row.ad_set_id)) return "Every variant needs an ad set.";
    if (rows.some((row) => !row.label.trim())) return "Every variant needs a label.";
    return null;
  };

  const submit = () => {
    const invalid = validate();
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setProblem(null);

    const variants = rows.map((row) => ({
      ad_set_id: row.ad_set_id,
      label: row.label.trim(),
      value: row.value && row.value.trim() ? row.value.trim() : null,
      // Only sent when the creative is the thing under test; the API refuses it
      // otherwise, so a test can never claim to be about a creative it is not using.
      ...(variable === "creative" && row.creative_id ? { creative_id: row.creative_id } : {}),
    }));

    const onFailure = (error: unknown) => {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't save the test";
      setProblem(message);
    };

    if (editing && test) {
      // A running test takes only the toggle and the name; sending the variants would
      // be refused, so they are left out rather than sent and rejected.
      const changes: Partial<AdTestWriteBody> = structuralLocked
        ? { name: name.trim(), auto_apply_winner: autoApply }
        : {
            name: name.trim(),
            variable,
            success_metric: metric,
            starts_on: startsOn,
            ends_on: endsOn,
            auto_apply_winner: autoApply,
            variants,
          };
      dispatch(
        reqToUpdateAdTest({
          data: { id: test.id, changes },
          onSuccess: () => {
            notify("Test updated", { type: "success" });
            onOpenChange(false);
            onSaved?.();
          },
          onFailure,
        }),
      );
      return;
    }

    dispatch(
      reqToCreateAdTest({
        data: {
          campaign_id: campaign.id,
          name: name.trim(),
          variable,
          success_metric: metric,
          starts_on: startsOn,
          ends_on: endsOn,
          auto_apply_winner: autoApply,
          variants,
        },
        onSuccess: () => {
          notify("Test saved as a draft", { type: "success" });
          onOpenChange(false);
          onSaved?.();
        },
        onFailure,
      }),
    );
  };

  // An ad set with no id at the platform has no figures, so a test built only from
  // drafts could never be scored. Worth saying while the test is being built.
  const chosenUnpublished = rows
    .map((row) => adSets.find((adSet) => adSet.id === row.ad_set_id))
    .filter((adSet): adSet is AdSet => !!adSet && !adSet.live_at_platform);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit test" : "New A/B test"}</DialogTitle>
          <DialogDescription>
            A test compares ad sets in <strong>{campaign.name || "this campaign"}</strong>. Each variant is one
            of its ad sets, because that is the smallest thing {campaign.provider_name} reports figures for.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-1">
            <Label htmlFor="ab-test-name">Test name</Label>
            <Input
              id="ab-test-name"
              value={name}
              maxLength={255}
              placeholder="Headline test — January"
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ab-test-variable">What is being tested</Label>
              <Select
                value={variable}
                onValueChange={(value) => setVariable(value as AdTestVariable)}
                disabled={structuralLocked}
              >
                <SelectTrigger id="ab-test-variable">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VARIABLES.map((entry) => (
                    <SelectItem key={entry} value={entry}>
                      {VARIABLE_LABELS[entry]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{VARIABLE_HELP[variable]}</p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ab-test-metric">How the winner is judged</Label>
              <Select
                value={metric}
                onValueChange={(value) => setMetric(value as AdTestMetric)}
                disabled={structuralLocked}
              >
                <SelectTrigger id="ab-test-metric">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METRICS.map((entry) => (
                    <SelectItem key={entry} value={entry}>
                      {METRIC_LABELS[entry]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{METRIC_HELP[metric]}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ab-test-start">Runs from</Label>
              <Input
                id="ab-test-start"
                type="date"
                value={startsOn}
                disabled={structuralLocked}
                onChange={(event) => setStartsOn(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ab-test-end">Until</Label>
              <Input
                id="ab-test-end"
                type="date"
                value={endsOn}
                min={startsOn || undefined}
                disabled={structuralLocked}
                onChange={(event) => setEndsOn(event.target.value)}
              />
            </div>
          </div>

          {/* The variants. Locked once the test is running, because adding one halfway
              through would give it less running time than the others. */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Variants</Label>
              {!structuralLocked && rows.length < maxVariants && (
                <Button type="button" variant="outline" size="sm" onClick={addRow}>
                  <Plus className="size-4" aria-hidden />
                  Add variant
                </Button>
              )}
            </div>

            {structuralLocked && (
              <Alert role="status">
                <AlertDescription>
                  This test is running, so what it measures can&apos;t be changed — only its name and whether
                  OrbitOps applies the winner. Cancel it to change the variants.
                </AlertDescription>
              </Alert>
            )}

            {rows.map((row, index) => (
              <div key={row.key} className="space-y-2 rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor={`ab-variant-label-${row.key}`} className="text-xs">
                      Label
                    </Label>
                    <Input
                      id={`ab-variant-label-${row.key}`}
                      value={row.label}
                      maxLength={120}
                      disabled={structuralLocked}
                      onChange={(event) => setRow(row.key, { label: event.target.value })}
                    />
                  </div>
                  {!structuralLocked && rows.length > minVariants && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-6"
                      aria-label={`Remove ${row.label || letterFor(index)}`}
                      onClick={() => removeRow(row.key)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`ab-variant-adset-${row.key}`} className="text-xs">
                    Ad set
                  </Label>
                  <Select
                    value={row.ad_set_id || undefined}
                    onValueChange={(value) => setRow(row.key, { ad_set_id: value })}
                    disabled={structuralLocked || adSets.length === 0}
                  >
                    <SelectTrigger id={`ab-variant-adset-${row.key}`}>
                      <SelectValue placeholder={adSets.length ? "Choose an ad set" : "No ad set in this campaign"} />
                    </SelectTrigger>
                    <SelectContent>
                      {adSets
                        // An ad set taken by another row is hidden rather than shown and
                        // refused on save.
                        .filter((adSet) => adSet.id === row.ad_set_id || !takenIds.has(adSet.id))
                        .map((adSet) => (
                          <SelectItem key={adSet.id} value={adSet.id}>
                            {adSet.name}
                            {adSet.live_at_platform ? "" : " · not published"}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`ab-variant-value-${row.key}`} className="text-xs">
                    What&apos;s different about it ({VARIABLE_LABELS[variable].toLowerCase()})
                  </Label>
                  <Input
                    id={`ab-variant-value-${row.key}`}
                    value={row.value ?? ""}
                    maxLength={500}
                    placeholder={
                      variable === "headline"
                        ? "Save 20% on your first order"
                        : variable === "cta"
                          ? "Shop now"
                          : variable === "audience"
                            ? "Women 25–34, metros"
                            : "Summer carousel"
                    }
                    disabled={structuralLocked}
                    onChange={(event) => setRow(row.key, { value: event.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* A test made only of unpublished ad sets can never be scored, so it is worth
              saying now rather than leaving the card permanently empty. */}
          {chosenUnpublished.length > 0 && (
            <Alert role="status">
              <AlertTitle>Some of these ad sets aren&apos;t published yet</AlertTitle>
              <AlertDescription>
                <p>
                  {chosenUnpublished.map((adSet) => adSet.name).join(", ")}{" "}
                  {chosenUnpublished.length === 1 ? "hasn't" : "haven't"} been published, so{" "}
                  {campaign.provider_name} has no figures for{" "}
                  {chosenUnpublished.length === 1 ? "it" : "them"} yet. You can still save the test — publish
                  the ad sets and the figures will appear.
                </p>
              </AlertDescription>
            </Alert>
          )}

          {/* AD-AB3. Worded as what it will actually do, because what it does is pause
              ad sets that are spending. */}
          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="ab-test-auto-apply">Apply the winner automatically</Label>
              <p className="text-xs text-muted-foreground">
                When a winner is found, OrbitOps pauses the other variants&apos; ad sets at{" "}
                {campaign.provider_name} and leaves the winner running. Off by default, and every change is
                recorded.
              </p>
            </div>
            <Switch
              id="ab-test-auto-apply"
              checked={autoApply}
              onCheckedChange={setAutoApply}
              aria-label="Apply the winner automatically"
            />
          </div>

          {problem && (
            <Alert variant="destructive" role="status">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isSaving}>
            {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {editing ? "Save changes" : "Save as draft"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
