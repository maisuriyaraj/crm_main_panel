"use client";

import { useState } from "react";
import { MessageSquare, Trash2 } from "lucide-react";

import { apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToDeleteSmsSettings,
  reqToSaveSmsSettings,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

// Only the provider this version can actually speak to. Shown by name so the labels can
// match that provider's own dashboard rather than inventing generic words for them.
const PROVIDER_LABELS: Record<string, { name: string; idLabel: string; tokenLabel: string; help: string }> = {
  twilio: {
    name: "Twilio",
    idLabel: "Account SID",
    tokenLabel: "Auth token",
    help: "From your Twilio console, on the account dashboard.",
  },
};

// A number typed without a country code reaches a different person in every country, so
// the form checks the shape before the server has to.
const E164 = /^\+[1-9]\d{6,14}$/;

export function SmsSettingsTab({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { smsSettings, isSaving } = useAppSelector((state) => state.billingSettings);
  const [error, setError] = useState<string | null>(null);
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [fromNumber, setFromNumber] = useState("");
  const [removing, setRemoving] = useState(false);

  const provider = smsSettings?.provider ?? "twilio";
  const labels = PROVIDER_LABELS[provider] ?? {
    name: provider,
    idLabel: "Account id",
    tokenLabel: "Auth token",
    help: "",
  };

  const save = async () => {
    setError(null);
    // The token is never read back, so it is sent only when it was typed: saving the
    // account id alone must not wipe a token that is already stored.
    const values: { account_sid?: string; auth_token?: string; from_number?: string } = {};
    if (accountSid.trim() !== "") values.account_sid = accountSid.trim();
    if (authToken.trim() !== "") values.auth_token = authToken.trim();
    if (fromNumber.trim() !== "") values.from_number = fromNumber.trim();

    if (Object.keys(values).length === 0) {
      setError("Enter an account id, an auth token or a from number before saving.");
      return;
    }
    if (values.from_number && !E164.test(values.from_number)) {
      setError("The from number must start with a plus and a country code, like +919876543210.");
      return;
    }

    const action = await dispatch(reqToSaveSmsSettings({
      data: values,
      onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't save those SMS details.")),
    }));
    if (reqToSaveSmsSettings.fulfilled.match(action)) {
      notify("SMS details saved.", { type: "success" });
      setAccountSid("");
      setAuthToken("");
      setFromNumber("");
    }
  };

  const toggleActive = async (checked: boolean) => {
    setError(null);
    const action = await dispatch(reqToSaveSmsSettings({
      data: { active: checked },
      onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't change your SMS setting.")),
    }));
    if (reqToSaveSmsSettings.fulfilled.match(action)) {
      notify(checked ? "Text reminders are on." : "Text reminders are off.", { type: "success" });
    }
  };

  const remove = async () => {
    setError(null);
    const action = await dispatch(reqToDeleteSmsSettings({
      onFailure: (failure) => setError(apiErrorMessage(failure, "Couldn't remove those SMS details.")),
    }));
    setRemoving(false);
    if (reqToDeleteSmsSettings.fulfilled.match(action)) {
      notify("SMS details removed.", { type: "success" });
    }
  };

  return (
    <div className="space-y-6">
      {/* Said plainly: a text costs the organization money and goes out in its name. */}
      <Alert>
        <AlertTitle>How text reminders work</AlertTitle>
        <AlertDescription>
          Add your own SMS account and your reminder schedule can chase unpaid invoices by text as well as by email.
          Texts are sent from your number, in your organisation&apos;s name, and your SMS provider charges you for
          each one. Clients with no mobile number on file are emailed only.
        </AlertDescription>
      </Alert>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>That didn&apos;t work</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <MessageSquare className="size-4" aria-hidden />
            {labels.name}
            {smsSettings?.ready ? (
              <Badge>Sending</Badge>
            ) : smsSettings?.configured ? (
              <Badge variant="outline">Details saved</Badge>
            ) : (
              <Badge variant="outline">Not set up</Badge>
            )}
          </CardTitle>
          <CardDescription>{labels.help}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">
              {labels.idLabel} on file:{" "}
              <span className="font-mono text-foreground">{smsSettings?.accountSidMasked ?? "none"}</span>
            </p>
            <p className="text-muted-foreground">
              {labels.tokenLabel}: {smsSettings?.hasAuthToken ? "stored, and never shown again" : "not stored"}
            </p>
            <p className="text-muted-foreground">
              Texts are sent from:{" "}
              <span className="font-mono text-foreground">{smsSettings?.fromNumber ?? "no number yet"}</span>
            </p>
          </div>

          {/* Switched on but incomplete would mean every text rule is quietly skipped,
              which is worth saying rather than leaving to be discovered. */}
          {smsSettings?.active && !smsSettings?.ready && (
            <Alert variant="destructive">
              <AlertTitle>Texts aren&apos;t going out</AlertTitle>
              <AlertDescription>
                Something is still missing, so your text reminders are being skipped. Fill in the account id, the
                auth token and the from number below.
              </AlertDescription>
            </Alert>
          )}

          {canManage && (
            <>
              <div className="space-y-2">
                <Label htmlFor="sms-account-sid">{labels.idLabel}</Label>
                <Input
                  id="sms-account-sid"
                  value={accountSid}
                  placeholder={smsSettings?.configured ? "Leave blank to keep the one on file" : ""}
                  disabled={isSaving}
                  onChange={(event) => setAccountSid(event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="sms-auth-token">{labels.tokenLabel}</Label>
                <Input
                  id="sms-auth-token"
                  type="password"
                  autoComplete="off"
                  value={authToken}
                  placeholder={smsSettings?.hasAuthToken ? "Leave blank to keep the stored token" : ""}
                  disabled={isSaving}
                  onChange={(event) => setAuthToken(event.target.value)}
                />
                <p className="text-sm text-muted-foreground">
                  Stored encrypted. Once saved it is never shown again, not even to you — replace it by typing a new
                  one.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="sms-from-number">From number</Label>
                <Input
                  id="sms-from-number"
                  value={fromNumber}
                  placeholder={smsSettings?.fromNumber ?? "+919876543210"}
                  disabled={isSaving}
                  onChange={(event) => setFromNumber(event.target.value)}
                />
                <p className="text-sm text-muted-foreground">
                  The number your clients see, in international format — a plus, the country code, then the number.
                  It must be a number your SMS provider has given you.
                </p>
              </div>

              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="min-w-0">
                  <Label htmlFor="sms-active">Send reminders by text</Label>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Any reminder in your schedule set to text message will be sent. Leave this off and those rules are
                    skipped, and only the email ones go out.
                  </p>
                </div>
                <Switch
                  id="sms-active"
                  checked={smsSettings?.active === true}
                  disabled={isSaving || (!smsSettings?.configured && smsSettings?.active !== true)}
                  onCheckedChange={toggleActive}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                {smsSettings?.configured && (
                  <Button variant="outline" onClick={() => setRemoving(true)} disabled={isSaving}>
                    <Trash2 className="size-4" aria-hidden /> Remove details
                  </Button>
                )}
                <Button onClick={save} disabled={isSaving}>
                  {isSaving ? "Saving…" : "Save SMS details"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove your SMS details?</AlertDialogTitle>
            <AlertDialogDescription>
              Text reminders will stop and those rules will be skipped, while your email reminders carry on as they
              are. Your schedule is kept, so entering these details again brings texts straight back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Keep them</AlertDialogCancel>
            <AlertDialogAction onClick={remove} disabled={isSaving}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
