"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAppError } from "@/lib/errors";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-8 pt-safe pb-safe">
      <Card className="w-full max-w-md border-rose-200 dark:border-rose-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="size-5" />
            Unable to Load Page
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertTitle>Application Error</AlertTitle>
            <AlertDescription>
              {formatAppError(
                error,
                "Something went wrong while loading this page."
              )}
            </AlertDescription>
          </Alert>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={reset}>
              Retry
            </Button>
            <Button onClick={() => window.location.reload()}>
              <RotateCcw className="size-4" />
              Reload Page
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
