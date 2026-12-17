"use client";

import { createContext, useContext, type ReactNode } from "react";
import { ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "@/lib/utils";

export type ChartConfig = Record<
  string,
  {
    label: string;
    color: string;
  }
>;

const ChartConfigContext = createContext<ChartConfig>({});

export function ChartContainer({
  config,
  className,
  children,
}: {
  config: ChartConfig;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ChartConfigContext.Provider value={config}>
      <div className={cn("w-full text-xs", className)}>
        <ResponsiveContainer width="100%" height="100%">
          {children as React.ReactElement}
        </ResponsiveContainer>
      </div>
    </ChartConfigContext.Provider>
  );
}

export const ChartTooltip = Tooltip;

interface TooltipPayloadItem {
  name?: string;
  dataKey?: string | number;
  value?: number | string | null;
  color?: string;
}

export function ChartTooltipContent({
  active,
  payload,
  label,
  unitSuffix = "",
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  unitSuffix?: string;
}) {
  const config = useContext(ChartConfigContext);

  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-md">
      {label && (
        <div className="mb-1 font-bold text-foreground">{label}</div>
      )}
      <div className="flex flex-col gap-1">
        {payload.map((entry, index) => {
          const key = String(entry.dataKey ?? entry.name ?? index);
          const itemConfig = config[key];
          const displayName = itemConfig?.label ?? entry.name ?? key;
          const dotColor = itemConfig?.color ?? entry.color ?? "var(--chart-1)";
          return (
            <div key={key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                {displayName}
              </span>
              <span className="font-mono font-semibold text-foreground">
                {entry.value ?? "-"}
                {entry.value !== null && entry.value !== undefined
                  ? unitSuffix
                  : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
