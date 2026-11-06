import { RiTimeLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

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

// A block inside a container of the given width; the container's width is changed as a page
// layout would change it, and the block measures it itself.
async function mountSized(content: ReactNode, width: number) {
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="container" style={{ width }}>
        {content}
      </div>
    </I18nextProvider>,
  );
  const container = screen.getByTestId("container").element();
  if (!(container instanceof HTMLElement)) {
    throw new Error("Expected the container");
  }
  return { screen, container };
}

function list() {
  const element = document.querySelector("dl");
  if (!element) {
    throw new Error("Expected the description list");
  }
  return element;
}

function groups() {
  return Array.from(list().children);
}

// How many groups each visual row holds.
function rowCounts() {
  const tops = groups().map((group) => Math.round(group.getBoundingClientRect().top));
  return [...new Set(tops)].map((top) => tops.filter((other) => other === top).length);
}

// Whether each group's value sits beside or under its label.
function arrangements() {
  return groups().map((group) => {
    const term = group.querySelector("dt")?.getBoundingClientRect();
    const definition = group.querySelector("dd")?.getBoundingClientRect();
    if (!term || !definition) {
      return "missing";
    }
    if (definition.left >= term.right && definition.top < term.bottom) {
      return "beside";
    }
    return definition.top >= term.bottom ? "below" : "overlapping";
  });
}

// The resolved width of each column's label track: the block's grid alternates label and value
// tracks while labels sit beside values, and has only value tracks once they do not.
function labelTracks() {
  const tracks = getComputedStyle(list()).gridTemplateColumns.split(" ").map(Number.parseFloat);
  return tracks.filter((_, index) => index % 2 === 0);
}

function labelLines(label: Element | null | undefined) {
  if (!label) {
    return 0;
  }
  const lineHeight = Number.parseFloat(getComputedStyle(label).lineHeight);
  return Math.round(label.getBoundingClientRect().height / lineHeight);
}

