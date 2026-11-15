import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonChart } from "./tenon-chart.tsx";

// The role colours come from the appearance the config Provider writes on the document root,
// which it keeps after unmounting; each test restores the root.
const APPEARANCE = {};
let rootAttributes: { name: string; value: string }[] = [];
beforeEach(() => {
  rootAttributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
});
afterEach(() => {
  for (const { name } of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of rootAttributes) {
    document.documentElement.setAttribute(name, value);
  }
});

function mount(element: ReactNode) {
  return render(
    <I18nextProvider i18n={createI18n()}>
      <TenonConfigProvider config={APPEARANCE}>{element}</TenonConfigProvider>
    </I18nextProvider>,
  );
}

const SIGN_IN_SERIES = [
  { key: "success", label: "Successful", tone: "success" },
  { key: "failure", label: "Failed", tone: "error" },
] as const;
const SIGN_INS = [
  { date: "2026-10-19", series: "success", value: 92 },
  { date: "2026-10-19", series: "failure", value: 8 },
  { date: "2026-10-21", series: "success", value: 101 },
  { date: "2026-10-21", series: "failure", value: 5 },
];

// The colour a theme token paints, resolved the way the page resolves it; a missing token fails.
function tokenColor(token: string, property: "backgroundColor" | "color" = "color") {
  if (!getComputedStyle(document.documentElement).getPropertyValue(token)) {
    throw new Error(`Missing ${token}`);
  }
  const probe = document.createElement("span");
  probe.style[property] = `var(${token})`;
  document.body.append(probe);
  const value = getComputedStyle(probe)[property];
  probe.remove();
  return value;
}

const chart = page.getByRole("img", { name: "Sign-ins" });

// The library's tooltip has no role; a dismissed one stays mounted but is not displayed.
function isTooltipShown() {
  const tooltip = document.querySelector<HTMLElement>(".ts-chart-tooltip");
  return tooltip !== null && getComputedStyle(tooltip).display !== "none";
}

// The CSS animation that reveals a delayed skeleton.
function revealAnimation(element: Element | null | undefined) {
  return element
    ?.getAnimations({ subtree: true })
    .find((entry) => entry instanceof CSSAnimation && entry.animationName === "loading-reveal");
}

it("names the chart image and lists two or more series in a legend with optional values", async () => {
  const screen = await mount(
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
  await expect.element(chart).toBeVisible();
  const legend = screen.getByRole("listitem").elements();
  expect(legend.map((item) => item.textContent)).toStrictEqual(["Successful101", "Failed"]);
  // Each legend swatch paints its series' role colour.
  expect(
    legend.map((item) => {
      const swatch = item.querySelector("span");
      return swatch ? getComputedStyle(swatch).backgroundColor : undefined;
    }),
  ).toStrictEqual([
    tokenColor("--tn-success-solid", "backgroundColor"),
    tokenColor("--tn-error-solid", "backgroundColor"),
  ]);
  expect(tokenColor("--tn-success-solid")).not.toBe(tokenColor("--tn-error-solid"));
  await screen.unmount();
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
  await expect.element(single.getByRole("img", { name: "Users per role" })).toBeVisible();
  await expect.element(single.getByRole("list")).not.toBeInTheDocument();
});

it("hides the tooltip on Escape until the pointer or keyboard focus moves", async () => {
  await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="Sign-ins"
    />,
  );
  await expect.element(chart).toBeVisible();
  // The chart takes keyboard focus; the keys below go to it.
  const svg = chart.element();
  if (svg instanceof SVGElement) {
    svg.focus();
  }
  await expect.element(chart).toHaveFocus();
  // Keyboard focus shows the first point's tooltip.
  await expect.poll(isTooltipShown).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(isTooltipShown).toBe(false);
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(isTooltipShown).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(isTooltipShown).toBe(false);
  // A pointer move ends the dismissal; the library keeps its own hover tooltip hidden while the
  // chart has keyboard focus, so the marker that the stylesheet reads is the observable result.
  const frame = document.querySelector<HTMLElement>(".tenon-chart");
  expect(frame?.hasAttribute("data-tooltip-dismissed")).toBe(true);
  await userEvent.hover(chart);
  await expect.poll(() => frame?.hasAttribute("data-tooltip-dismissed")).toBe(false);
  // Keyboard focus arriving again also ends it.
  await userEvent.keyboard("{Escape}");
  await expect.poll(isTooltipShown).toBe(false);
  if (svg instanceof SVGElement) {
    svg.blur();
    svg.focus();
  }
  await expect.poll(isTooltipShown).toBe(true);
});

