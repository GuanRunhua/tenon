import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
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
afterEach(cleanupCard);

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
