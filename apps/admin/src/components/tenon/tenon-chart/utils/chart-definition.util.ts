import { areaY, barY, defineChart, dot, group, lineY, stack, whenFocused } from "@tanstack/charts";
import type { ChartPoint, ChartTooltipContentContext } from "@tanstack/charts";
import { pie, polar, radialArc } from "@tanstack/charts/polar";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { scaleUtc } from "d3-scale";

import type { StatusRole } from "#/lib/theme/theme.constants.ts";

export type TenonChartType = "line" | "area" | "bar" | "donut";
// The tones a series can take: TenonValue's, except Info.
export type TenonChartTone = Exclude<StatusRole, "info"> | "neutral";
export type TenonChartSeries = { key: string; label: string; tone?: TenonChartTone };
// One plotted value: a date (line, area) or a category key (bar), its number and its series label.
// A null value is a missing observation, which breaks a line or an area.
export type ChartDatum = {
  id: string;
  x: Date | string;
  y: number | null;
  series: string;
  label: string;
};

// TenonValue's tones take their role colours; neutral reads as Quiet Grey.
const TONE_COLORS = {
  neutral: "var(--muted-foreground)",
  success: "var(--tn-success-solid)",
  warning: "var(--tn-warning-solid)",
  error: "var(--tn-error-solid)",
} as const satisfies Record<TenonChartTone, string>;
const CATEGORICAL_SLOTS = 5;

// A series keeps its colour by declaration, never by the data present: toned series take their
// role colour and the others take `--chart-1…5` in declared order.
export function getSeriesColors(series: readonly TenonChartSeries[]) {
  let slot = 0;
  return new Map(
    series.map((item) => {
      if (item.tone) {
        return [item.key, TONE_COLORS[item.tone]];
      }
      const color = `var(--chart-${(slot % CATEGORICAL_SLOTS) + 1})`;
      slot += 1;
      return [item.key, color];
    }),
  );
}

export type ChartFormatters = {
  // A tooltip heading and an axis tick for an x value.
  formatX: (value: unknown) => string;
  // A tooltip value.
  formatY: (value: number) => string;
  // A compact y-axis tick.
  formatTick: (value: number) => string;
};

// Identity stays on the key: localized labels can change or be shared by distinct series.
function getColorScale(series: readonly TenonChartSeries[]) {
  const colors = getSeriesColors(series);
  return {
    domain: series.map((item) => item.key),
    range: series.map((item) => colors.get(item.key) ?? ""),
  };
}

// Grouped tooltip rows follow the declared series order, headed by the formatted x value.
function getCartesianTooltip({ formatX, formatY }: ChartFormatters) {
  return {
    use: tooltip,
    sort: "color-domain",
    // Keep the library's single/grouped presentation while projecting names only for display.
    content: (points: readonly ChartPoint<ChartDatum>[], context: ChartTooltipContentContext) => {
      const first = points[0];
      if (!first) {
        return { rows: [] };
      }
      if (points.length === 1) {
        return {
          title: first.datum.label,
          color: first.color,
          rows: [
            { label: context.xLabel, value: formatX(first.xValue) },
            { label: context.yLabel, value: formatY(Number(first.yValue)) },
          ],
        };
      }
      return {
        title: formatX(first.xValue),
        rows: points.map((point) => ({
          label: point.datum.label,
          value: formatY(Number(point.yValue)),
          color: point.color,
          active: point === context.primaryPoint,
        })),
      };
    },
  } as const;
}

function getValueScale({ formatTick }: ChartFormatters) {
  return { scale: scaleLinear, nice: true, grid: true, axis: { ticks: { format: formatTick } } };
}

// Dates sit on a UTC time axis, so a missing day leaves a gap instead of closing up.
function getTimeScale({ formatX }: ChartFormatters) {
  return { scale: scaleUtc, axis: { ticks: { format: formatX } } };
}

// Lines per series; every series is circled at the focused date.
export function buildLineDefinition(
  data: readonly ChartDatum[],
  series: readonly TenonChartSeries[],
  formatters: ChartFormatters,
) {
  return defineChart({
    marks: [
      lineY(data, { x: "x", y: "y", z: "series" }),
      whenFocused(
        dot(data, { x: "x", y: "y", z: "series", r: 4, stroke: "var(--card)", strokeWidth: 2 }),
        { match: "x" },
      ),
    ],
    scales: { x: getTimeScale(formatters), y: getValueScale(formatters) },
    color: getColorScale(series),
    focus: "group-x",
    tooltip: getCartesianTooltip(formatters),
  });
}

// Areas stacked in declared order.
export function buildAreaDefinition(
  data: readonly ChartDatum[],
  series: readonly TenonChartSeries[],
  formatters: ChartFormatters,
) {
  const order = series.map((item) => item.key);
  return defineChart({
    marks: [
      areaY(data, { x: "x", y: "y", color: "series", layout: stack({ order }), fillOpacity: 0.85 }),
    ],
    scales: { x: getTimeScale(formatters), y: getValueScale(formatters) },
    color: getColorScale(series),
    focus: "group-x",
    tooltip: getCartesianTooltip(formatters),
  });
}

// Bars per category, side by side or stacked in declared order.
export function buildBarDefinition(
  data: readonly ChartDatum[],
  series: readonly TenonChartSeries[],
  formatters: ChartFormatters,
  stacked: boolean,
) {
  const order = series.map((item) => item.key);
  return defineChart({
    marks: [
      barY(data, {
        x: "x",
        y: "y",
        color: "series",
        layout: stacked ? stack({ order }) : group(),
        radius: 4,
        inset: 1,
      }),
    ],
    scales: {
      x: {
        scale: () => scaleBand().padding(0.24),
        axis: { ticks: { format: formatters.formatX } },
      },
      y: getValueScale(formatters),
    },
    color: getColorScale(series),
    focus: "group-x",
    tooltip: getCartesianTooltip(formatters),
  });
}

// One ring of slices; the hole leaves room for a centred total.
export function buildDonutDefinition(
  data: readonly ChartDatum[],
  series: readonly TenonChartSeries[],
  { formatY }: ChartFormatters,
) {
  const slices = pie(data, { value: "y" });
  return defineChart({
    marks: [
      polar({
        inset: 8,
        radiusRatio: 0.9,
        marks: [
          radialArc(slices, {
            innerRadius: ({ radius }: { radius: number }) => radius * 0.66,
            cornerRadius: 3,
            color: "series",
            key: "series",
          }),
        ],
        scales: { angle: null, radius: null },
      }),
    ],
    scales: { x: null, y: null },
    color: getColorScale(series),
    tooltip: {
      use: tooltip,
      content: (points: readonly ChartPoint<ChartDatum>[], context: ChartTooltipContentContext) => {
        const first = points[0];
        return {
          title: first?.datum.label,
          color: first?.color,
          rows: first ? [{ label: context.yLabel, value: formatY(first.datum.y ?? 0) }] : [],
        };
      },
    },
  });
}
