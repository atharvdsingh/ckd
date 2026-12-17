"use client";

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export interface StepDefinition {
  id: number;
  title: string;
}

/**
 * Shared numbered step indicator + monochrome shadcn Progress bar.
 */
export function StepProgressHeader({
  steps,
  currentStep,
  onSelectStep,
}: {
  steps: readonly StepDefinition[];
  currentStep: number;
  onSelectStep?: (stepId: number) => void;
}) {
  const total = steps.length;
  const pct = total > 0 ? Math.round((currentStep / total) * 100) : 0;
  const activeStep = steps.find((s) => s.id === currentStep) ?? steps[0];

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-secondary/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-foreground">
          {currentStep}. {activeStep?.title}
        </div>
        <Badge variant="outline" className="text-[10px]">
          {currentStep} / {total}
        </Badge>
      </div>

      <Progress value={pct} className="h-1.5" />

      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      >
        {steps.map((step) => {
          const isDone = step.id < currentStep;
          const isCurrent = step.id === currentStep;
          const canClick = Boolean(onSelectStep && step.id <= currentStep);
          return (
            <button
              key={step.id}
              type="button"
              disabled={!canClick}
              onClick={() => canClick && onSelectStep?.(step.id)}
              className={cn(
                "flex min-h-[36px] items-center justify-center gap-1 rounded-lg border px-1.5 text-[11px] font-semibold transition-colors",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground"
                  : isDone
                    ? "border-border bg-secondary text-foreground hover:bg-accent"
                    : "border-border bg-card text-muted-foreground opacity-65"
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full text-[10px]",
                  isCurrent
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : isDone
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                )}
              >
                {isDone ? <Check className="size-2.5 stroke-[3]" /> : step.id}
              </span>
              <span className="truncate">{step.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
