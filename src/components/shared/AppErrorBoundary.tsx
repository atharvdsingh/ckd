"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAppError } from "@/lib/errors";

interface Props {
  children: ReactNode;
  title?: string;
}

interface State {
  error: Error | null;
}

/**
 * React error boundary so rendering or storage failures fail gracefully with recovery controls.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AppErrorBoundary caught error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-[260px] items-center justify-center p-4">
          <Card className="w-full max-w-md border-rose-200 dark:border-rose-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="size-5" />
                {this.props.title ?? "Something went wrong"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertTitle>Display Error</AlertTitle>
                <AlertDescription>
                  {formatAppError(
                    this.state.error,
                    "An unexpected UI error occurred. Your saved logs are intact."
                  )}
                </AlertDescription>
              </Alert>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={() => this.setState({ error: null })}
                >
                  Try Again
                </Button>
                <Button onClick={() => window.location.reload()}>
                  <RotateCcw className="size-4" />
                  Reload App
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
