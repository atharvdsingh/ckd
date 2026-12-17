import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Shadcn skeleton placeholder for asynchronous loading views.
 */
function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-primary/10 dark:bg-primary/15",
        className
      )}
      {...props}
    />
  );
}

export { Skeleton };
