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
 * Shared numbered step indicator + shadcn Progress bar for multi-step forms and drawers.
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
    <div className="space-y-2.5 rounded-2xl border border-border bg-secondary/45 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-foreground">
          {currentStep}. {activeStep?.title}
        </div>
        <Badge variant="default" className="text-[10px]">
          Step {currentStep} of {total}
        </Badge>
      </div>

      <Progress value={pct} className="h-2" />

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
                "flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-bold transition-all",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : isDone
                    ? "border-teal-300 bg-teal-100/80 text-teal-900 hover:bg-teal-200/70 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
                    : "border-border bg-card/70 text-muted-foreground opacity-75"
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full text-[10px]",
                  isCurrent
                    ? "bg-white/20 text-white"
                    : isDone
                      ? "bg-teal-600 text-white"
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
