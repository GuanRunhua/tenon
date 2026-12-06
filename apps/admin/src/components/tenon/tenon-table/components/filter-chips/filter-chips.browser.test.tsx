import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import {
  cleanupCard,
  filtersPanel,
  mountCard,
  openFilters,
  setUpCard,
} from "#test/tenon-table.tsx";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { NULL_REFERENCE_VALUE } from "../../constants/reference-filter.constants.ts";
import { FilterChips } from "./filter-chips.tsx";

beforeEach(setUpCard);
afterEach(async () => {
  cleanupCard();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    priority: z.number(),
    status: z.enum(["queued", "ready", "failed"]),
    enabled: z.boolean(),
    actorId: z.uuid(),
    reviewerId: z.uuid().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    deletedAt: z.iso.datetime(),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, filter: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, filter: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
    reviewerId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true },
    updatedAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true },
    deletedAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true },
  },
  defaultSort: "title",
});
const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  priority: "Priority",
  status: "Status",
  enabled: "Enabled",
  actorId: "Actor",
  reviewerId: "Reviewer",
  createdAt: "Created",
  updatedAt: "Updated",
  deletedAt: "Deleted",
};
const VALUE_LABELS: Record<string, string> = {
  queued: "Queued",
  ready: "Ready",
  failed: "Failed",
  false: "Off",
  [ADA]: "Ada",
  [GRACE]: "Grace",
  [NULL_REFERENCE_VALUE]: "Anonymous",
};
// Keys in a different order from the definition, which alone orders the chips.
const VALUES = {
  deletedAt: { to: "2026-03-31" },
  title: "Ada",
  priority: 0,
  status: ["queued", "ready", "failed"],
  enabled: false,
  actorId: [ADA, GRACE],
  reviewerId: [NULL_REFERENCE_VALUE],
  createdAt: { from: "2026-01-01", to: "2026-01-31" },
  updatedAt: { from: "2026-02-01" },
};

function removeButtons() {
  return page.getByRole("button", { name: /^Remove / });
}
const clearAll = page.getByRole("button", { name: "Clear all", exact: true });

async function renderChips(props: Partial<Parameters<typeof FilterChips>[0]> = {}) {
  const callbacks = {
    onRemove: vi.fn<(name: string) => void>(),
    onClearConditions: vi.fn<() => void>(),
    onClearAll: vi.fn<() => void>(),
  };
  await render(
    <I18nextProvider i18n={createI18n()}>
      <div className="flex flex-wrap items-center gap-2 p-8">
        <FilterChips
          config={CONFIG}
          values={VALUES}
          filter={undefined}
          labelField={(name) => FIELD_LABELS[name] ?? name}
          labelValue={(_name, value) => VALUE_LABELS[String(value)] ?? String(value)}
          disabled={false}
          {...callbacks}
          {...props}
        />
      </div>
    </I18nextProvider>,
  );
  return callbacks;
}

it("names each applied value in definition order", async () => {
  await renderChips();
  await expect.element(page.getByText("Status: Queued +2", { exact: true })).toBeVisible();
  expect(
    removeButtons()
      .elements()
      .map((button) => button.getAttribute("aria-label")),
  ).toStrictEqual([
    "Remove Title: Ada",
    "Remove Priority: 0",
    "Remove Status: Queued +2",
    "Remove Enabled: Off",
    "Remove Actor: Ada, Grace",
    "Remove Reviewer: Anonymous",
    "Remove Created: 2026-01-01 – 2026-01-31",
    "Remove Updated: 2026-02-01 – To",
    "Remove Deleted: From – 2026-03-31",
  ]);
});

it("removes one field, clears all flat values and shows Clear all only from two chips", async () => {
  const { onRemove, onClearAll } = await renderChips();
  await userEvent.click(
    page.getByRole("button", { name: "Remove Status: Queued +2", exact: true }),
  );
  expect(onRemove).toHaveBeenCalledExactlyOnceWith("status");
  await userEvent.click(clearAll);
  expect(onClearAll).toHaveBeenCalledOnce();
});