// A label's width on one unwrapped line in the block's type.
function naturalWidth(text: string) {
  const probe = document.createElement("dt");
  probe.textContent = text;
  probe.style.cssText = "position: absolute; width: max-content; white-space: nowrap";
  list().append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

async function resize(container: HTMLElement, width: number) {
  container.style.width = `${width}px`;
  await expect.poll(() => list().getBoundingClientRect().width).toBe(width);
}

it("drops automatic columns below 20rem cells and stacks labels in a narrow block", async () => {
  const { container } = await mountSized(
    <TenonDescriptions data={USER} items={ITEMS} columns={3} />,
    1070,
  );
  // Three per row; Notes spans its three label/value pairs.
  await expect.poll(rowCounts).toStrictEqual([3, 3, 1, 1]);
  expect(groups()[7]?.getBoundingClientRect().width).toBe(1070);
  // Every column shares one label track, capped at 40% of a cell.
  const tracks = labelTracks();
  expect(tracks).toHaveLength(3);
  expect(new Set(tracks).size).toBe(1);
  expect(tracks[0]).toBeGreaterThanOrEqual(naturalWidth("Created at"));
  expect(tracks[0]).toBeLessThanOrEqual(((1070 - 48) / 3) * 0.4);
  await resize(container, 800);
  await expect.poll(rowCounts).toStrictEqual([2, 2, 2, 1, 1]);
  expect(groups()[7]?.getBoundingClientRect().width).toBe(800);
  await resize(container, 320);
  await expect.poll(rowCounts).toStrictEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  expect(arrangements().every((arrangement) => arrangement === "beside")).toBe(true);
  await resize(container, 319);
  await expect.poll(arrangements).toStrictEqual(ITEMS.map(() => "below"));
  expect(groups()[7]?.getBoundingClientRect().width).toBe(319);
});

it("follows a per-width map exactly, stacking labels when its cells are narrower than 20rem", async () => {
  const { screen, container } = await mountSized(
    <TenonDescriptions data={USER} items={ITEMS} columns={{ base: 1, "2xl": 2, "5xl": 3 }} />,
    671,
  );
  await expect.poll(() => rowCounts()[0]).toBe(1);
  await resize(container, 672);
  await expect.poll(() => rowCounts()[0]).toBe(2);
  expect(arrangements()[0]).toBe("beside");
  await resize(container, 1024);
  await expect.poll(() => rowCounts()[0]).toBe(3);
  await screen.rerender(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="container" style={{ width: 480 }}>
        <TenonDescriptions data={USER} items={ITEMS} columns={{ base: 2 }} />
      </div>
    </I18nextProvider>,
  );
  await expect.poll(() => rowCounts()[0]).toBe(2);
  // Two 228px cells: each label sits above its value across the whole cell.
  await expect.poll(arrangements).toStrictEqual(ITEMS.map(() => "below"));
  const [first] = groups();
  expect(first?.querySelector("dt")?.getBoundingClientRect().width).toBe(
    first?.getBoundingClientRect().width,
  );
});

it("fixes the label track with labelWidth and stacks vertical blocks and items at every width", async () => {
  const { screen } = await mountSized(
    <TenonDescriptions
      data={USER}
      labelWidth="10rem"
      items={[
        { key: "name", label: "Name" },
        { key: "notes", label: "Notes", layout: "vertical" },
      ]}
    />,
    1200,
  );
  await expect.poll(labelTracks).toStrictEqual([160]);
  expect(arrangements()).toStrictEqual(["beside", "below"]);
  // The vertical item spans its label and value tracks.
  expect(groups()[1]?.getBoundingClientRect().width).toBe(1200);
  const rerender = (content: ReactNode) =>
    screen.rerender(
      <I18nextProvider i18n={createI18n()}>
        <div data-testid="container" style={{ width: 1200 }}>
          {content}
        </div>
      </I18nextProvider>,
    );
  await rerender(
    <TenonDescriptions
      data={USER}
      layout="vertical"
      columns={2}
      items={[
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "notes", label: "Notes", layout: "horizontal" },
      ]}
    />,
  );
  // A horizontal item keeps the pairs, its track as wide as its label.
  await expect.poll(arrangements).toStrictEqual(["below", "below", "beside"]);
  expect(rowCounts()).toStrictEqual([2, 1]);
  expect(labelTracks()).toStrictEqual([
    Math.ceil(naturalWidth("Notes")),
    Math.ceil(naturalWidth("Notes")),
  ]);
  // Without one the block drops its label tracks: each item fills its cell.
  await rerender(
    <TenonDescriptions data={USER} layout="vertical" columns={2} items={ITEMS.slice(0, 2)} />,
  );
  await expect.poll(rowCounts).toStrictEqual([2]);
  expect(arrangements()).toStrictEqual(["below", "below"]);
  expect(groups().map((group) => group.getBoundingClientRect().width)).toStrictEqual([588, 588]);
});

it("keeps one-line labels beside values up to 60% of a cell, then stacks the whole block", async () => {
  const label = "Two-factor authentication method";
  const oneLine = [
    { key: "name", label: "Name" },
    { key: "isTwoFactorEnabled", label, valueType: "boolean" },
    {
      key: "roles",
      label: "Roles assigned to this account across every workspace and region",
      layout: "vertical",
      render: (user) => user.roles.join(", "),
    },
  ] satisfies TenonDescriptionsItem<User>[];
  const { screen, container } = await mountSized(
    <TenonDescriptions data={USER} items={oneLine} labelWrap={false} />,
    1000,
  );
  const widest = Math.ceil(naturalWidth(label));
  // Past 20rem cells, so only the 60% rule decides.
  expect(widest / 0.6).toBeGreaterThan(330);
  // The vertical item's label sits above its value, so only horizontal labels set the track.
  await expect.poll(labelTracks).toStrictEqual([widest]);
  expect(arrangements()).toStrictEqual(["beside", "beside", "below"]);
  await resize(container, Math.floor(widest / 0.6) - 4);
  await expect.poll(arrangements).toStrictEqual(["below", "below", "below"]);
  await resize(container, Math.ceil(widest / 0.6) + 4);
  await expect.poll(arrangements).toStrictEqual(["beside", "beside", "below"]);
  // A fixed label width takes precedence: labels wrap in it and never stack the block.
  await screen.rerender(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="container" style={{ width: 330 }}>
        <TenonDescriptions data={USER} items={oneLine} labelWrap={false} labelWidth="5rem" />
      </div>
    </I18nextProvider>,
  );
  await expect.poll(labelTracks).toStrictEqual([80]);
  expect(arrangements()).toStrictEqual(["beside", "beside", "below"]);
  expect(labelLines(groups()[1]?.querySelector("dt"))).toBeGreaterThan(1);
});

