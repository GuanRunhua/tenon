// @vitest-environment jsdom
import { RiTimeLine } from "@remixicon/react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonDescriptions } from "./tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "./tenon-descriptions.tsx";

type User = {
  name: string;
  email: string;
  status: "active" | "pending";
  roles: string[];
  createdAt: string;
  isTwoFactorEnabled: boolean;
  balance: number;
  notes: string | null;
  ipAddress: string | null;
};

const USER: User = {
  name: "Lin Mei",
  email: "lin.mei@example.test",
  status: "pending",
  roles: ["Operations", "Auditor"],
  createdAt: "2026-03-03T09:15:00Z",
  isTwoFactorEnabled: true,
  balance: 0,
  notes: null,
  ipAddress: null,
};
const STATUS_OPTIONS = {
  active: { label: "common:actions.done" },
  pending: { label: "common:lists.loading", icon: RiTimeLine },
} satisfies EnumOptions<User["status"]>;
const ITEMS: TenonDescriptionsItem<User>[] = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email", copyable: true },
  { key: "status", label: "Status", valueType: { type: "enum", options: STATUS_OPTIONS } },
  { key: "roles", label: "Roles", render: (user) => user.roles.join(" · ") },
  { key: "createdAt", label: "Created at", valueType: { type: "dateTime", timeZone: "UTC" } },
  { key: "isTwoFactorEnabled", label: "Two-factor", valueType: "boolean" },
  { key: "balance", label: "Balance", valueType: "number" },
  { key: "notes", label: "Notes", span: 3 },
];

let root: Root | undefined;
let width = 0;
let labelWidths: Record<string, number> = {};
const observers: ResizeObserverCallback[] = [];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  width = 0;
  labelWidths = {};
  observers.length = 0;
  // jsdom has no layout: the block's width and its labels' unwrapped widths are the measured inputs.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.tagName === "DL" ? width : 0;
  });
  const getStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = getStyle(element, pseudo);
    if (element.tagName === "DT" && style.width === "max-content") {
      style.width = `${labelWidths[element.textContent] ?? 0}px`;
    }
    return style;
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount(children: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>),
  );
  const list = container.querySelector("dl");
  if (!list) {
    throw new Error("Expected the description list");
  }
  return list;
}

async function resize(next: number) {
  width = next;
  await act(async () => {
    for (const observer of observers) {
      observer([], {} as ResizeObserver);
    }
  });
}

function items(list: HTMLElement) {
  return Array.from(list.children, (child) => child as HTMLElement);
}

