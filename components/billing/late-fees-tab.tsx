"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Percent } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToSaveLateFeeRule,
  type LateFeeFrequency,
} from "@/lib/store/slices/billingSettingsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

// SRS 7.5 (BI-P6). What this organization charges a client for paying late.
//
// Switching this on starts charging clients money every night without anybody looking,
// which makes it the most consequential setting on this screen — so turning it on is
// confirmed, and the form always shows in plain words what the rule will actually do
// before it is saved.

const FREQUENCY_LABELS: Record<LateFeeFrequency, string> = {
  once: "Once, the first time it is late",
  daily: "Every day it stays late",
  monthly: "Every month it stays late",
};

// Basis points in, a percentage string out. 150 is "1.5".
const bpToText = (bp: number) => {
  if (!bp) return "";
  return String(Number((bp / 100).toFixed(2)));
};
const textToBp = (text: string) => Math.round(Number(text || "0") * 100);

// Minor units in, a major-unit string out. 50000 paise is "500".
const minorToText = (minor: number) => (minor ? String(Number((minor / 100).toFixed(2))) : "");
const textToMinor = (text: string) => Math.round(Number(text || "0") * 100);

export function LateFeesTab({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { lateFeeRule, isSaving } = useAppSelector((state) => state.billingSettings);

  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<"flat" | "percent">("percent");
  const [amount, setAmount] = useState("");
  const [percent, setPercent] = useState("");
  const [frequency, setFrequency] = useState<LateFeeFrequency>("once");
  const [graceDays, setGraceDays] = useState("0");
  const [maxPercent, setMaxPercent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // The saved rule fills the form once it arrives, and again whenever a save answers
  // with the server's own version of it.
  useEffect(() => {
    if (!lateFeeRule) return;
    setEnabled(lateFeeRule.enabled);
    setMode(lateFeeRule.mode);
    setAmount(minorToText(lateFeeRule.amountMinor));
    setPercent(bpToText(lateFeeRule.percentBp));
    setFrequency(lateFeeRule.frequency);
    setGraceDays(String(lateFeeRule.graceDays ?? 0));
    setMaxPercent(bpToText(lateFeeRule.maxPercentBp));
  }, [lateFeeRule]);

  const currency = lateFeeRule?.currency ?? "INR";

  const validate = () => {
    if (!enabled) return null;
    if (mode === "flat" && textToMinor(amount) <= 0) return "Enter the amount to charge.";
    if (mode === "percent" && textToBp(percent) <= 0) return "Enter the percentage to charge.";
    if (mode === "percent" && textToBp(percent) > 1000) return "The rate can be at most 10% per charge.";
    return null;
  };

  const save = async () => {
    setError(null);
    const complaint = validate();
    if (complaint) {
      setError(complaint);
      return;
    }

    const action = await dispatch(
      reqToSaveLateFeeRule({
        data: {
          late_fee_enabled: enabled,
          late_fee_mode: mode,
          late_fee_amount_minor: textToMinor(amount),
          late_fee_percent_bp: textToBp(percent),
          late_fee_frequency: frequency,
          late_fee_grace_days: Number(graceDays || "0"),
          late_fee_max_percent_bp: textToBp(maxPercent),
        },
        onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't save your late fee rule.")),
      })
    );
    if (reqToSaveLateFeeRule.fulfilled.match(action)) {
      notify(enabled ? "Late fees switched on." : "Late fees switched off.", { type: "success" });
    }
    setConfirming(false);
  };

  // Turning it ON is confirmed; turning it off, or editing a rule already on, is not.
  // The irreversible-feeling step is the one where clients start being charged.
  const submit = () => {
    const complaint = validate();
    if (complaint) {
      setError(complaint);
      return;
    }
    if (enabled && !lateFeeRule?.enabled) {
      setConfirming(true);
      return;
    }
    save();
  };

  const dirty =
    !!lateFeeRule &&
    (enabled !== lateFeeRule.enabled ||
      mode !== lateFeeRule.mode ||
      textToMinor(amount) !== lateFeeRule.amountMinor ||
      textToBp(percent) !== lateFeeRule.percentBp ||
      frequency !== lateFeeRule.frequency ||
      Number(graceDays || "0") !== lateFeeRule.graceDays ||
      textToBp(maxPercent) !== lateFeeRule.maxPercentBp);

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>How late fees work</AlertTitle>
        <AlertDescription>
          Once a day OrbitOps looks at every invoice that is past its due date and still owed, and adds a fee by the
          rule below. A fee is <strong>added to what the client owes</strong> and is never written into the invoice
          itself, so the document your client is holding never changes. You can waive any individual fee from the
          invoice&apos;s own page. Check with your accountant, and your contract with the client, before switching
          this on.
        </AlertDescription>
      </Alert>

      {lateFeeRule?.enabled && !lateFeeRule.effective && (
        <Alert variant="destructive">
          <AlertTitle>Switched on, but charging nothing</AlertTitle>
          <AlertDescription>
            Late fees are on but the amount is zero, so no client is being charged. Set an amount or a percentage, or
            switch late fees off.
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t save</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Percent className="size-5 text-primary" aria-hidden /> Late fees
          </CardTitle>
          <CardDescription>
            {lateFeeRule?.description ?? "No late fee is charged."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="min-w-0">
              <Label htmlFor="late-fee-enabled">Charge a late fee</Label>
              <p className="mt-1 text-sm text-muted-foreground">
                When off, nothing is ever added to an overdue invoice.
              </p>
            </div>
            <Switch
              id="late-fee-enabled"
              checked={enabled}
              disabled={!canManage || isSaving}
              onCheckedChange={setEnabled}
            />
          </div>

          {/* The rest of the form only matters when fees are on, so it is hidden rather
              than greyed: a long disabled form reads as something broken. */}
          {enabled && (
            <>
              <Separator />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="late-fee-mode">How it is worked out</Label>
                  <Select
                    value={mode}
                    disabled={!canManage || isSaving}
                    onValueChange={(value) => setMode(value as "flat" | "percent")}
                  >
                    <SelectTrigger id="late-fee-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">A percentage of what is owed</SelectItem>
                      <SelectItem value="flat">A fixed amount</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {mode === "percent" ? (
                  <div className="space-y-2">
                    <Label htmlFor="late-fee-percent">Percentage</Label>
                    <Input
                      id="late-fee-percent"
                      inputMode="decimal"
                      placeholder="1.5"
                      value={percent}
                      disabled={!canManage || isSaving}
                      onChange={(event) => setPercent(event.target.value.replace(/[^0-9.]/g, ""))}
                    />
                    <p className="text-sm text-muted-foreground">
                      Taken of what is still owed, not of the invoice total — so a client who has part paid is charged
                      on the rest. At most 10% per charge.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="late-fee-amount">Amount ({currency})</Label>
                    <Input
                      id="late-fee-amount"
                      inputMode="decimal"
                      placeholder="500"
                      value={amount}
                      disabled={!canManage || isSaving}
                      onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ""))}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="late-fee-frequency">How often</Label>
                  <Select
                    value={frequency}
                    disabled={!canManage || isSaving}
                    onValueChange={(value) => setFrequency(value as LateFeeFrequency)}
                  >
                    <SelectTrigger id="late-fee-frequency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(FREQUENCY_LABELS) as LateFeeFrequency[]).map((value) => (
                        <SelectItem key={value} value={value}>
                          {FREQUENCY_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="late-fee-grace">Days of grace</Label>
                  <Input
                    id="late-fee-grace"
                    inputMode="numeric"
                    value={graceDays}
                    disabled={!canManage || isSaving}
                    onChange={(event) => setGraceDays(event.target.value.replace(/[^0-9]/g, ""))}
                  />
                  <p className="text-sm text-muted-foreground">
                    Nothing is charged until this many days after the due date. 0 charges from the first day late.
                  </p>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="late-fee-max">Never charge more than (% of the invoice)</Label>
                  <Input
                    id="late-fee-max"
                    inputMode="decimal"
                    placeholder="Leave blank for no limit"
                    value={maxPercent}
                    disabled={!canManage || isSaving}
                    onChange={(event) => setMaxPercent(event.target.value.replace(/[^0-9.]/g, ""))}
                  />
                  <p className="text-sm text-muted-foreground">
                    A ceiling on everything charged on one invoice. Worth setting with a daily fee: without a limit
                    the fees on a long-unpaid invoice eventually exceed the invoice itself.
                  </p>
                </div>
              </div>

              {frequency === "daily" && !textToBp(maxPercent) && (
                <Alert variant="destructive">
                  <AlertTitle>A daily fee with no limit</AlertTitle>
                  <AlertDescription>
                    This charges the client every single day, for as long as the invoice is unpaid, with nothing to
                    stop it. On an invoice forgotten for a year the fees would come to many times the invoice.
                    Consider setting a limit above.
                  </AlertDescription>
                </Alert>
              )}
            </>
          )}

          {canManage && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={submit} disabled={isSaving || !dirty}>
                {isSaving ? "Saving…" : "Save late fee rule"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" aria-hidden /> Start charging your clients late fees?
            </AlertDialogTitle>
            <AlertDialogDescription>
              From tonight, every invoice of yours that is overdue and unpaid will have a fee added to what the client
              owes, automatically and without anyone checking first. Make sure your contracts allow it. You can switch
              this off at any time, and waive any individual fee from the invoice&apos;s own page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={save}>Switch late fees on</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
