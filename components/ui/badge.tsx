import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  // A badge is one short label, so it never breaks across lines and never
  // shrinks below its text — in a narrow table cell it would otherwise wrap to
  // two lines and spill over the column beside it.
  "inline-flex w-fit shrink-0 items-center whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground shadow hover:bg-destructive/80",
        outline: "text-foreground",
        // For a state that needs attention but is not a failure — an invoice
        // waiting for approval, say. The same warning token the alert uses, so
        // the two read as one thing.
        warning: "border-warning/60 bg-warning/15 text-foreground",
        // A lighter form of `default`, for a state on its way to that one — an
        // invoice part paid is heading for paid. Same token at low opacity, so the
        // pair reads as two stages of one thing rather than two unrelated states.
        success: "border-primary/50 bg-primary/15 text-foreground",
        // A client has opened the invoice. Its own token rather than a reuse of
        // success or warning, because a viewed invoice is neither progress toward
        // payment nor a problem — it is a separate fact about the same row.
        viewed: "border-viewed/50 bg-viewed/15 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