it("shows one Conditions chip for a builder query and clears it", async () => {
  const { onClearConditions, onClearAll } = await renderChips({
    values: {},
    filter: {
      combinator: "or",
      rules: [
        { field: "title", operator: "contains", value: "Ada" },
        {
          combinator: "and",
          rules: [
            { field: "priority", operator: "=", value: 1 },
            { field: "enabled", operator: "=", value: true },
          ],
        },
      ],
    },
  });
  await expect.element(page.getByText("Conditions (3)", { exact: true })).toBeVisible();
  expect(removeButtons().elements()).toHaveLength(1);
  await expect.element(clearAll).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Remove Conditions (3)", exact: true }));
  expect(onClearConditions).toHaveBeenCalledOnce();
  expect(onClearAll).not.toHaveBeenCalled();
});

it("renders nothing without applied filters and one chip without Clear all", async () => {
  await renderChips({ values: { title: "Ada" } });
  expect(removeButtons().elements()).toHaveLength(1);
  await expect.element(clearAll).not.toBeInTheDocument();
});

it("commits removal, Conditions and Clear all through the table, keeping the keyword", async () => {
  const fixture = await mountCard({
    search: { q: "First", status: "ready", enabled: false, rank: 0, sort: "-title" },
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await userEvent.click(page.getByRole("button", { name: "Remove Status: Done", exact: true }));
  await expect
    .poll(() => fixture.result().table.search)
    .toStrictEqual({
      q: "First",
      enabled: false,
      rank: 0,
      sort: "-title",
    });
  await userEvent.click(clearAll);
  await expect
    .poll(() => fixture.result().table.search)
    .toStrictEqual({ q: "First", sort: "-title" });
  await expect.element(removeButtons()).not.toBeInTheDocument();
  await fixture.result().table.setSearch({
    filter: {
      combinator: "and",
      rules: [
        { field: "title", operator: "contains", value: "Ada" },
        { field: "priority", operator: "=", value: 0 },
      ],
    },
  });
  await userEvent.click(page.getByRole("button", { name: "Remove Conditions (2)", exact: true }));
  await expect
    .poll(() => fixture.result().table.search)
    .toStrictEqual({ q: "First", sort: "-title" });
});

it("disables every chip action while the filter card holds an unsaved draft", async () => {
  const fixture = await mountCard({ search: { status: "ready", enabled: false } });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "Record title" }), "Unapplied");
  await expect.element(page.getByRole("button", { name: "Remove Status: Done" })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Remove Enabled: No" })).toBeDisabled();
  await expect.element(clearAll).toBeDisabled();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

// The rectangle the Button's coarse `::after` covers, inside its 1px border.
function target(element: Element) {
  const box = element.getBoundingClientRect();
  const after = getComputedStyle(element, "::after");
  const border = Number.parseFloat(getComputedStyle(element).borderTopWidth);
  return {
    left: box.left + border + Number.parseFloat(after.left),
    right: box.right - border - Number.parseFloat(after.right),
    top: box.top + border + Number.parseFloat(after.top),
    bottom: box.bottom - border - Number.parseFloat(after.bottom),
  };
}

it("gives each chip action a 44px coarse target that no neighbour overlaps, also when chips wrap", async () => {
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // A narrow card wraps the chips onto separate rows of the toolbar's start group.
  const fixture = await mountCard({
    search: { status: "ready", enabled: false, rank: 0 },
    width: 420,
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const buttons = [...removeButtons().elements(), clearAll.element()];
  expect(buttons).toHaveLength(4);
  const rows = new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
  expect(rows.size).toBeGreaterThan(1);
  const targets = buttons.map(target);
  for (const box of targets) {
    expect(box.right - box.left).toBeGreaterThanOrEqual(44);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
  }
  for (const [index, box] of targets.entries()) {
    for (const other of targets.slice(index + 1)) {
      const apart =
        box.right <= other.left ||
        other.right <= box.left ||
        box.bottom <= other.top ||
        other.bottom <= box.top;
      expect(apart).toBe(true);
    }
  }
  // Each chip × is still 24px drawn and takes taps across its whole target.
  for (const button of buttons.slice(0, 3)) {
    expect(button.getBoundingClientRect().width).toBe(24);
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    expect(document.elementFromPoint(x - 21, y - 21)).toBe(button);
    expect(document.elementFromPoint(x + 21, y + 21)).toBe(button);
  }
});
