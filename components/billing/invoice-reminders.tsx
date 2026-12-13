"use client";

import { BellRing } from "lucide-react";

import type { InvoiceReminderSent } from "@/lib/invoices/types";
import { useDateFormat } from "@/hooks/useDateFormat";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// SRS 7.5 (BI-P5): which reminders have gone out for one invoice.
//
// Read-only, and drawn as nothing when none has been sent — an invoice paid on time
// looks exactly as it did before this feature existed. The schedule behind these is
// edited under Invoice settings → Reminders, because it belongs to the organization
// rather than to any one invoice.

export function InvoiceReminders({ reminders }: { reminders: InvoiceReminderSent[] }) {
  const { formatDate } = useDateFormat();

  if (reminders.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <BellRing className="size-4 text-primary" aria-hidden /> Reminders sent
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="divide-y divide-border">
          {reminders.map((reminder) => (
            <li key={reminder.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  {reminder.description || reminder.moment}
                  {reminder.channel === "sms" && <Badge variant="outline">Text message</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">Sent {formatDate(reminder.sentOn)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Each client is emailed once per moment, so nobody is chased twice for the same thing. Change when you chase
          under Invoice settings → Reminders.
        </p>
      </CardContent>
    </Card>
  );
}