it("renders a dl of dt/dd groups whose values share the table value presentation", async () => {
  width = 448;
  const list = await mount(<TenonDescriptions data={USER} items={ITEMS} />);
  const groups = items(list);
  expect(groups).toHaveLength(ITEMS.length);
  expect(groups.every((group) => group.tagName === "DIV")).toBe(true);
  expect(
    groups.map((group) => Array.from(group.children, (child) => child.tagName).join(",")),
  ).toStrictEqual(Array.from({ length: ITEMS.length }, () => "DT,DD"));
  const values = groups.map((group) => group.querySelector("dd"));
  expect(groups.map((group) => group.querySelector("dt")?.textContent)).toStrictEqual(
    ITEMS.map((item) => item.label),
  );
  expect(values[0]?.textContent).toBe("Lin Mei");
  expect(values[0]?.querySelector(".truncate")).toBeNull();
  expect(values[1]?.querySelector("button")?.getAttribute("aria-label")).toBe("Copy Email");
  // Rows holding a button grow on coarse pointers, so its 44px target stays within the row.
  expect(
    groups.every((group) => group.className.includes("pointer-coarse:has-[button]:py-3")),
  ).toBe(true);
  expect(values[2]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Loading…");
  expect(values[3]?.textContent).toBe("Operations · Auditor");
  expect(values[4]?.querySelector("time")?.textContent).toBe("Mar 3, 2026, 09:15 AM");
  expect(values[5]?.textContent).toBe("Yes");
  expect(values[6]?.textContent).toBe("0");
  expect(values[7]?.textContent).toBe("—Empty");
  expect(values[7]?.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
});

it("lets an empty override replace the dash and its announcement, keeps render for non-member keys and marks mono values", async () => {
  width = 448;
  const list = await mount(
    <TenonDescriptions
      data={USER}
      items={[
        { key: "ipAddress", label: "IP address", mono: true, empty: "Not recorded" },
        { key: "notes", label: "Notes", render: () => "never shown" },
        { key: "summary", label: "Summary", render: (user) => `${user.name} (${user.status})` },
        { key: "email", label: "Email", mono: true },
      ]}
    />,
  );
  const values = items(list).map((group) => group.querySelector("dd"));
  // "Not recorded" is the whole announcement, in the label's type rather than the value's mono.
  expect(values[0]?.textContent).toBe("Not recorded");
  expect(values[0]?.querySelector(".sr-only")).toBeNull();
  expect(values[0]?.className).not.toContain("font-mono");
  expect(values[1]?.textContent).toBe("—Empty");
  expect(values[2]?.textContent).toBe("Lin Mei (pending)");
  expect(values[3]?.className).toContain("font-mono");
  expect(values[2]?.className).not.toContain("font-mono");
});

it("drops automatic columns below 20rem cells and stacks labels in a narrow block", async () => {
  width = 1070;
  labelWidths = { "Created at": 72 };
  const list = await mount(<TenonDescriptions data={USER} items={ITEMS} columns={3} />);
  expect(list.dataset.columns).toBe("3");
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(3, min(72px, calc((100% - 3rem) / 3 * 0.4)) minmax(0, 1fr))",
  );
  const groups = items(list);
  // Three per row: the first row draws no hairline; Notes spans its three label/value pairs.
  expect(groups.map((group) => group.classList.contains("border-t-0"))).toStrictEqual([
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(groups[7]?.style.gridColumn).toBe("span 6");
  expect(groups[0]?.classList.contains("grid-cols-subgrid")).toBe(true);
  expect(groups[0]?.querySelector("dd")?.className).toContain("-ms-3");
  await resize(800);
  expect(list.dataset.columns).toBe("2");
  expect(groups[7]?.style.gridColumn).toBe("span 4");
  expect(groups.filter((group) => group.classList.contains("border-t-0"))).toHaveLength(2);
  await resize(320);
  expect(list.dataset.columns).toBe("1");
  expect(list.hasAttribute("data-stacked")).toBe(false);
  await resize(319);
  expect(list.dataset.stacked).toBe("true");
  expect(list.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
  expect(groups[0]?.classList.contains("grid-cols-subgrid")).toBe(false);
  expect(groups[0]?.querySelector("dd")?.className).not.toContain("-ms-3");
  expect(groups[7]?.style.gridColumn).toBe("span 1");
});

it("follows a per-width map exactly, stacking labels when its cells are narrower than 20rem", async () => {
  width = 671;
  const list = await mount(
    <TenonDescriptions data={USER} items={ITEMS} columns={{ base: 1, "2xl": 2, "5xl": 3 }} />,
  );
  expect(list.dataset.columns).toBe("1");
  await resize(672);
  expect(list.dataset.columns).toBe("2");
  expect(list.hasAttribute("data-stacked")).toBe(false);
  await resize(1024);
  expect(list.dataset.columns).toBe("3");
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} items={ITEMS} columns={{ base: 2 }} />
      </I18nextProvider>,
    ),
  );
  await resize(480);
  expect(list.dataset.columns).toBe("2");
  expect(list.dataset.stacked).toBe("true");
  expect(list.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
});

it("fixes the label track with labelWidth and stacks vertical blocks and items at every width", async () => {
  width = 1200;
  labelWidths = { Notes: 40 };
  const list = await mount(
    <TenonDescriptions
      data={USER}
      labelWidth="10rem"
      items={[
        { key: "name", label: "Name" },
        { key: "notes", label: "Notes", layout: "vertical" },
      ]}
    />,
  );
  expect(list.style.gridTemplateColumns).toBe("repeat(1, 10rem minmax(0, 1fr))");
  const [name, notes] = items(list);
  expect(name?.classList.contains("grid-cols-subgrid")).toBe(true);
  expect(notes?.classList.contains("grid-cols-subgrid")).toBe(false);
  expect(notes?.style.gridColumn).toBe("span 2");
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions
          data={USER}
          layout="vertical"
          columns={2}
          items={[
            { key: "name", label: "Name" },
            { key: "email", label: "Email" },
            { key: "notes", label: "Notes", layout: "horizontal" },
          ]}
        />
      </I18nextProvider>,
    ),
  );
  // A horizontal item keeps the pairs; without one the block drops its label tracks.
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(2, min(40px, calc((100% - 1.5rem) / 2 * 0.4)) minmax(0, 1fr))",
  );
  expect(items(list).map((group) => group.classList.contains("grid-cols-subgrid"))).toStrictEqual([
    false,
    false,
    true,
  ]);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} layout="vertical" columns={2} items={ITEMS.slice(0, 2)} />
      </I18nextProvider>,
    ),
  );
  expect(list.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  expect(items(list).map((group) => group.style.gridColumn)).toStrictEqual(["span 1", "span 1"]);
});