it("gives every column's label track the block's widest label, so unequal labels keep cells equal", async () => {
  // At 664px three columns become two 320px cells; each column's own widest label would differ.
  const { screen } = await mountSized(
    <TenonDescriptions data={USER} items={ITEMS} columns={3} />,
    664,
  );
  await expect.poll(() => rowCounts()[0]).toBe(2);
  expect(arrangements()[0]).toBe("beside");
  // One label width, rounded up so it never wraps its label, sizes both columns' label tracks.
  const labels = ["Name", "Email", "Status", "Roles", "Created at", "Two-factor", "Balance"];
  const widest = Math.max(...labels.map((label) => naturalWidth(label)));
  expect(labelTracks()).toStrictEqual([Math.ceil(widest), Math.ceil(widest)]);
  expect(
    groups()
      .slice(0, 7)
      .map((group) => labelLines(group.querySelector("dt"))),
  ).toStrictEqual(Array.from({ length: 7 }, () => 1));
  // Labels are measured unwrapped and then return to their tracks.
  const terms = groups().map((group) => group.querySelector("dt"));
  expect(
    terms.every((term) => term instanceof HTMLElement && !term.style.width && !term.style.maxWidth),
  ).toBe(true);
  // A changed label, such as after a language switch, remeasures the shared width, up to 40% of a
  // 320px cell.
  const rerender = (content: ReactNode) =>
    screen.rerender(
      <I18nextProvider i18n={createI18n()}>
        <div data-testid="container" style={{ width: 664 }}>
          {content}
        </div>
      </I18nextProvider>,
    );
  await rerender(
    <TenonDescriptions
      data={USER}
      items={ITEMS.map((item) =>
        item.key === "email" ? { ...item, label: "Email address for sign-in and recovery" } : item,
      )}
      columns={3}
    />,
  );
  await expect.poll(labelTracks).toStrictEqual([128, 128]);
  // A fixed width is never measured or overridden.
  await rerender(<TenonDescriptions data={USER} items={ITEMS} columns={3} labelWidth="10rem" />);
  await expect.poll(labelTracks).toStrictEqual([160, 160]);
});

it("holds a long wrapping label to 40% of its cell and stacks a one-line label past 60%", async () => {
  const identifier = "organization_membership_invitation_expiry_timestamp";
  const longLabel = [
    { key: "name", label: identifier },
    { key: "email", label: "Email" },
  ] satisfies TenonDescriptionsItem<User>[];
  const { screen } = await mountSized(<TenonDescriptions data={USER} items={longLabel} />, 370);
  expect(naturalWidth(identifier)).toBeGreaterThan(370 * 0.6);
  // The label is held to 40% of the 370px cell and wraps inside it.
  await expect.poll(labelTracks).toStrictEqual([148]);
  expect(labelLines(groups()[0]?.querySelector("dt"))).toBeGreaterThan(1);
  expect(arrangements()).toStrictEqual(["beside", "beside"]);
  await screen.rerender(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="container" style={{ width: 370 }}>
        <TenonDescriptions data={USER} items={longLabel} labelWrap={false} />
      </div>
    </I18nextProvider>,
  );
  // One line keeps its 60% rule: the label exceeds 222px, so the block stacks instead of wrapping.
  await expect.poll(arrangements).toStrictEqual(["below", "below"]);
});
