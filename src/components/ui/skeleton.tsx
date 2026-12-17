import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Minimal monochrome shadcn skeleton placeholder.
 */
function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-xl bg-muted", className)}
      {...props}
    />
  );
}

export { Skeleton };
