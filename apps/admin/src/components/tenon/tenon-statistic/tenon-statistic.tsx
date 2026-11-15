import { RiArrowDownLine, RiArrowUpLine, RiSubtractLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { cn } from "cn";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { ChartSparkline } from "#/components/tenon/tenon-chart/components/chart-sparkline/chart-sparkline.tsx";
import type { TenonChartValueType } from "#/components/tenon/tenon-chart/tenon-chart.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";

type TenonStatisticProps = {
  title: ReactNode;
  // What the metric counts, such as "Accounts not deleted".
  description?: ReactNode;
  icon?: RemixiconComponentType;
  value?: number | string;
  valueType?: TenonChartValueType;
  // The change against `comparison`; its sign sets the arrow.
  delta?: number;
  deltaType?: TenonChartValueType;
  // Which direction is good: the delta reads green when it moves that way and red otherwise.
  positive?: "up" | "down";
  // What the delta compares with, such as "vs last week".
  comparison?: ReactNode;
  // A sparkline from zero; `trendLabel` names its period.
  trend?: readonly number[];
  trendLabel?: ReactNode;
  loading?: boolean;
};

// The arrow and tone of a delta: its sign gives the direction and `positive` whether that is good.
function getDeltaState(delta: number, positive: "up" | "down") {
  if (delta === 0) {
    return { direction: "flat", tone: "text-muted-foreground", Icon: RiSubtractLine } as const;
  }
  const direction = delta > 0 ? "up" : "down";
  return {
    direction,
    tone: direction === positive ? "text-tn-success-fg" : "text-tn-error-fg",
    Icon: direction === "up" ? RiArrowUpLine : RiArrowDownLine,
  } as const;
}

// One metric on a card: its value formatted by TenonValue, a delta that encodes direction with an
// arrow, a sign and a colour together, and an optional sparkline. Loading keeps the title and
// reveals a skeleton after the chart loading delay; cards keep their natural height.
export function TenonStatistic({
  title,
  description,
  icon: Icon,
  value,
  valueType = "number",
  delta,
  deltaType = "number",
  positive = "up",
  comparison,
  trend,
  trendLabel,
  loading = false,
}: TenonStatisticProps) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig();
  let deltaLine: ReactNode = t("common:statistic.noComparison");
  if (delta !== undefined) {
    const state = getDeltaState(delta, positive);
    const sign = delta > 0 ? "+" : "−";
    deltaLine = (
      <>
        <span className={cn("inline-flex items-center gap-0.5 font-medium", state.tone)}>
          <state.Icon aria-hidden="true" className="size-3.5 shrink-0" />
          {state.direction === "flat" ? (
            t("common:statistic.noChange")
          ) : (
            <span>
              {sign}
              <TenonValue value={Math.abs(delta)} valueType={deltaType} />
            </span>
          )}
        </span>
        {comparison}
      </>
    );
  }
  return (
    <Card aria-busy={loading || undefined} className="min-w-0 gap-2">
      <CardHeader className="gap-0.5">
        <CardTitle className="flex min-w-0 items-center gap-1.5 text-sm font-normal text-muted-foreground">
          {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
          <span className="truncate">{title}</span>
        </CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
      </CardHeader>
      <CardContent className="grid min-w-0 gap-1">
        {loading ? (
          <Loading
            delay={config.components.chart.loadingDelayMs}
            className="grid pt-1"
            indicator={
              <>
                <span className="block h-8 w-[55%] animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
                <span className="mt-2.5 block h-4 w-[70%] animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
              </>
            }
          />
        ) : (
          <>
            <div className="text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums">
              <TenonValue value={value} valueType={valueType} />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {deltaLine}
            </div>
            {trend && (
              <>
                <div className="mt-2">
                  <ChartSparkline values={trend} />
                </div>
                {trendLabel && <div className="text-xs text-muted-foreground">{trendLabel}</div>}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
