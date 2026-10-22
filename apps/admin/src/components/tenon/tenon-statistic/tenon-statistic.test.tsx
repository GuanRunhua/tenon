// @vitest-environment jsdom
import { RiUserLine } from "@remixicon/react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStatistic } from "./tenon-statistic.tsx";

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

// The delta line as its text and the tone class of its arrow and figure.
function readDelta(card: Element | null) {
  const line = card?.querySelector('[data-slot="card-content"] > div:nth-child(2)');
  const figure = line?.querySelector(":scope > span");
  return {
    text: line?.textContent,
    tone: [...(figure?.classList ?? [])].find((name) => name.startsWith("text-")) ?? null,
  };
}

it("reads a delta's direction from its sign and its tone from the good direction", async () => {
  const container = await mount(
    <>
      <TenonStatistic
        title="Users"
        icon={RiUserLine}
        value={128}
        delta={12}
        comparison="vs last week"
      />
      <TenonStatistic
        title="Failed"
        value={37}
        delta={-5}
        positive="down"
        comparison="vs last week"
      />
      <TenonStatistic title="Errors" value={3} delta={2} positive="down" />
      <TenonStatistic title="Coverage" value={0.625} delta={0} comparison="vs last week" />
      <TenonStatistic title="Sessions" value={86} />
    </>,
  );
  const cards = [...container.querySelectorAll('[data-slot="card"]')];
  expect(cards.map(readDelta)).toStrictEqual([
    { text: "+12vs last week", tone: "text-success" },
    { text: "−5vs last week", tone: "text-success" },
    { text: "+2", tone: "text-destructive" },
    { text: "No changevs last week", tone: "text-muted-foreground" },
    { text: "No comparison", tone: null },
  ]);
  // The arrow is drawing only; the sign and text carry the direction.
  expect(
    cards[1]?.querySelector('[data-slot="card-content"] svg')?.getAttribute("aria-hidden"),
  ).toBe("true");
  expect(cards[0]?.querySelector('[data-slot="card-title"]')?.textContent).toBe("Users");
});

it("formats the value and the delta through TenonValue, including money and percent", async () => {
  const container = await mount(
    <>
      <TenonStatistic
        title="Cost"
        value={12480.5}
        valueType={{ type: "money", currency: "CNY" }}
        delta={0.032}
        deltaType={{ type: "number", format: { style: "percent", maximumFractionDigits: 1 } }}
        positive="down"
      />
      <TenonStatistic
        title="Coverage"
        value={0.625}
        valueType={{ type: "number", format: { style: "percent", maximumFractionDigits: 1 } }}
      />
    </>,
  );
  const values = [...container.querySelectorAll('[data-slot="card-content"] > div:first-child')];
  expect(values.map((value) => value.textContent)).toStrictEqual(["CN¥12,480.50", "62.5%"]);
  expect(readDelta(container.querySelector('[data-slot="card"]'))).toStrictEqual({
    text: "+3.2%",
    tone: "text-destructive",
  });
});

it("draws a decorative sparkline and names its period in text", async () => {
  const container = await mount(
    <TenonStatistic title="Users" value={128} trend={[100, 104, 110]} trendLabel="Last 30 days" />,
  );
  const sparkline = container.querySelector('[aria-hidden="true"] svg');
  expect(sparkline).not.toBeNull();
  expect(sparkline?.getAttribute("tabindex")).toBe("-1");
  expect(container.textContent).toContain("Last 30 days");
});

it("keeps the title and reveals a skeleton after the loading delay", async () => {
  const container = await mount(<TenonStatistic title="Users" loading />);
  const card = container.querySelector('[data-slot="card"]');
  expect(card?.getAttribute("aria-busy")).toBe("true");
  expect(card?.textContent).toContain("Users");
  const loading = card?.querySelector<HTMLElement>(".animate-loading-reveal");
  expect(loading?.style.getPropertyValue("--loading-delay")).toBe("300ms");
  expect(card?.textContent).not.toContain("No comparison");
});
