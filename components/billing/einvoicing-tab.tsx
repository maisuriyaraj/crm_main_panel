"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";

import { API_ERROR_MESSAGES, apiErrorMessage } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToGetEinvoices,
  reqToGetEinvoicing,
  reqToRetryEinvoices,
  reqToTestEinvoicing,
  reqToUpdateEinvoicing,
} from "@/lib/store/slices/billingSettingsSlice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Plain words for each credential the GST portal asks for, and where the tenant finds
// it. The portal calls these different things in different places, so the help text
// names the one on the e-invoice portal's own API registration screen.
const FIELD_LABELS: Record<string, { label: string; help?: string; secret?: boolean }> = {
  username: { label: "API user name", help: "The API user you created on the e-invoice portal, not your portal login." },
  password: { label: "API password", secret: true },
  client_id: { label: "Client id", help: "From your GSP or from the portal's API registration." },
  client_secret: { label: "Client secret", secret: true },
};

const STATUS_TONE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  registered: "secondary",
  pending: "default",
  submitting: "default",
  failed: "destructive",
  cancelled: "outline",
};

const STATUS_LABEL: Record<string, string> = {
  registered: "Registered",
  pending: "Waiting",
  submitting: "Sending",
  failed: "Refused",
  cancelled: "Cancelled",
};

// A code stored on a row is not an axios error, so it is looked up directly rather than
// through apiErrorMessage. The portal's own message is the fallback, because for a
// rejection it says more than any wording of ours could.
const wordsFor = (code: string | null, fallback: string | null) =>
  (code && API_ERROR_MESSAGES[code]) || fallback || "—";

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR" }).format((minor || 0) / 100);