it("keeps distinct series with equal localized labels on separate lines", async () => {
  const screen = await mount(
    <TenonChart
      type="line"
      data={SIGN_INS}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES.map((item) => ({ ...item, label: "相同名称" }))}
      ariaLabel="Sign-ins"
    />,
  );
  await expect.element(chart).toBeVisible();
  // The library's line paths have no role; each paints its series' role colour.
  const lines = Array.from(chart.element().querySelectorAll(".ts-chart__line > path"));
  expect(lines.map((line) => getComputedStyle(line).stroke)).toStrictEqual([
    tokenColor("--tn-success-solid"),
    tokenColor("--tn-error-solid"),
  ]);
  expect(
    screen
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["相同名称", "相同名称"]);
});

it("delays a type-shaped skeleton by the prop, then the provider, then the shared delay", async () => {
  const cases: [ReactNode, number][] = [
    [
      <TenonChart key="shared" type="bar" loading data={[]} y="value" series={[]} ariaLabel="A" />,
      300,
    ],
    [
      <TenonConfigProvider
        key="provider"
        config={{ components: { chart: { loadingDelayMs: 700 } } }}
      >
        <TenonChart type="donut" loading data={[]} y="value" series={[]} ariaLabel="A" />
      </TenonConfigProvider>,
      700,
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
      0,
    ],
  ];
  expect(cases).toHaveLength(3);
  for (const [element, delay] of cases) {
    const screen = await mount(element);
    // The busy frame has no role; its skeleton waits for the delay before it shows.
    const frame = screen.container.querySelector('[aria-busy="true"]');
    await expect.poll(() => revealAnimation(frame)?.effect?.getTiming().delay).toBe(delay);
    await expect.element(screen.getByRole("img")).not.toBeInTheDocument();
    await screen.unmount();
  }
  // The bar skeleton draws four bars side by side; the donut a ring.
  const bar = await mount(
    <TenonChart type="bar" loading data={[]} y="value" series={[]} ariaLabel="A" />,
  );
  const bars = Array.from(
    bar.container.querySelector('[aria-hidden="true"] .flex.items-end')?.children ?? [],
    (child) => child.getBoundingClientRect(),
  );
  expect(bars).toHaveLength(4);
  expect(bars.every((box, index) => index === 0 || box.left > (bars[index - 1]?.right ?? 0))).toBe(
    true,
  );
  expect(new Set(bars.map((box) => Math.round(box.bottom))).size).toBe(1);
  await bar.unmount();
  const donut = await mount(
    <TenonChart type="donut" loading data={[]} y="value" series={[]} ariaLabel="A" />,
  );
  const ring = donut.container.querySelector<HTMLElement>('[aria-hidden="true"] .rounded-full');
  const ringBox = ring?.getBoundingClientRect();
  expect(ringBox && ringBox.width > 0 && ringBox.width === ringBox.height).toBe(true);
  expect(
    ring && Number.parseFloat(getComputedStyle(ring).borderTopLeftRadius),
  ).toBeGreaterThanOrEqual((ringBox?.width ?? 0) / 2);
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
  expect(empty.container.textContent).toBe("No dataThere are no records to show.");
  await empty.unmount();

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
  await expect.element(failed.getByText(/Couldn't load the chart/)).toBeVisible();
  await userEvent.click(failed.getByRole("button", { name: "Retry", exact: true }));
  expect(onRetry).toHaveBeenCalledTimes(1);
  await failed.unmount();
  // Rows of undeclared series or with unreadable values are not drawn.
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
  await expect.element(unreadable.getByText("No data", { exact: true })).toBeVisible();
  await unreadable.unmount();
  // A null value on a date axis is a missing observation that breaks the line, so it is kept.
  const missing = await mount(
    <TenonChart
      type="line"
      data={[
        ...SIGN_INS.slice(0, 2),
        { date: "2026-10-20", series: "success", value: null },
        ...SIGN_INS.slice(2),
      ]}
      x={{ field: "date" }}
      y="value"
      series={SIGN_IN_SERIES}
      ariaLabel="A"
    />,
  );
  await expect.element(missing.getByRole("img", { name: "A" })).toBeVisible();
  // The success line stops at the missing day and starts again after it.
  const paths = Array.from(missing.container.querySelectorAll(".ts-chart__line > path"), (path) =>
    path.getAttribute("d"),
  );
  // Each segment is its own path: two single points, then the unbroken failure line.
  expect(paths.map((d) => d?.includes("L"))).toStrictEqual([false, false, true]);
  await missing.unmount();
  // Bars have no line to break: a null bar is not drawn.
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
  await expect.element(nullBar.getByText("No data", { exact: true })).toBeVisible();
});
