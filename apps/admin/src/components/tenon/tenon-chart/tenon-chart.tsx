import { RiBarChartBoxLine } from "@remixicon/react";
import { Chart } from "@tanstack/charts/react";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import type { MoneyValueType } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import {
  formatDateValue,
  formatMoneyValue,
  formatNumberValue,
} from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";

import { ChartSkeleton } from "./components/chart-skeleton/chart-skeleton.tsx";
import {
  buildAreaDefinition,
  buildBarDefinition,
  buildDonutDefinition,
  buildLineDefinition,
  getSeriesColors,
} from "./utils/chart-definition.util.ts";
import type {
  ChartDatum,
  ChartFormatters,
  TenonChartSeries,
  TenonChartType,
} from "./utils/chart-definition.util.ts";

// TenonValue's number and money; a percent is a number with `format: { style: "percent" }`.
export type TenonChartValueType =
  | "number"
  | { type: "number"; format?: Intl.NumberFormatOptions }
  | (Omit<MoneyValueType<never>, "currency"> & { currency: string });

type TenonChartProps<Row extends { series: string }> = {
  type: TenonChartType;
  // Long-format rows: each names its series key in `series`.
  data: readonly Row[];
  // The date field of a line or area chart, or the category field of a bar chart. Category names
  // maintained in the database are localized text, so the page passes them as `labels`.
  x?: { field: keyof Row & string; labels?: Readonly<Record<string, string>> };
  // The value field.
  y: keyof Row & string;
  // Declared order is the legend, tooltip and colour order; rows of other series are not drawn.
  series: readonly TenonChartSeries[];
  // Bars stack instead of standing side by side.
  stacked?: boolean;
  valueType?: TenonChartValueType;
  height?: number;
  ariaLabel: string;
  loading?: boolean;
  // Overrides TenonConfigProvider's `components.chart.loadingDelayMs`.
  loadingDelayMs?: number;
  // Any truthy error shows the error state, with Retry when `onRetry` is given.
  error?: unknown;
  onRetry?: () => void;
  // Values shown beside legend entries by series key, for colours below 3:1 or exact figures.
  legendValues?: Readonly<Record<string, ReactNode>>;
  // Content centred in a donut, such as its total.
  center?: ReactNode;
};

// Dates are UTC days, matching the UTC time axis.
const DATE_LABEL = {
  type: "date",
  timeZone: "UTC",
  format: { year: undefined, month: "short", day: "numeric" },
} as const;

function readField(row: object, field: string): unknown {
  return Object.hasOwn(row, field) ? Reflect.get(row, field) : undefined;
}

function toDate(value: unknown) {
  const date =
    value instanceof Date || typeof value === "string" || typeof value === "number"
      ? new Date(value)
      : undefined;
  return date && Number.isFinite(date.getTime()) ? date : undefined;
}

// Formats a value through TenonValue's number or money formatting; `compact` shortens axis ticks.
function formatValue(
  value: number,
  language: string,
  valueType: TenonChartValueType,
  compact = false,
) {
  const notation = compact ? ({ notation: "compact" } as const) : {};
  if (valueType === "number" || valueType.type === "number") {
    const format = valueType === "number" ? undefined : valueType.format;
    return formatNumberValue(value, language, { ...format, ...notation }) ?? String(value);
  }
  return (
    formatMoneyValue(value, language, {
      ...valueType,
      format: { ...valueType.format, ...notation },
    }) ?? String(value)
  );
}

