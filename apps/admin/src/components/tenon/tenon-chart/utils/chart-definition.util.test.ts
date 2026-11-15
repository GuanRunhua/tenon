import { createChartScene } from "@tanstack/charts";
import { createChartTooltipContent, orderChartTooltipPoints } from "@tanstack/charts/tooltip/model";
import { expect, it } from "vite-plus/test";

import {
  buildAreaDefinition,
  buildBarDefinition,
  buildDonutDefinition,
  buildLineDefinition,
  getSeriesColors,
} from "./chart-definition.util.ts";
import type { ChartDatum } from "./chart-definition.util.ts";

const SERIES = [
  { key: "first", label: "相同名称" },
  { key: "second", label: "相同名称" },
];
const FORMATTERS = { formatX: String, formatY: String, formatTick: String };
const SIZE = { width: 480, height: 240 };
const ROWS: ChartDatum[] = SERIES.flatMap((item, index) =>
  [20, 21].map((day) => ({
    id: `${item.key}-${day}`,
    x: new Date(`2026-10-${day}`),
    y: day + index,
    series: item.key,
    label: item.label,
  })),
);

it("uses keys for every preset's series, colors and stack identity even when labels match", () => {
  const categories = ROWS.map((row) => ({ ...row, x: String(row.x) }));
  const scenes = [
    createChartScene(buildLineDefinition(ROWS, SERIES, FORMATTERS), SIZE),
    createChartScene(buildAreaDefinition(ROWS, SERIES, FORMATTERS), SIZE),
    createChartScene(buildBarDefinition(categories, SERIES, FORMATTERS, false), SIZE),
    createChartScene(buildBarDefinition(categories, SERIES, FORMATTERS, true), SIZE),
    createChartScene(
      buildDonutDefinition(
        ROWS.filter((row) => row.id.endsWith("20")),
        SERIES,
        FORMATTERS,
      ),
      SIZE,
    ),
  ];
  expect(scenes).toHaveLength(5);
  for (const scene of scenes) {
    expect(
      Object.fromEntries(scene.points.map((point) => [point.datum.series, point.color])),
    ).toStrictEqual({
      first: "var(--chart-1)",
      second: "var(--chart-2)",
    });
  }
});

it("keeps line identity and tooltip order while names change, displaying localized labels", () => {
  const renamed = SERIES.map((item, index) => ({ ...item, label: `名称 ${index + 1}` }));
  const renamedRows = ROWS.map((row) => ({
    ...row,
    label: renamed.find((item) => item.key === row.series)?.label ?? row.label,
  }));
  const definition = buildLineDefinition(renamedRows, renamed, FORMATTERS);
  const scene = createChartScene(definition, SIZE);
  const original = createChartScene(buildLineDefinition(ROWS, SERIES, FORMATTERS), SIZE);
  expect(scene.points.map((point) => [point.key, point.group, point.color])).toStrictEqual(
    original.points.map((point) => [point.key, point.group, point.color]),
  );
  const points = scene.points.filter(
    (point) => point.markId === "line-0" && point.datum.id.endsWith("20"),
  );
  const ordered = orderChartTooltipPoints(points.toReversed(), scene, definition.tooltip.sort);
  const content = createChartTooltipContent(ordered, scene, false, definition.tooltip);
  expect(typeof content).toBe("object");
  if (typeof content === "string") {
    throw new Error("Expected a structured tooltip");
  }
  expect(content.rows.map(({ label, value, color }) => ({ label, value, color }))).toStrictEqual([
    { label: "名称 1", value: "20", color: "var(--chart-1)" },
    { label: "名称 2", value: "21", color: "var(--chart-2)" },
  ]);
  const single = createChartTooltipContent(ordered.slice(0, 1), scene, false, definition.tooltip);
  expect(single).toStrictEqual({
    title: "名称 1",
    color: "var(--chart-1)",
    rows: [
      { label: "x", value: String(ROWS[0]?.x) },
      { label: "y", value: "20" },
    ],
  });
});

it("shows a donut slice's localized name while its key keeps the color", () => {
  const definition = buildDonutDefinition(
    ROWS.filter((row) => row.id.endsWith("20")),
    SERIES,
    FORMATTERS,
  );
  const scene = createChartScene(definition, SIZE);
  const point = scene.points.find((item) => item.datum.series === "second");
  expect(point).toBeDefined();
  const content = createChartTooltipContent(point ? [point] : [], scene, false, definition.tooltip);
  expect(content).toStrictEqual({
    title: "相同名称",
    color: "var(--chart-2)",
    rows: [{ label: "y", value: "21" }],
  });
});

it("colours toned series by role and the others by declared order, whatever the data holds", () => {
  const colors = getSeriesColors([
    { key: "ok", label: "OK", tone: "success" },
    { key: "web", label: "Web" },
    { key: "api", label: "API" },
    { key: "mobile", label: "Mobile" },
    { key: "pending", label: "Pending", tone: "neutral" },
  ]);
  expect(Object.fromEntries(colors)).toStrictEqual({
    ok: "var(--tn-success-solid)",
    web: "var(--chart-1)",
    api: "var(--chart-2)",
    mobile: "var(--chart-3)",
    pending: "var(--muted-foreground)",
  });
  // A sixth categorical series wraps to the first slot.
  const many = getSeriesColors(
    ["a", "b", "c", "d", "e", "f"].map((key) => ({ key, label: key.toUpperCase() })),
  );
  expect(many.get("f")).toBe("var(--chart-1)");
});
