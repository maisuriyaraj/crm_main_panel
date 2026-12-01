"use client";

import { Globe, MessageCircle } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Where a click on the ad goes (AD-CR4): a web page **or** a WhatsApp chat,
// never both.
//
// It is a toggle rather than two boxes because the API enforces exactly one:
// sending both is refused, and setting one clears the other. Two boxes side by
// side would invite a person to fill in both and then be told off for it, so
// only the chosen side is ever shown and only that side is ever sent.
export function AdCreativeDestinationFields({
  kind,
  onKindChange,
  url,
  onUrlChange,
  whatsapp,
  onWhatsappChange,
  idPrefix,
  disabled = false,
}: {
  kind: "url" | "whatsapp";
  onKindChange: (kind: "url" | "whatsapp") => void;
  url: string;
  onUrlChange: (value: string) => void;
  whatsapp: string;
  onWhatsappChange: (value: string) => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  const options: { value: "url" | "whatsapp"; label: string; icon: typeof Globe }[] = [
    { value: "url", label: "A web page", icon: Globe },
    { value: "whatsapp", label: "A WhatsApp chat", icon: MessageCircle },
  ];

  return (
    <div className="space-y-2">
      <Label>Where should a click go?</Label>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const Icon = option.icon;
          const active = kind === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              onClick={() => onKindChange(option.value)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors disabled:opacity-50 ${
                active ? "border-primary bg-primary/5" : "hover:bg-accent"
              }`}
            >
              <Icon className="size-4" aria-hidden />
              {option.label}
            </button>
          );
        })}
      </div>

      {kind === "url" ? (
        <div className="space-y-1">
          <Input
            id={`${idPrefix}-destination-url`}
            type="url"
            inputMode="url"
            value={url}
            disabled={disabled}
            onChange={(event) => onUrlChange(event.target.value)}
            placeholder="https://example.com/offer"
          />
          <p className="text-xs text-muted-foreground">
            Must start with https — ad platforms don&apos;t accept plain http links.
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <Input
            id={`${idPrefix}-whatsapp-number`}
            type="tel"
            inputMode="tel"
            value={whatsapp}
            disabled={disabled}
            onChange={(event) => onWhatsappChange(event.target.value)}
            placeholder="+919876543210"
          />
          <p className="text-xs text-muted-foreground">Include the country code, with no spaces or dashes.</p>
        </div>
      )}
    </div>
  );
}