it("keeps one-line labels beside values up to 60% of a cell, then stacks the whole block", async () => {
  width = 400;
  labelWidths = { Name: 120, "Two-factor": 200 };
  const oneLine = [
    { key: "name", label: "Name" },
    { key: "isTwoFactorEnabled", label: "Two-factor", valueType: "boolean" },
    { key: "roles", label: "Roles", layout: "vertical", render: (user) => user.roles.join(", ") },
  ] satisfies TenonDescriptionsItem<User>[];
  const list = await mount(<TenonDescriptions data={USER} items={oneLine} labelWrap={false} />);
  // The vertical item's label sits above its value, so only horizontal labels set the track.
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(1, min(200px, calc((100% - 0rem) / 1 * 0.6)) minmax(0, 1fr))",
  );
  const labels = items(list).map((group) => group.querySelector("dt"));
  expect(labels[0]?.className).toContain("truncate");
  expect(labels[0]?.className).not.toContain("wrap-anywhere");
  expect(labels[2]?.className).not.toContain("truncate");
  expect(list.hasAttribute("data-stacked")).toBe(false);
  labelWidths = { Name: 120, "Two-factor": 241 };
  await resize(400);
  expect(list.dataset.stacked).toBe("true");
  await resize(410);
  expect(list.hasAttribute("data-stacked")).toBe(false);
  // A fixed label width takes precedence: labels wrap in it and never stack the block.
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} items={oneLine} labelWrap={false} labelWidth="5rem" />
      </I18nextProvider>,
    ),
  );
  labelWidths = { Name: 400, "Two-factor": 400 };
  await resize(330);
  expect(list.style.gridTemplateColumns).toBe("repeat(1, 5rem minmax(0, 1fr))");
  expect(list.hasAttribute("data-stacked")).toBe(false);
  expect(items(list)[0]?.querySelector("dt")?.className).not.toContain("truncate");
});

it("gives every column's label track the block's widest label, so unequal labels keep cells equal", async () => {
  // At 664px three columns become two 320px cells; each column's own widest label would differ.
  width = 664;
  labelWidths = { Name: 38, Email: 36, Status: 41.2, "Created at": 70.3, "Two-factor": 74.6 };
  const list = await mount(<TenonDescriptions data={USER} items={ITEMS} columns={3} />);
  expect(list.dataset.columns).toBe("2");
  expect(list.hasAttribute("data-stacked")).toBe(false);
  // One label width, rounded up so it never wraps its label, sizes both columns' label tracks.
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(2, min(75px, calc((100% - 1.5rem) / 2 * 0.4)) minmax(0, 1fr))",
  );
  // Labels are measured unwrapped and then return to their tracks.
  const labels = items(list).map((group) => group.querySelector("dt"));
  expect(labels.every((label) => label?.style.width === "" && label.style.maxWidth === "")).toBe(
    true,
  );
  // A changed label, such as after a language switch, remeasures the shared width.
  labelWidths = { ...labelWidths, Email: 380 };
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} items={ITEMS} columns={3} />
      </I18nextProvider>,
    ),
  );
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(2, min(380px, calc((100% - 1.5rem) / 2 * 0.4)) minmax(0, 1fr))",
  );
  // A fixed width is never measured or overridden.
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} items={ITEMS} columns={3} labelWidth="10rem" />
      </I18nextProvider>,
    ),
  );
  expect(list.style.gridTemplateColumns).toBe("repeat(2, 10rem minmax(0, 1fr))");
});

it("breaks a long unbroken wrapping label anywhere while one-line labels stay on one line", async () => {
  width = 370;
  const identifier = "organization_membership_invitation_expiry_timestamp";
  labelWidths = { [identifier]: 380 };
  const longLabel = [
    { key: "name", label: identifier },
    { key: "email", label: "Email" },
  ] satisfies TenonDescriptionsItem<User>[];
  const list = await mount(<TenonDescriptions data={USER} items={longLabel} />);
  // The 380px label is held to 40% of the 370px cell and wraps inside it.
  expect(list.style.gridTemplateColumns).toBe(
    "repeat(1, min(380px, calc((100% - 0rem) / 1 * 0.4)) minmax(0, 1fr))",
  );
  const [wrapping] = items(list).map((group) => group.querySelector("dt"));
  expect(wrapping?.className).toContain("wrap-anywhere");
  expect(wrapping?.className).not.toContain("truncate");
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <TenonDescriptions data={USER} items={longLabel} labelWrap={false} />
      </I18nextProvider>,
    ),
  );
  // One line keeps its 60% rule: the label exceeds 222px, so the block stacks instead of wrapping.
  expect(list.dataset.stacked).toBe("true");
  const [oneLine] = items(list).map((group) => group.querySelector("dt"));
  expect(oneLine?.className).toContain("truncate");
  expect(oneLine?.className).not.toContain("wrap-anywhere");
});

it("types value items by their data member and lets render items name any key", () => {
  const items = [
    { key: "summary", label: "Summary", render: (user) => user.name },
    // @ts-expect-error A value item's key must be a data member.
    { key: "summary", label: "Summary" },
    // @ts-expect-error A boolean member cannot use date presentation.
    { key: "isTwoFactorEnabled", label: "Two-factor", valueType: "date" },
    // @ts-expect-error Enum options must cover the member's values.
    {
      key: "status",
      label: "Status",
      valueType: { type: "enum", options: { active: { label: "common:actions.done" } } },
    },
    // @ts-expect-error A render item owns its cell, so copy and value options do not apply.
    { key: "summary", label: "Summary", copyable: true, render: (user) => user.email },
  ] satisfies TenonDescriptionsItem<User>[];
  expect(items).toHaveLength(5);
});
