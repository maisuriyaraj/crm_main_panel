import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// A grid rather than an absolutely-placed icon: the icon takes a column of its
// own and the text takes the rest, so the two line up whether the alert has a
// title above its description or only the description. The old absolute icon
// was positioned for the title case, which left a description-only alert with
// its icon sitting low and its text riding high.
const alertVariants = cva(
  [
    "relative grid w-full rounded-lg border px-4 py-3 text-sm",
    // No icon: one column, and the text starts at the edge.
    "grid-cols-1 gap-y-1",
    // With one: a column for the icon and a column for the text, and every
    // text child moves into the second so the lines stack against each other
    // rather than wrapping back under the icon.
    "has-[>svg]:grid-cols-[1rem_1fr] has-[>svg]:gap-x-3 has-[>svg]:[&>*:not(svg)]:col-start-2",
    // Nudged down to sit on the first line of text rather than above it.
    "[&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-foreground",
  ],
  {
    variants: {
      variant: {
        default: "bg-background text-foreground",
        destructive:
          "border-destructive/50 text-destructive dark:border-destructive [&>svg]:text-destructive",
        warning: "border-warning/60 bg-warning/10 text-foreground [&>svg]:text-warning",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h5
      ref={ref}
      className={cn("font-medium leading-none tracking-tight", className)}
      {...props}
    />
  ),
);
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("text-sm [&_p]:leading-relaxed", className)} {...props} />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };
