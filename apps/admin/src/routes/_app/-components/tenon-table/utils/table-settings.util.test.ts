import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";

import { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import {
  getTableSettingsDefaults,
  reconcileTableSettings,
  mergeTableSettings,
  getAppliedTablePinning,
  pinTableColumn,
} from "./table-settings.util.ts";

const HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  { id: string; title: string; status: "ready"; added: string }
>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("title", { enableHiding: false, meta: { defaultPin: "start" }, size: 280 }),
  HELPER.accessor("added", { meta: { defaultHidden: true }, size: 900 }),
  HELPER.accessor("status", {
    enablePinning: false,
    meta: { valueType: { type: "enum", options: { ready: { label: "common:actions.done" } } } },
  }),
  HELPER.display({
    id: "actions",
    size: 64,
    minSize: 64,
    maxSize: 64,
    enableHiding: false,
    enableResizing: false,
    meta: { defaultPin: "end" },
  }),
]);
const DEFAULTS = getTableSettingsDefaults(COLUMNS);

it("validates optional growth and header resizing without invalidating legacy settings", () => {
  expect(tableSettingsSchema.parse({ sizes: { title: 320 } })).toStrictEqual({
    sizes: { title: 320 },
  });
  expect(
    tableSettingsSchema.parse({ grow: { title: 0, added: 2 }, enableColumnResizing: false }),
  ).toStrictEqual({ grow: { title: 0, added: 2 }, enableColumnResizing: false });
  const invalid = [-1, Infinity, NaN];
  expect(invalid).toHaveLength(3);
  for (const weight of invalid) {
    expect(tableSettingsSchema.safeParse({ grow: { title: weight } }).success).toBe(false);
  }
});
it("resolves growth and legacy resize intent while preserving an explicit automatic choice", () => {
  const legacy = reconcileTableSettings(DEFAULTS, { sizes: { title: 320 } });
  expect(legacy.grow).toStrictEqual({ title: 1, added: 1, status: 1, actions: 0 });
  expect(legacy.resized).toStrictEqual(["title"]);
  expect(legacy.density).toBe("standard");
  expect(legacy.enableColumnResizing).toBe(true);
  expect(
    reconcileTableSettings(DEFAULTS, { sizes: { title: 320 }, resized: [] }).resized,
  ).toStrictEqual([]);
  const saved = reconcileTableSettings(DEFAULTS, {
    sizes: { title: 320 },
    resized: [],
    grow: { title: 0, status: 2, absent: 3 },
    enableColumnResizing: false,
    density: "compact",
  });
  expect(saved.grow).toStrictEqual({ title: 0, added: 1, status: 2, actions: 0 });
  expect(saved.resized).toStrictEqual([]);
  expect(saved.density).toBe("compact");
  expect(saved.enableColumnResizing).toBe(false);
  expect(
    reconcileTableSettings(DEFAULTS, { resized: ["title", "title", "absent"] }).resized,
  ).toStrictEqual(["title"]);
});
it("retains legacy manual widths for columns absent during a canonical settings save", () => {
  const withoutTitle = getTableSettingsDefaults(
    COLUMNS.filter((column) => column.id === "actions"),
  );
  const legacy = { sizes: { title: 320, actions: 64 } };
  const saved = mergeTableSettings(
    withoutTitle,
    legacy,
    reconcileTableSettings(withoutTitle, legacy),
  );
  expect(saved.sizes?.title).toBe(320);
  expect(saved.grow).toStrictEqual({ actions: 0 });
  const returned = reconcileTableSettings(DEFAULTS, saved);
  expect(returned.resized).toStrictEqual(["title"]);
  expect(returned.sizes.title).toBe(320);
});

