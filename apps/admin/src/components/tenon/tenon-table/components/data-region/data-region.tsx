import type { CSSProperties, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

type DataRegionProps = {
  isBusy: boolean;
  // A read that keeps its rows shows the delayed progress bar instead of skeletons.
  hasProgress: boolean;
  // Already checked against the table configuration's contract; undefined inherits.
  loadingDelayMs?: number;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  className?: string;
  children: ReactNode;
};

// The named focus group and loading feedback shared by every presentation of the records.
export function DataRegion({
  isBusy,
  hasProgress,
  loadingDelayMs,
  focusRef,
  label,
  className,
  children,
}: DataRegionProps) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig();
  const effectiveLoadingDelayMs = loadingDelayMs ?? config.components.table.loadingDelayMs;
  const loadingStyle: CSSProperties & { "--loading-delay": string } = {
    "--loading-delay": `${effectiveLoadingDelayMs}ms`,
  };
  return (
    <div
      ref={focusRef}
      role="group"
      tabIndex={-1}
      aria-label={label}
      aria-busy={isBusy}
      style={loadingStyle}
      className={cn(
        "relative outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className,
      )}
    >
      {hasProgress && (
        <div
          data-slot="table-progress"
          className="pointer-events-none absolute inset-x-0 top-0 z-40 h-0.5 overflow-hidden"
          aria-hidden="true"
        >
          <Loading
            delay={effectiveLoadingDelayMs}
            silent
            className="block h-full"
            indicator={
              <span className="block h-full w-1/3 animate-tn-navigation-progress bg-primary motion-reduce:w-full motion-reduce:animate-none" />
            }
          />
        </div>
      )}
      {children}
      <output className="sr-only">{isBusy ? t("lists.loading") : null}</output>
    </div>
  );
}
