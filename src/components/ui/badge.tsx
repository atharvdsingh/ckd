import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive:
          "border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-900/80 dark:bg-rose-950/60 dark:text-rose-200",
        success:
          "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-900/80 dark:bg-emerald-950/60 dark:text-emerald-200",
        warning:
          "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900/80 dark:bg-amber-950/60 dark:text-amber-200",
        info: "border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-900/80 dark:bg-sky-950/60 dark:text-sky-200",
        outline: "border-border text-foreground bg-card",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