it("uses native normalized deep-accessor ids while preserving an explicit id", () => {
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, { profile: { name: string } }>();
  const defaults = getTableSettingsDefaults(
    helper.columns([
      helper.accessor("profile.name", { header: "Name", size: 280 }),
      helper.accessor("profile.name", { id: "explicit.name", header: "Second name" }),
    ]),
  );
  expect(defaults.columns.map((column) => column.id)).toStrictEqual([
    "profile_name",
    "explicit.name",
  ]);
  expect(reconcileTableSettings(defaults, { sizes: { profile_name: 320 } }).sizes).toStrictEqual({
    profile_name: 320,
    "explicit.name": 200,
  });
});
it("derives declaration defaults, enum sizing and bounds from native options", () => {
  expect(reconcileTableSettings(DEFAULTS, null)).toStrictEqual({
    order: ["title", "added", "status", "actions"],
    hidden: ["added"],
    pinning: { start: ["title"], end: ["actions"] },
    sizes: { title: 280, added: 640, status: 144, actions: 64 },
    grow: { title: 1, added: 1, status: 1, actions: 0 },
    resized: [],
    density: "standard",
    enableColumnResizing: true,
  });
});
it("drops removed/renamed ids, inserts new ids after their preceding declaration, and respects flags", () => {
  expect(
    reconcileTableSettings(DEFAULTS, {
      order: ["old-title", "actions", "title", "status"],
      hidden: ["title", "actions", "status", "old-title"],
      pinning: { start: ["status"], end: ["actions"] },
      sizes: { title: 1, status: 9999, removed: 400 },
    }),
  ).toStrictEqual({
    order: ["actions", "title", "added", "status"],
    hidden: ["added", "status"],
    pinning: { start: [], end: ["actions"] },
    sizes: { title: 80, added: 640, status: 640, actions: 64 },
    grow: { title: 1, added: 1, status: 1, actions: 0 },
    resized: ["title", "status"],
    density: "standard",
    enableColumnResizing: true,
  });
});
it("keeps absent ids when current settings are written back", () => {
  const raw = {
    order: ["title", "secret", "status"],
    hidden: ["secret"],
    pinning: { start: ["secret"], end: [] },
    sizes: { secret: 123 },
    density: "comfortable" as const,
  };
  const next = reconcileTableSettings(DEFAULTS, raw);
  const merged = mergeTableSettings(DEFAULTS, raw, {
    ...next,
    order: ["status", "title", "added", "actions"],
  });
  expect(merged.order).toStrictEqual(["status", "title", "secret", "added", "actions"]);
  expect(merged.hidden).toContain("secret");
  expect(merged.pinning?.start).toContain("secret");
  expect(merged.sizes?.secret).toBe(123);
  expect(merged.density).toBe("comfortable");
});
it("caps oversized saved start/end pins on narrow screens without dropping their intent", () => {
  const saved = reconcileTableSettings(DEFAULTS, {
    pinning: { start: ["actions"], end: ["title"] },
  });
  expect(getAppliedTablePinning(saved, 332)).toStrictEqual({
    pinning: { start: ["actions"], end: [] },
    isCapped: true,
  });
});
it("keeps explicitly unpinned Actions unpinned on narrow screens", () => {
  const saved = reconcileTableSettings(DEFAULTS, { pinning: { start: [], end: [] } });
  expect(getAppliedTablePinning(saved, 332)).toStrictEqual({
    pinning: { start: [], end: [] },
    isCapped: false,
  });
});
it("uses reconciled defaults only without saved choices and filters hidden/disallowed pins", () => {
  expect(getAppliedTablePinning(reconcileTableSettings(DEFAULTS, null), 332)).toStrictEqual({
    pinning: { start: [], end: ["actions"] },
    isCapped: true,
  });
  const saved = reconcileTableSettings(DEFAULTS, {
    hidden: ["added"],
    pinning: { start: ["added", "status"], end: ["title"] },
  });
  expect(saved.pinning).toStrictEqual({ start: ["added"], end: ["title"] });
  expect(getAppliedTablePinning(saved, 332)).toStrictEqual({
    pinning: { start: [], end: [] },
    isCapped: true,
  });
});
it("caps the inner pin of the wider section without changing saved choices", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.display({ id: "a", size: 200 }),
      HELPER.display({ id: "b", size: 200 }),
      HELPER.display({ id: "c", size: 200 }),
    ]),
  );
  const saved = reconcileTableSettings(defaults, { pinning: { start: ["a", "b"], end: ["c"] } });
  expect(getAppliedTablePinning(saved, 600)).toStrictEqual({
    pinning: { start: ["a"], end: ["c"] },
    isCapped: true,
  });
  expect(saved.pinning.start).toStrictEqual(["a", "b"]);
  expect(getAppliedTablePinning(saved, 300).pinning).toStrictEqual({
    start: [],
    end: ["c"],
  });
});
it("pins at the inner edge and unpins without changing the manual order", () => {
  const settings = reconcileTableSettings(DEFAULTS, null);
  const pinned = pinTableColumn(settings, "added", "end");
  expect(pinned.pinning.end).toStrictEqual(["added", "actions"]);
  expect(pinTableColumn(pinned, "added", "start").pinning.start).toStrictEqual(["title", "added"]);
  expect(pinTableColumn(pinned, "added", false).order).toStrictEqual(settings.order);
});

it("leaves a third of a phone scrollport free without writing saved pin intent", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.display({ id: "a", size: 200 }),
      HELPER.display({ id: "b", size: 200 }),
      HELPER.display({ id: "c", size: 200 }),
    ]),
  );
  const saved = reconcileTableSettings(defaults, { pinning: { start: ["a", "b"], end: ["c"] } });
  const before = JSON.stringify(saved);
  expect(getAppliedTablePinning(saved, 300)).toStrictEqual({
    pinning: { start: [], end: ["c"] },
    isCapped: true,
  });
  expect(getAppliedTablePinning(saved, 180).pinning).toStrictEqual({ start: [], end: [] });
  expect(JSON.stringify(saved)).toBe(before);
  expect(getAppliedTablePinning(saved, 0).pinning).toStrictEqual(saved.pinning);
  expect(getAppliedTablePinning(saved, 1200).pinning).toStrictEqual(saved.pinning);
});
