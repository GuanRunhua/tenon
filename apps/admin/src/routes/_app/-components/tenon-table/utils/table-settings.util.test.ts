import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";

import {
  getTableSettingsDefaults,
  reconcileTableSettings,
  mergeTableSettings,
  getAppliedTablePinning,
  pinTableColumn,
  resetTableSettings,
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
it("ignores saved pins below 768px, retaining only visible default end pins", () => {
  const saved = reconcileTableSettings(DEFAULTS, {
    pinning: { start: ["actions"], end: ["title"] },
  });
  expect(getAppliedTablePinning(DEFAULTS, saved, false, 332)).toStrictEqual({
    pinning: { start: [], end: ["actions"] },
    isCapped: false,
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
  expect(getAppliedTablePinning(defaults, saved, true, 600)).toStrictEqual({
    pinning: { start: ["a"], end: ["c"] },
    isCapped: true,
  });
  expect(saved.pinning.start).toStrictEqual(["a", "b"]);
  expect(getAppliedTablePinning(defaults, saved, true, 300).pinning).toStrictEqual({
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
it("resets only columns, retaining density when present", () => {
  expect(resetTableSettings({ hidden: ["title"] })).toBeNull();
  expect(resetTableSettings({ hidden: ["title"], density: "compact" })).toStrictEqual({
    density: "compact",
  });
});
