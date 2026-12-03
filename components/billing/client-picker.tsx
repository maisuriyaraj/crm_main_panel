"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronsUpDown, Loader2, Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { notify } from "@/lib/commonFunctions";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  reqToCreateClient,
  reqToGetClients,
} from "@/lib/store/slices/billingClientsSlice";
import {
  mapClientApiErrorsToForm,
  mapClientFormToApi,
  type ClientFormValues,
} from "@/lib/clients/mappers";
import {
  CLIENT_ERROR,
  PAYMENT_TERMS_SHORT,
  clientErrorCodeOf,
  clientErrorMatchedOn,
  clientErrorMessage,
  clientErrorTargetOf,
  type BillingClient,
} from "@/lib/clients/types";
import { ClientDuplicateDialog } from "@/components/billing/client-duplicate-dialog";
import { ClientFormDialog, type ClientFormServerError } from "@/components/billing/client-form-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

// BI-C1: the client on an invoice. A searchable dropdown reading "Arjun Mehta —
// Tata Digital" (the contact, then the company), with "+ New client" inside it
// so somebody taking a first order does not have to leave the invoice.
//
// Both halves are the clients feature's, not this one's: the list is the same
// `GET /app/billing/clients` its own screen pages through, and the quick-create
// opens its `ClientFormDialog` with the same duplicate warning. No second client
// search and no second client form were built — which is also why the API has no
// invoice-specific client route.
//
// Only **active** clients are offered. An inactive client is refused a new
// invoice by the API, and its old invoices are untouched either way.
const SEARCH_DEBOUNCE_MS = 300;
const OPTIONS_PER_PAGE = 50;

// "Arjun Mehta — Tata Digital", or just the company when there is no contact.
export const clientOptionLabel = (client: Pick<BillingClient, "companyName" | "contactPerson">): string =>
  client.contactPerson ? `${client.contactPerson} — ${client.companyName}` : client.companyName;

export function ClientPicker({
  value,
  onSelect,
  // The client already on the invoice, so a saved invoice shows its client's
  // name before the options have loaded — and keeps showing it even if that
  // client has since been made inactive and so is not in the list.
  selectedClient,
  disabled = false,
  error,
}: {
  value: string | null;
  onSelect: (client: BillingClient) => void;
  selectedClient?: { id: string; companyName: string; contactPerson?: string | null } | null;
  disabled?: boolean;
  error?: string;
}) {
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const canAddClient = can("clients.manage");
  const { clients, isLoading, currency } = useAppSelector((state) => state.billingClients);

  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [serverErrors, setServerErrors] = useState<ClientFormServerError[]>([]);
  const [duplicate, setDuplicate] = useState<{ client: ReturnType<typeof clientErrorTargetOf>; matchedOn: string[] } | null>(null);

  // The search runs on the server, the same way the clients screen's does, so a
  // tenant with 2,000 clients is not asked to download all of them.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!open) return;
    dispatch(reqToGetClients({ data: { status: "active", search: search.trim() || undefined, per_page: OPTIONS_PER_PAGE } }));
  }, [dispatch, open, search]);

  const current = useMemo(
    () => clients.find((client) => client.id === value) ?? null,
    [clients, value],
  );

  const label = current
    ? clientOptionLabel(current)
    : selectedClient
      ? clientOptionLabel({ companyName: selectedClient.companyName, contactPerson: selectedClient.contactPerson ?? null })
      : "Choose a client";

  // The quick-create. Resolves false when the server refused, so the dialog
  // stays open with its field errors and nothing typed is lost — the same
  // contract the clients screen's own form has.
  const handleCreate = (values: ClientFormValues): Promise<boolean> =>
    new Promise((resolve) => {
      setServerErrors([]);
      dispatch(
        reqToCreateClient({
          data: mapClientFormToApi(values),
          onSuccess: (created) => {
            notify(`${created.companyName} added`, { type: "success" });
            // Picked straight away: adding a client from here is only ever a
            // step towards putting them on this invoice.
            onSelect(created as unknown as BillingClient);
            setFormOpen(false);
            setOpen(false);
            resolve(true);
          },
          onFailure: (failure: any) => {
            if (clientErrorCodeOf(failure) === CLIENT_ERROR.alreadyExists) {
              setDuplicate({ client: clientErrorTargetOf(failure), matchedOn: clientErrorMatchedOn(failure) });
              resolve(false);
              return;
            }
            const fieldErrors = mapClientApiErrorsToForm(failure?.response?.data?.errors);
            if (fieldErrors.length) setServerErrors(fieldErrors);
            else notify(clientErrorMessage(failure, "Couldn't add that client"), { type: "error" });
            resolve(false);
          },
        }),
      );
    });

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn(
              "w-full justify-between font-normal",
              !value && "text-muted-foreground",
              error && "border-destructive",
            )}
          >
            <span className="min-w-0 truncate">{label}</span>
            {isLoading && open ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
            ) : (
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start">
          {/* The server already filtered, so cmdk must not filter again: it
              would hide rows that match on an email or a phone number, which
              the server searched and the label does not show. */}
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search company, contact, email or phone..."
              value={searchInput}
              onValueChange={setSearchInput}
            />
            <CommandList>
              <CommandEmpty>
                {isLoading ? "Looking..." : "No active clients match that."}
              </CommandEmpty>
              <CommandGroup>
                {clients.map((client) => (
                  <CommandItem
                    key={client.id}
                    value={client.id}
                    onSelect={() => {
                      onSelect(client);
                      setOpen(false);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{clientOptionLabel(client)}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {PAYMENT_TERMS_SHORT[client.paymentTerms]}
                        {client.gstin ? ` · ${client.gstin}` : ""}
                        {client.email ? ` · ${client.email}` : ""}
                      </p>
                    </div>
                    {client.id === value && <Check className="size-4 shrink-0" aria-hidden />}
                  </CommandItem>
                ))}
              </CommandGroup>

              {canAddClient && (
                <CommandGroup>
                  <CommandItem
                    value="__new__"
                    onSelect={() => {
                      setServerErrors([]);
                      setFormOpen(true);
                    }}
                  >
                    <Plus className="size-4" aria-hidden />
                    New client
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}

      <ClientFormDialog
        mode="create"
        currency={currency}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSubmit={handleCreate}
        serverErrors={serverErrors}
      />

      <ClientDuplicateDialog
        client={duplicate?.client ?? null}
        matchedOn={duplicate?.matchedOn ?? []}
        open={!!duplicate}
        onOpenChange={(next) => !next && setDuplicate(null)}
        onOpenClient={(clientId) => {
          // Already a client: pick them rather than opening their page, because
          // the point of being here was to put somebody on this invoice.
          const existing = clients.find((client) => client.id === clientId);
          setDuplicate(null);
          setFormOpen(false);
          if (existing) {
            onSelect(existing);
            setOpen(false);
          } else {
            // Not in the loaded page — search for them by name so they can be
            // picked, instead of silently doing nothing.
            setSearchInput(duplicate?.client?.companyName ?? "");
            setOpen(true);
          }
        }}
      />
    </>
  );
}