export function EinvoicingTab({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { einvoicing, einvoices, isSaving } = useAppSelector((state) => state.billingSettings);

  // The form is kept apart from what the server said, so a half-typed GSTIN is never
  // written back into the store and a failed save leaves the typing in place.
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState("sandbox");
  const [gstin, setGstin] = useState("");
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [threshold, setThreshold] = useState("");
  // Credentials stay blank: typing nothing keeps what is stored.
  const [credentials, setCredentials] = useState<Record<string, string>>({});

  useEffect(() => {
    dispatch(reqToGetEinvoicing({}));
  }, [dispatch]);

  // Once anything has been registered or refused, the history is worth reading.
  useEffect(() => {
    if (einvoicing?.enabled) dispatch(reqToGetEinvoices({}));
  }, [dispatch, einvoicing?.enabled]);

  useEffect(() => {
    if (!einvoicing) return;
    setEnabled(einvoicing.enabled);
    setProvider(einvoicing.provider);
    setGstin(einvoicing.gstin ?? "");
    setAutoSubmit(einvoicing.autoSubmit);
    setThreshold(
      einvoicing.minimumInvoiceTotalMinor === null ? "" : String(einvoicing.minimumInvoiceTotalMinor / 100)
    );
    setCredentials({});
  }, [einvoicing]);

  if (!einvoicing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Loading your e-invoicing settings…
        </CardContent>
      </Card>
    );
  }

  const fields = einvoicing.options.credentialFields.length
    ? einvoicing.options.credentialFields
    : ["username", "password", "client_id", "client_secret"];

  const onSave = () => {
    const typed = Object.fromEntries(
      Object.entries(credentials).filter(([, value]) => value.trim().length > 0)
    );
    // A threshold left blank means every invoice needs an IRN, which is what being over
    // the turnover threshold means. Sent as null rather than zero, so the server can
    // tell "all of them" from "those worth nothing".
    const trimmedThreshold = threshold.trim();
    dispatch(
      reqToUpdateEinvoicing({
        data: {
          enabled,
          provider,
          gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
          auto_submit: autoSubmit,
          minimum_invoice_total_minor:
            trimmedThreshold.length === 0 ? null : Math.round(Number(trimmedThreshold) * 100),
          ...(Object.keys(typed).length ? { credentials: typed } : {}),
        },
        onSuccess: () => notify("E-invoicing settings saved.", { type: "success" }),
        onFailure: (error: unknown) => notify(apiErrorMessage(error, "Couldn't save your e-invoicing settings."), { type: "error" }),
      })
    );
  };

  const onTest = () => {
    dispatch(
      reqToTestEinvoicing({
        onSuccess: (result) => notify(result.message, { type: "success" }),
        onFailure: (error: unknown) => notify(apiErrorMessage(error, "The GST portal refused the connection."), { type: "error" }),
      })
    );
  };

  const onRetry = () => {
    dispatch(
      reqToRetryEinvoices({
        onSuccess: (result) => {
          notify(`${result.queued} invoice${result.queued === 1 ? "" : "s"} sent to the GST portal again.`, { type: "success" });
          dispatch(reqToGetEinvoicing({}));
          dispatch(reqToGetEinvoices({}));
        },
        onFailure: (error: unknown) => notify(apiErrorMessage(error, "Couldn't send those invoices again."), { type: "error" }),
      })
    );
  };

  const failedCount = einvoicing.counts.failed ?? 0;

  return (
    <div className="space-y-6">
      {/* Said in the UI and not only in the spec: nothing here has reached a real
          portal from this installation yet. */}
      <Alert>
        <ShieldCheck className="size-4" />
        <AlertTitle>An IRN is registered against your own GSTIN</AlertTitle>
        <AlertDescription>
          These are your GST portal credentials, not OrbitOps&apos;. Test them on the sandbox before
          switching to the live portal: no connection to the GST portal has been tried from this
          installation yet.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>GST e-invoicing</CardTitle>
              <CardDescription>
                Register the invoices you send on the Indian GST portal, and print the IRN and QR
                code the portal returns.
              </CardDescription>
            </div>
            {einvoicing.ready ? (
              <Badge variant="secondary" className="shrink-0">
                <BadgeCheck className="mr-1 size-3" /> Ready
              </Badge>
            ) : (
              <Badge variant="outline" className="shrink-0">
                Not set up
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="einvoice-enabled">Register invoices on the GST portal</Label>
              <p className="text-xs text-muted-foreground">
                Turn this on only if your turnover is above the e-invoicing threshold. Your
                accountant decides this, not OrbitOps.
              </p>
            </div>
            <Switch
              id="einvoice-enabled"
              checked={enabled}
              onCheckedChange={setEnabled}
              disabled={!canManage}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="einvoice-gstin">Your GSTIN</Label>
              <Input
                id="einvoice-gstin"
                value={gstin}
                onChange={(event) => setGstin(event.target.value.toUpperCase())}
                placeholder="27AAPFU0939F1ZV"
                maxLength={15}
                disabled={!canManage}
              />
              <p className="text-xs text-muted-foreground">
                15 characters, exactly as registered on the portal. This is what an IRN is
                registered against.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="einvoice-provider">Portal</Label>
              <select
                id="einvoice-provider"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs disabled:opacity-50"
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                disabled={!canManage}
              >
                {(einvoicing.options.providers.length
                  ? einvoicing.options.providers
                  : [
                      { value: "sandbox", label: "NIC sandbox (for testing)" },
                      { value: "nic", label: "Live GST portal" },
                    ]
                ).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                The sandbox registers nothing real. Use it until the whole flow works.
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border p-4">
            <div>
              <h4 className="text-sm font-medium">Portal credentials</h4>
              <p className="text-xs text-muted-foreground">
                Stored encrypted and never shown again. Leave a field blank to keep what is
                already saved.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map((field) => {
                const meta = FIELD_LABELS[field] ?? { label: field };
                const stored = einvoicing.credentials[field] === "set";
                return (
                  <div key={field} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`einvoice-${field}`}>{meta.label}</Label>
                      {stored ? (
                        <span className="text-xs text-muted-foreground">stored</span>
                      ) : (
                        <span className="text-xs text-destructive">not set</span>
                      )}
                    </div>
                    <Input
                      id={`einvoice-${field}`}
                      type={meta.secret ? "password" : "text"}
                      value={credentials[field] ?? ""}
                      onChange={(event) =>
                        setCredentials((current) => ({ ...current, [field]: event.target.value }))
                      }
                      placeholder={stored ? "•••••• (kept)" : ""}
                      autoComplete="off"
                      disabled={!canManage}
                    />
                    {meta.help ? (
                      <p className="text-xs text-muted-foreground">{meta.help}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
              <div className="space-y-1">
                <Label htmlFor="einvoice-auto">Register automatically when sent</Label>
                <p className="text-xs text-muted-foreground">
                  Off, an invoice is only registered when you ask for it on the invoice itself.
                </p>
              </div>
              <Switch
                id="einvoice-auto"
                checked={autoSubmit}
                onCheckedChange={setAutoSubmit}
                disabled={!canManage}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="einvoice-threshold">Only invoices at or above</Label>
              <Input
                id="einvoice-threshold"
                type="number"
                min={0}
                step="0.01"
                value={threshold}
                onChange={(event) => setThreshold(event.target.value)}
                placeholder="Every invoice"
                disabled={!canManage}
              />
              <p className="text-xs text-muted-foreground">
                Leave blank to register every invoice, which is the rule once you are over the
                turnover threshold.
              </p>
            </div>
          </div>

          {einvoicing.lastError ? (
            <Alert variant="destructive">
              <AlertTitle>The portal&apos;s last answer</AlertTitle>
              <AlertDescription>
                {wordsFor(einvoicing.lastErrorCode, einvoicing.lastError)}
              </AlertDescription>
            </Alert>
          ) : null}

          {einvoicing.notes.length ? (
            <ul className="space-y-1 text-xs text-muted-foreground">
              {einvoicing.notes.map((note) => (
                <li key={note}>• {note}</li>
              ))}
            </ul>
          ) : null}

          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={onSave} disabled={isSaving}>
                Save
              </Button>
              {/* Only once something is stored: testing with nothing saved can only fail. */}
              {einvoicing.credentialsComplete ? (
                <Button variant="outline" onClick={onTest} disabled={isSaving}>
                  <RefreshCw className="mr-2 size-4" /> Test connection
                </Button>
              ) : null}
              {failedCount > 0 ? (
                <Button variant="outline" onClick={onRetry} disabled={isSaving}>
                  <RotateCcw className="mr-2 size-4" /> Try the {failedCount} refused again
                </Button>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              You need the &quot;Manage billing settings&quot; permission to change this.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Hidden until there is something to show, so the tab is not mostly empty
          furniture on first open. */}
      {einvoices.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Registered invoices</CardTitle>
            <CardDescription>
              What the GST portal has been told, and what it said back.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>IRN</TableHead>
                  <TableHead>What happened</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {einvoices.map((row, index) => (
                  <TableRow key={`${row.invoice?.id ?? "row"}-${index}`}>
                    <TableCell className="font-medium">
                      {row.invoice?.invoiceNumber ?? "—"}
                      {row.invoice?.issueDate ? (
                        <span className="block text-xs text-muted-foreground">
                          {row.invoice.issueDate}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {row.invoice ? money(row.invoice.totalMinor, row.invoice.currency) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_TONE[row.status] ?? "outline"}>
                        {STATUS_LABEL[row.status] ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[16rem] break-all text-xs">
                      {row.irn ?? "—"}
                      {row.ackNo ? (
                        <span className="block text-muted-foreground">Ack {row.ackNo}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-[20rem] text-xs">
                      {/* The portal rejects a document with a list of reasons, so every
                          one of them is shown rather than only the first. */}
                      {row.portalErrors?.length ? (
                        <ul className="space-y-1">
                          {row.portalErrors.map((entry, i) => (
                            <li key={i}>
                              {entry.code ? (
                                <span className="font-mono text-muted-foreground">
                                  {entry.code}:{" "}
                                </span>
                              ) : null}
                              {entry.message}
                            </li>
                          ))}
                        </ul>
                      ) : row.lastError ? (
                        wordsFor(row.lastErrorCode, row.lastError)
                      ) : row.cancelledAt ? (
                        `Cancelled ${row.cancelledAt.slice(0, 10)}`
                      ) : row.registeredAt ? (
                        `Registered ${row.registeredAt.slice(0, 10)}`
                      ) : (
                        "—"
                      )}
                      {row.attempts > 1 ? (
                        <span className="block text-muted-foreground">
                          {row.attempts} attempts
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
