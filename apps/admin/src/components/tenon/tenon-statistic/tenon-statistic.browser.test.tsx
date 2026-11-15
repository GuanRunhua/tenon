import { RiUserLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStatistic } from "./tenon-statistic.tsx";

// The application's global configuration supplies the semantic role colours and the chart
// loading delay, as the signed-in layout does.
const CONFIG = {};
async function mount(element: ReactNode) {
  return render(
    <TenonConfigProvider config={CONFIG}>
      <I18nextProvider i18n={createI18n()}>{element}</I18nextProvider>
    </TenonConfigProvider>,
  );
}

// A card by its title. Cards have no role of their own.
function card(title: string) {
  const element = page.getByText(title, { exact: true }).element().closest('[data-slot="card"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Missing card ${title}`);
  }
  return element;
}

// The painted colour of a theme token inside the given card.
function tokenColor(host: Element, token: string) {
  const probe = document.createElement("span");
  probe.style.color = `var(--${token})`;
  host.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

// The delta line's text and the token whose colour paints its arrow and figure; null without a
// figure.
function readDelta(title: string) {
  const host = card(title);
  const line = host.querySelector('[data-slot="card-content"] > div:nth-child(2)');
  const figure = line?.querySelector(":scope > span");
  if (!figure) {
    return { text: line?.textContent, tone: null };
  }
  const color = getComputedStyle(figure).color;
  const tone = ["tn-success-fg", "tn-error-fg", "muted-foreground"].find(
    (token) => tokenColor(host, token) === color,
  );
  return { text: line?.textContent, tone: tone ?? color };
}

it("reads a delta's direction from its sign and its tone from the good direction", async () => {
  await mount(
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
  await expect.element(page.getByText("Sessions", { exact: true })).toBeVisible();
  // The three tones paint differently, so each match below is unambiguous.
  const host = card("Users");
  expect(
    new Set(
      ["tn-success-fg", "tn-error-fg", "muted-foreground"].map((token) => tokenColor(host, token)),
    ).size,
  ).toBe(3);
  expect(["Users", "Failed", "Errors", "Coverage", "Sessions"].map(readDelta)).toStrictEqual([
    { text: "+12vs last week", tone: "tn-success-fg" },
    { text: "−5vs last week", tone: "tn-success-fg" },
    { text: "+2", tone: "tn-error-fg" },
    { text: "No changevs last week", tone: "muted-foreground" },
    { text: "No comparison", tone: null },
  ]);
  // The arrow is drawing only; the sign and text carry the direction.
  expect(
    card("Failed").querySelector('[data-slot="card-content"] svg')?.getAttribute("aria-hidden"),
  ).toBe("true");
  expect(card("Users").querySelector('[data-slot="card-title"]')?.textContent).toBe("Users");
});

it("formats the value and the delta through TenonValue, including money and percent", async () => {
  await mount(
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
  await expect.element(page.getByText("Coverage", { exact: true })).toBeVisible();
  const values = ["Cost", "Coverage"].map(
    (title) =>
      card(title).querySelector('[data-slot="card-content"] > div:first-child')?.textContent,
  );
  expect(values).toStrictEqual(["CN¥12,480.50", "62.5%"]);
  expect(readDelta("Cost")).toStrictEqual({ text: "+3.2%", tone: "tn-error-fg" });
});

it("draws a decorative sparkline and names its period in text", async () => {
  await mount(
    <>
      <button type="button">Before</button>
      <TenonStatistic title="Users" value={128} trend={[100, 104, 110]} trendLabel="Last 30 days" />
      <button type="button">After</button>
    </>,
  );
  await expect.element(page.getByText("Last 30 days", { exact: true })).toBeVisible();
  const sparkline = card("Users").querySelector('[aria-hidden="true"] svg');
  if (!sparkline) {
    throw new Error("Missing sparkline");
  }
  // Drawn at its height, outside the accessibility tree and outside the Tab order.
  expect(sparkline.getBoundingClientRect().height).toBe(40);
  expect(page.getByRole("img").elements()).toHaveLength(0);
  page.getByRole("button", { name: "Before" }).element().focus();
  await userEvent.tab();
  await expect.element(page.getByRole("button", { name: "After" })).toHaveFocus();
});

it("keeps the title and reveals a skeleton after the loading delay", async () => {
  const started = performance.now();
  await mount(<TenonStatistic title="Users" loading />);
  const host = card("Users");
  expect(host.getAttribute("aria-busy")).toBe("true");
  expect(host.textContent).not.toMatch(/No comparison/);
  // The skeleton keeps its space but stays hidden for the chart loading delay (300ms), measured
  // from before the mount.
  const loading = page.getByRole("status", { includeHidden: true });
  expect(getComputedStyle(loading.element()).visibility).toBe("hidden");
  await expect.poll(() => getComputedStyle(loading.element()).visibility).toBe("visible");
  expect(performance.now() - started).toBeGreaterThanOrEqual(300);
  await expect.element(page.getByText("Users", { exact: true })).toBeVisible();
});
