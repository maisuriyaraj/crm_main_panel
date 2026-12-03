"use client";

import { useMemo, useState } from "react";
import { CircleAlert, Info } from "lucide-react";

import { apiErrorMessage, apiFieldErrors } from "@/lib/auth/errors";
import { notify } from "@/lib/commonFunctions";
import {
  duplicateTargets,
  hasContactField,
  isCustomTarget,
  questionLabel,
  type LeadFieldTarget,
  type LeadForm,
  type LeadFormQuestion,
} from "@/lib/ads/lead-forms";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToSaveAdLeadFormMapping } from "@/lib/store/slices/adLeadFormsSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

// Matching one form's questions to lead fields.
//
// The form's own questions are on the left, exactly as the platform words them, and a
// lead field dropdown is on the right. Nothing is guessed: a wrong guess here would
// quietly put a phone number in the notes of every lead the form ever collects.
//
// One rule is enforced before the Save button comes alive — at least one question must
// answer Email or Mobile — because without one a submitted lead cannot be matched to the
// people already in the CRM, or contacted, so the form would collect nothing and still
// look as though it were working.

// The dropdown's "leave this out" choice. A real empty value cannot be used, because a
// Radix Select item needs a value of its own.
const NOT_MAPPED = "__none__";

const GROUP_LABEL: Record<LeadFieldTarget["kind"], string> = {
  identity: "Name",
  contact: "How to reach them",
  plain: "Other details",
  custom: "Your own lead fields",
};

const GROUP_ORDER: LeadFieldTarget["kind"][] = ["contact", "identity", "plain", "custom"];

export function LeadFormMappingDialog({
  provider,
  providerName,
  form,
  leadFields,
  open,
  onOpenChange,
}: {
  provider: AdProvider;
  providerName: string;
  form: LeadForm;
  leadFields: LeadFieldTarget[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const dispatch = useAppDispatch();
  const saving = useAppSelector((state) => state.adLeadForms.saving) === form.external_form_id;

  // The questions the platform just listed, or the ones stored with the mapping when
  // the platform could not be read. Either way the member maps something real.
  const questions: LeadFormQuestion[] = useMemo(
    () => (form.questions?.length ? form.questions : form.mapping?.questions ?? []),
    [form],
  );

  const [mapping, setMapping] = useState<Record<string, string>>(() => ({ ...(form.mapping?.field_mapping ?? {}) }));
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const grouped = useMemo(
    () => GROUP_ORDER.map((kind) => ({ kind, fields: leadFields.filter((field) => field.kind === kind) })).filter((group) => group.fields.length),
    [leadFields],
  );

  const contactOk = hasContactField(mapping, leadFields);
  const clashes = duplicateTargets(mapping);
  const used = Object.keys(mapping).length;

  const choose = (questionKey: string, target: string) => {
    setError(null);
    setFieldErrors({});
    setMapping((current) => {
      const next = { ...current };
      if (target === NOT_MAPPED) delete next[questionKey];
      else next[questionKey] = target;
      return next;
    });
  };

  const save = () => {
    setError(null);
    setFieldErrors({});
    dispatch(
      reqToSaveAdLeadFormMapping({
        data: {
          provider,
          formId: form.external_form_id as string,
          fieldMapping: mapping,
          // Sent so the API can check the mapping against the questions it was built
          // from, rather than against whatever the form says next week.
          questions: questions.length ? questions.map((question) => ({ key: question.key, label: question.label ?? null, type: question.type ?? null })) : undefined,
          formName: form.external_form_name ?? null,
          pageId: form.external_page_id ?? null,
          pageName: form.external_page_name ?? null,
          accountId: form.external_account_id ?? null,
        },
        onSuccess: (result) => {
          onOpenChange(false);
          notify(
            result.active
              ? `Saved. New leads from ${form.external_form_name || "this form"} will come straight into your CRM.`
              : `Saved. Switch this form on to start collecting its leads.`,
            { type: "success" },
          );
        },
        onFailure: (failure) => {
          const named = apiFieldErrors(failure);
          if (named.length) {
            setFieldErrors(Object.fromEntries(named.map((entry) => [entry.field.replace(/^field_mapping\./, ""), entry.message])));
          }
          setError(apiErrorMessage(failure, "Couldn't save the mapping."));
        },
      }),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{form.external_form_name || form.external_form_id}</DialogTitle>
          <DialogDescription>
            Match each question on this {providerName} form to the lead field its answer should go
            into. Questions you leave out are still saved with the lead&apos;s record, they just
            don&apos;t fill in a field.
          </DialogDescription>
        </DialogHeader>

        {questions.length === 0 ? (
          <Alert variant="destructive" role="status">
            <AlertDescription>
              {providerName} didn&apos;t tell us what this form asks, so there is nothing to match
              yet. Try again in a few minutes, or check the form is still live at {providerName}.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-border rounded-xl border border-border">
              {questions.map((question) => {
                const chosen = mapping[question.key] ?? NOT_MAPPED;
                const clash = chosen !== NOT_MAPPED && clashes.includes(chosen);
                const named = fieldErrors[question.key];
                return (
                  <li key={question.key} className="grid gap-2 p-3 sm:grid-cols-2 sm:items-center">
                    <div className="min-w-0">
                      <Label htmlFor={`map-${question.key}`} className="text-sm font-medium">
                        {questionLabel(question)}
                      </Label>
                      <p className="truncate text-xs text-muted-foreground">
                        {[question.key, question.type].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Select value={chosen} onValueChange={(value) => choose(question.key, value)} disabled={saving}>
                        <SelectTrigger id={`map-${question.key}`} aria-invalid={clash || !!named}>
                          <SelectValue placeholder="Don't use this answer" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NOT_MAPPED}>Don&apos;t use this answer</SelectItem>
                          {grouped.map((group) => (
                            <SelectGroup key={group.kind}>
                              <SelectLabel>{GROUP_LABEL[group.kind]}</SelectLabel>
                              {group.fields.map((field) => (
                                <SelectItem key={field.key} value={field.key}>
                                  {field.label}
                                  {isCustomTarget(field.key) ? " (your field)" : ""}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectContent>
                      </Select>
                      {(clash || named) && (
                        <p className="text-xs text-destructive">
                          {named ?? "Two questions can't both fill in the same lead field."}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                {used} of {questions.length} question{questions.length === 1 ? "" : "s"} matched. The
                lead&apos;s owner, stage and source are decided by your own rules, not by the form.
              </span>
            </p>

            {!contactOk && (
              <p className="flex items-start gap-1.5 text-xs text-destructive">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  Point one question at <Badge variant="outline">Email</Badge> or{" "}
                  <Badge variant="outline">Mobile</Badge> before saving. Without one of them a new
                  lead can&apos;t be matched to the people you already have, or contacted.
                </span>
              </p>
            )}

            {error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !questions.length || !contactOk || clashes.length > 0}>
            {saving ? "Saving…" : form.mapping ? "Save changes" : "Save and start watching"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
