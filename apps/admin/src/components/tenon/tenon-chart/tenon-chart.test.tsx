// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonChart } from "./tenon-chart.tsx";
import { getSeriesColors } from "./utils/chart-definition.util.ts";

let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<I18nextProvider i18n={createI18n()}>{element}</I18nextProvider>),
  );
  return container;
}

const SIGN_IN_SERIES = [
  { key: "success", label: "Successful", tone: "positive" },
  { key: "failure", label: "Failed", tone: "danger" },
] as const;
const SIGN_INS = [
  { date: "2026-10-19", series: "success", value: 92 },
  { date: "2026-10-19", series: "failure", value: 8 },
  { date: "2026-10-21", series: "success", value: 101 },
  { date: "2026-10-21", series: "failure", value: 5 },
];

it("colours toned series by role and the others by declared order, whatever the data holds", () => {
  const colors = getSeriesColors([
    { key: "ok", label: "OK", tone: "positive" },
    { key: "web", label: "Web" },
    { key: "api", label: "API" },
    { key: "mobile", label: "Mobile" },
    { key: "pending", label: "Pending", tone: "neutral" },
  ]);
  expect(Object.fromEntries(colors)).toStrictEqual({
    ok: "var(--success)",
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

it("names the chart image and lists two or more series in a legend with optional values", async () => {
  const container = await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="Sign-ins"
      legendValues={{ success: "101" }}
    />,
  );
  expect(container.querySelector('svg[role="img"]')?.getAttribute("aria-label")).toBe("Sign-ins");
  const legend = [...container.querySelectorAll("ul > li")];
  expect(legend.map((item) => item.textContent)).toStrictEqual(["Successful101", "Failed"]);
  expect(
    legend.map((item) => item.querySelector<HTMLElement>("span")?.style.backgroundColor),
  ).toStrictEqual(["var(--success)", "var(--destructive)"]);
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const single = await mount(
    <TenonChart
      type="bar"
      data={[{ role: "admin", series: "users", value: 4 }]}
      x={{ field: "role", labels: { admin: "Admin" } }}
      y="value"
      series={[{ key: "users", label: "Users" }]}
      ariaLabel="Users per role"
    />,
  );
  expect(single.querySelector("ul")).toBeNull();
});

it("hides the tooltip on Escape until the pointer or keyboard focus moves", async () => {
  const container = await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="Sign-ins"
    />,
  );
  const frame = container.querySelector<HTMLElement>(".tenon-chart");
  const svg = container.querySelector('svg[role="img"]');
  await act(async () =>
    svg?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(frame?.hasAttribute("data-tooltip-dismissed")).toBe(true);
  await act(async () =>
    svg?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  expect(frame?.hasAttribute("data-tooltip-dismissed")).toBe(false);
  await act(async () =>
    svg?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await act(async () => svg?.dispatchEvent(new PointerEvent("pointermove", { bubbles: true })));
  expect(frame?.hasAttribute("data-tooltip-dismissed")).toBe(false);
});

it("keeps distinct series with equal localized labels on separate lines", async () => {
  const container = await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES.map((item) => ({ ...item, label: "相同名称" }))}
      ariaLabel="Sign-ins"
    />,
  );
  const lines = [...container.querySelectorAll(".ts-chart__line > path")];
  expect(lines).toHaveLength(2);
  expect(lines.map((line) => line.getAttribute("stroke"))).toStrictEqual([
    "var(--success)",
    "var(--destructive)",
  ]);
  expect([...container.querySelectorAll("ul > li")].map((item) => item.textContent)).toStrictEqual([
    "相同名称",
    "相同名称",
  ]);
});

it("delays a type-shaped skeleton by the prop, then the provider, then the shared delay", async () => {
  const cases: [ReactNode, string][] = [
    [
      <TenonChart key="shared" type="bar" loading data={[]} y="value" series={[]} ariaLabel="A" />,
      "300ms",
    ],
    [
      <TenonConfigProvider
        key="provider"
        config={{ components: { chart: { loadingDelayMs: 700 } } }}
      >
        <TenonChart type="donut" loading data={[]} y="value" series={[]} ariaLabel="A" />
      </TenonConfigProvider>,
      "700ms",
    ],
    [
      <TenonConfigProvider key="local" config={{ components: { chart: { loadingDelayMs: 700 } } }}>
        <TenonChart
          type="area"
          loading
          loadingDelayMs={0}
          data={[]}
          y="value"
          series={[]}
          ariaLabel="A"
        />
      </TenonConfigProvider>,
      "0ms",
    ],
  ];
  expect(cases).toHaveLength(3);
  for (const [element, delay] of cases) {
    const container = await mount(element);
    const frame = container.querySelector<HTMLElement>('[aria-busy="true"]');
    const loading = frame?.querySelector<HTMLElement>(".animate-loading-reveal");
    expect(loading?.style.getPropertyValue("--loading-delay")).toBe(delay);
    expect(container.querySelector('svg[role="img"]')).toBeNull();
    await act(async () => root?.unmount());
    document.body.replaceChildren();
  }
  const bar = await mount(
    <TenonChart type="bar" loading data={[]} y="value" series={[]} ariaLabel="A" />,
  );
  expect(bar.querySelectorAll('[aria-hidden="true"] .animate-pulse')).toHaveLength(4);
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const donut = await mount(
    <TenonChart type="donut" loading data={[]} y="value" series={[]} ariaLabel="A" />,
  );
  expect(donut.querySelector('[aria-hidden="true"] .rounded-full')).not.toBeNull();
});

it("shows the empty state without rows and the error state with Retry", async () => {
  const empty = await mount(
    <TenonChart
      type="line"
      data={[]}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
    />,
  );
  expect(empty.textContent).toBe("No dataThere are no records to show.");
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const onRetry = vi.fn<() => void>();
  const failed = await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
      error={new Error("offline")}
      onRetry={onRetry}
    />,
  );
  expect(failed.textContent).toContain("Couldn't load the chart");
  const retry = [...failed.querySelectorAll("button")].find(
    (button) => button.textContent === "Retry",
  );
  await act(async () => retry?.click());
  expect(onRetry).toHaveBeenCalledTimes(1);
  // Rows of undeclared series or with unreadable values are not drawn.
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const unreadable = await mount(
    <TenonChart
      type="line"
      data={[
        { date: "2026-10-21", series: "other", value: 1 },
        { date: "not a date", series: "success", value: 1 },
        { date: "2026-10-21", series: "success", value: Number.NaN },
      ]}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
    />,
  );
  expect(unreadable.textContent).toContain("No data");
  // A null value on a date axis is a missing observation that breaks the line, so it is kept.
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const missing = await mount(
    <TenonChart
      type="line"
      data={[...SIGN_INS, { date: "2026-10-20", series: "success", value: null }]}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
    />,
  );
  expect(missing.querySelector('svg[role="img"]')).not.toBeNull();
  // Bars have no line to break: a null bar is not drawn.
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const nullBar = await mount(
    <TenonChart
      type="bar"
      data={[{ role: "admin", series: "success", value: null }]}
      x={{ field: "role" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
    />,
  );
  expect(nullBar.textContent).toContain("No data");
});
