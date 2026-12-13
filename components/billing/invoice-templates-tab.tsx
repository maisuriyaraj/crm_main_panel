"use client";

import { useEffect, useState } from "react";
import { ImageIcon, Pencil, Plus, Star, Trash2 } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToGetInvoiceTemplates,
  reqToSetDefaultInvoiceTemplate,
} from "@/lib/store/slices/invoiceTemplatesSlice";
import {
  TEMPLATE_FONT_LABEL,
  templateErrorMessage,
  type InvoiceTemplate,
} from "@/lib/invoice-templates/types";
import { TemplateDeleteDialog } from "./template-delete-dialog";
import { TemplateFormDialog } from "./template-form-dialog";
import { TemplateLogoThumb } from "./template-logo-thumb";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// SRS 7.6 (BI-X3): the looks an organization keeps for its invoices.
//
// A template changes nothing an invoice says. That is the first thing the screen
// explains, because "template" suggests wording to most people and these carry none.
export function InvoiceTemplatesTab({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { templates, meta, isLoaded, isLoading, isActing, error } = useAppSelector(
    (state) => state.invoiceTemplates,
  );
  const [editing, setEditing] = useState<InvoiceTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [removing, setRemoving] = useState<InvoiceTemplate | null>(null);

  useEffect(() => {
    dispatch(reqToGetInvoiceTemplates({ data: null }));
  }, [dispatch]);

  const cap = meta?.maxTemplates ?? 5;
  const atLimit = templates.length >= cap;

  const setDefault = async (template: InvoiceTemplate) => {
    const action = await dispatch(
      reqToSetDefaultInvoiceTemplate({
        data: { id: template.id },
        // The slice has already retried a contended default quietly, so anything that
        // reaches here is worth a word — and it reads as "try again" rather than a
        // fault, because nothing is broken and nothing was half-done.
        onFailure: (failure) =>
          notify(templateErrorMessage(failure, "Couldn't make that the default template."), { type: "error" }),
      }),
    );
    if (reqToSetDefaultInvoiceTemplate.fulfilled.match(action)) {
      notify(`${template.name} is now your default template.`, { type: "success" });
    }
  };

  const afterSave = (saved: InvoiceTemplate) => {
    // A brand-new template may have become the default on the server (the first one
    // always does), and deleting the default promotes another, so the list is re-read
    // rather than guessed at.
    dispatch(reqToGetInvoiceTemplates({ data: null }));
    // Editing stays open on a new template so its logo can be added straight away:
    // the upload needs an id, which only exists now.
    if (isNew) {
      setIsNew(false);
      setEditing(saved);
      return;
    }
    setEditing(null);
  };

  return (
    <TooltipProvider>
    <div className="space-y-6">
      {error && isLoaded && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t do that</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle>Invoice templates</CardTitle>
            <CardDescription>
              How your invoices look: your logo, three colours, the fonts and which blocks are printed. A template
              never changes what an invoice says. You can keep up to {cap}, and one of them is your default.
            </CardDescription>
          </div>
          {canManage &&
            (atLimit ? (
              // Disabled rather than hidden, with the reason on hover: a button that
              // vanishes at the limit leaves people looking for it.
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* A disabled button fires no events, so the span carries the hover. */}
                  <span tabIndex={0}>
                    <Button disabled className="pointer-events-none">
                      <Plus className="size-4" aria-hidden /> New template
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  You have all {cap} templates. Delete one you no longer use to make another.
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                onClick={() => {
                  setIsNew(true);
                  setEditing(null);
                }}
              >
                <Plus className="size-4" aria-hidden /> New template
              </Button>
            ))}
        </CardHeader>

        <CardContent>
          {!isLoaded && isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-2/3" />
            </div>
          ) : templates.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-muted-foreground">
                You have no templates yet, so your invoices use the built-in look: black headings, grey labels and
                plain Helvetica.
              </p>
              {canManage && (
                <Button
                  className="mt-4"
                  onClick={() => {
                    setIsNew(true);
                    setEditing(null);
                  }}
                >
                  <Plus className="size-4" aria-hidden /> Make your first template
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Logo</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-28">Colours</TableHead>
                  <TableHead className="hidden sm:table-cell">Font</TableHead>
                  <TableHead className="w-px text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((template) => (
                  <TableRow key={template.id}>
                    <TableCell>
                      {template.hasLogo ? (
                        <TemplateLogoThumb templateId={template.id} version={template.updatedAt} name={template.name} />
                      ) : (
                        <div className="grid size-10 place-items-center rounded border border-border bg-muted/40">
                          <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{template.name}</span>
                        {template.isDefault && <Badge variant="secondary">Default</Badge>}
                      </div>
                      {!template.design.showHsnColumn && (
                        <p className="mt-0.5 text-xs text-muted-foreground">No HSN/SAC column</p>
                      )}
                    </TableCell>
                    <TableCell>
                      {/* The tenant's own colours, printed on their invoices, so these
                          show the exact values rather than a theme token. */}
                      <div className="flex items-center gap-1">
                        {[
                          { hex: template.design.accentColor, label: "Accent" },
                          { hex: template.design.mutedColor, label: "Secondary text" },
                          { hex: template.design.lineColor, label: "Rules" },
                        ].map((swatch) => (
                          <Tooltip key={swatch.label}>
                            <TooltipTrigger asChild>
                              <span
                                className="size-5 rounded border border-border"
                                style={{ backgroundColor: swatch.hex }}
                                aria-label={`${swatch.label}: ${swatch.hex}`}
                              />
                            </TooltipTrigger>
                            <TooltipContent>
                              {swatch.label}: {swatch.hex}
                            </TooltipContent>
                          </Tooltip>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                      {(TEMPLATE_FONT_LABEL[template.design.headingFont] ?? template.design.headingFont).split(" — ")[0]}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {canManage && !template.isDefault && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setDefault(template)}
                                disabled={isActing}
                                aria-label={`Make ${template.name} the default`}
                              >
                                <Star className="size-4" aria-hidden />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Make this the default</TooltipContent>
                          </Tooltip>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setIsNew(false);
                            setEditing(template);
                          }}
                          aria-label={`${canManage ? "Edit" : "View"} ${template.name}`}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setRemoving(template)}
                            aria-label={`Delete ${template.name}`}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <TemplateFormDialog
        open={isNew || !!editing}
        template={editing}
        canManage={canManage}
        onClose={() => {
          setIsNew(false);
          setEditing(null);
        }}
        onSaved={afterSave}
      />

      <TemplateDeleteDialog
        template={removing}
        templates={templates}
        onClose={() => setRemoving(null)}
        onDeleted={() => {
          setRemoving(null);
          dispatch(reqToGetInvoiceTemplates({ data: null }));
        }}
      />
    </div>
    </TooltipProvider>
  );
}