// A configuration-driven chart (line, area, bar or donut) on TanStack Charts. Series colours come
// from their tone or the categorical palette by declaration; Tenon draws the legend, the states and
// the delayed type-shaped skeleton, and Escape dismisses the tooltip.
export function TenonChart<Row extends { series: string }>({
  type,
  data,
  x,
  y,
  series,
  stacked = false,
  valueType = "number",
  height = 240,
  ariaLabel,
  loading = false,
  loadingDelayMs,
  error,
  onRetry,
  legendValues,
  center,
}: TenonChartProps<Row>) {
  const { t, i18n } = useTranslation(["common"]);
  const config = useTenonConfig();
  const [isTooltipDismissed, setIsTooltipDismissed] = useState(false);
  // The global scalar contract also validates the local override; undefined inherits, zero stays.
  const delay =
    tenonConfigSchema.shape.components.shape.chart.shape.loadingDelayMs
      .optional()
      .parse(loadingDelayMs) ?? config.components.chart.loadingDelayMs;
  const language = i18n.language;
  const isTime = type === "line" || type === "area";

  const rows = useMemo(() => {
    const labels = new Map(series.map((item) => [item.key, item.label]));
    return data.flatMap((row, index): ChartDatum[] => {
      const label = labels.get(row.series);
      const rawValue = readField(row, y);
      // A missing value on a date axis stays as null, so its line or area breaks there.
      const value = rawValue === null || rawValue === undefined ? null : Number(rawValue);
      const isReadable = value === null ? isTime : Number.isFinite(value);
      const rawX = x ? readField(row, x.field) : row.series;
      const xValue = isTime ? toDate(rawX) : String(rawX);
      // Rows of undeclared series and unreadable values are not drawn.
      if (label === undefined || !isReadable || xValue === undefined) {
        return [];
      }
      return [{ id: String(index), x: xValue, y: value, series: row.series, label }];
    });
  }, [data, series, x, y, isTime]);

  // Each preset renders its own Chart, so the definition keeps its concrete type.
  const chart = useMemo(() => {
    if (!rows.length) {
      return undefined;
    }
    const formatters: ChartFormatters = {
      formatX: (value) => {
        if (value instanceof Date) {
          return formatDateValue(value, language, DATE_LABEL)?.text ?? value.toISOString();
        }
        const key = String(value);
        return x?.labels?.[key] ?? key;
      },
      formatY: (value) => formatValue(value, language, valueType),
      formatTick: (value) => formatValue(value, language, valueType, true),
    };
    const common = { height, initialWidth: 480, ariaLabel };
    switch (type) {
      case "line":
        return <Chart definition={buildLineDefinition(rows, series, formatters)} {...common} />;
      case "area":
        return <Chart definition={buildAreaDefinition(rows, series, formatters)} {...common} />;
      case "bar":
        return (
          <Chart definition={buildBarDefinition(rows, series, formatters, stacked)} {...common} />
        );
      default:
        return <Chart definition={buildDonutDefinition(rows, series, formatters)} {...common} />;
    }
  }, [rows, type, series, x, valueType, stacked, language, height, ariaLabel]);

  if (loading) {
    return (
      <div aria-busy="true" className="min-w-0" style={{ height }}>
        <Loading
          delay={delay}
          indicator={<ChartSkeleton type={type} height={height} />}
          className="flex"
        />
      </div>
    );
  }
  const hasError = Boolean(error);
  if (hasError || !chart) {
    return (
      <div className="grid min-w-0 place-items-center" style={{ minHeight: height }}>
        <Empty size="compact">
          <EmptyHeader>
            <EmptyMedia>
              {hasError ? (
                <STATUS_ICONS.error.line aria-hidden="true" />
              ) : (
                <RiBarChartBoxLine aria-hidden="true" />
              )}
            </EmptyMedia>
            <EmptyTitle>{t(hasError ? "common:chart.error" : "common:chart.empty")}</EmptyTitle>
            <EmptyDescription>
              {t(hasError ? "common:chart.errorDescription" : "common:chart.emptyDescription")}
            </EmptyDescription>
          </EmptyHeader>
          {hasError && onRetry && (
            <EmptyContent>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {t("common:chart.retry")}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      </div>
    );
  }
  const colors = getSeriesColors(series);
  return (
    // Delegates key and pointer events bubbling from the chart image, which carries the name.
    <div
      role="presentation"
      className="tenon-chart min-w-0 text-xs text-foreground"
      data-tooltip-dismissed={isTooltipDismissed || undefined}
      // Escape hides the tooltip; moving the pointer or the keyboard focus brings it back.
      onKeyDown={(event) => setIsTooltipDismissed(event.key === "Escape")}
      onPointerMove={() => setIsTooltipDismissed(false)}
      onFocus={() => setIsTooltipDismissed(false)}
    >
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
          {series.map((item) => (
            <li key={item.key} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-[3px] forced-color-adjust-none"
                style={{ backgroundColor: colors.get(item.key) }}
              />
              {item.label}
              {legendValues?.[item.key] !== undefined && (
                <span className="font-medium text-foreground tabular-nums">
                  {legendValues[item.key]}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {center === undefined ? (
        chart
      ) : (
        <div className="relative">
          {chart}
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            {center}
          </div>
        </div>
      )}
    </div>
  );
}
