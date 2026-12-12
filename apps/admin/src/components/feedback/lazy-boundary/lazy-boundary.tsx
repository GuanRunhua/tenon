import { Component, Suspense } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

type LazyBoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
  onRetry?: () => void;
  resetKey?: string | number;
  variant?: "panel" | "inline";
  className?: string;
};

type ErrorBoundaryProps = {
  resetKey?: string | number;
  onRetry?: () => void;
  variant: "panel" | "inline";
  className?: string;
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  attempt: number;
  lastResetKey: string | number | undefined;
};

// Isolates lazy chunk load failures inside the lazy slot so the enclosing layout and unsaved forms
// stay mounted, offering both an in-place retry and a full-page reload for stale deployment URLs.
class LazyErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    attempt: 0,
    lastResetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey === state.lastResetKey) {
      return null;
    }
    if (!state.hasError) {
      return { lastResetKey: props.resetKey };
    }
    return {
      hasError: false,
      attempt: state.attempt + 1,
      lastResetKey: props.resetKey,
    };
  }

  // Clear the rejected module promise once the boundary commits, so Retry or a later reopen fetches
  // fresh without causing duplicate fetches while React handles the initial rejection.
  override componentDidCatch() {
    this.props.onRetry?.();
  }

  handleRetry = () => {
    this.props.onRetry?.();
    this.setState((current) => ({ hasError: false, attempt: current.attempt + 1 }));
  };

  override render() {
    if (this.state.hasError) {
      return (
        <LazyErrorFallback
          variant={this.props.variant}
          className={this.props.className}
          onRetry={this.handleRetry}
        />
      );
    }
    return (
      <span className="contents" key={this.state.attempt}>
        {this.props.children}
      </span>
    );
  }
}

function LazyErrorFallback({
  variant,
  className,
  onRetry,
}: {
  variant: "panel" | "inline";
  className?: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["common"]);
  if (variant === "inline") {
    return (
      <div
        role="alert"
        data-lazy-error=""
        className={cn(
          "flex min-h-(--form-control-height) flex-wrap items-center justify-between gap-2 rounded-lg border border-tn-error-border bg-tn-error-surface px-3 py-1.5 text-xs text-tn-error-fg",
          className,
        )}
      >
        <span>{t("errors.generic")}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button type="button" variant="outline" size="xs" onClick={onRetry}>
            {t("navigation.retry")}
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => window.location.reload()}>
            {t("navigation.reload")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div
      role="alert"
      data-lazy-error=""
      className={cn(
        "flex flex-col items-start gap-3 rounded-xl border border-tn-error-border bg-tn-error-surface p-4 text-sm text-tn-error-fg",
        className,
      )}
    >
      <p>{t("errors.generic")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t("navigation.retry")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => window.location.reload()}>
          {t("navigation.reload")}
        </Button>
      </div>
    </div>
  );
}

export function LazyBoundary({
  fallback,
  children,
  onRetry,
  resetKey,
  variant = "panel",
  className,
}: LazyBoundaryProps) {
  return (
    <LazyErrorBoundary
      resetKey={resetKey}
      onRetry={onRetry}
      variant={variant}
      className={className}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </LazyErrorBoundary>
  );
}
