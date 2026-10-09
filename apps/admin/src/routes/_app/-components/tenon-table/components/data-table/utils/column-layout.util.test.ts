import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";
import {
  getTableSettingsDefaults,
  reconcileTableSettings,
} from "../../../utils/table-settings.util.ts";
import { getTableColumnSizes } from "./column-layout.util.ts";

const HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  { id: string; name: string; email: string; rank: number }
>();

it("shares surplus equally between data columns while keeping display columns fixed", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 200 }),
      HELPER.accessor("email", { size: 200 }),
      HELPER.display({ id: "actions", size: 64, minSize: 64, maxSize: 64 }),
    ]),
  );
  const settings = reconcileTableSettings(defaults, null);
  expect(getTableColumnSizes(defaults, settings, 864)).toStrictEqual({
    name: 400,
    email: 400,
    actions: 64,
  });
  expect(settings.sizes).toStrictEqual({ name: 200, email: 200, actions: 64 });
  expect(getTableColumnSizes(defaults, settings, 300)).toStrictEqual(settings.sizes);
});

it("allows an explicit display growth override while pins still fix its width", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.display({ id: "row-number", size: 100, meta: { grow: true } }),
      HELPER.accessor("name", { size: 100, meta: { grow: false } }),
    ]),
  );
  const settings = reconcileTableSettings(defaults, null);
  expect(getTableColumnSizes(defaults, settings, 500)).toStrictEqual({
    "row-number": 400,
    name: 100,
  });
  expect(
    getTableColumnSizes(
      defaults,
      { ...settings, pinning: { start: ["row-number"], end: [] } },
      500,
    ),
  ).toStrictEqual(settings.sizes);
});

it("keeps very large finite growth weights proportional and bounded", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 100, meta: { grow: 1e308 } }),
      HELPER.accessor("email", { size: 100, meta: { grow: 1e308 } }),
    ]),
  );
  const sizes = getTableColumnSizes(defaults, reconcileTableSettings(defaults, null), 800);
  expect(sizes).toStrictEqual({ name: 400, email: 400 });
  expect(Object.values(sizes).every(Number.isFinite)).toBe(true);
});

it("redistributes weighted growth at caps and honors false, zero, pins, visibility and groups", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.group({
        id: "identity",
        columns: HELPER.columns([
          HELPER.accessor("name", { size: 100, maxSize: 150, meta: { grow: 1 } }),
          HELPER.accessor("email", { size: 100, meta: { grow: 2 } }),
        ]),
      }),
      HELPER.accessor("rank", { size: 100, meta: { grow: false } }),
      HELPER.accessor("id", { size: 100, meta: { grow: 0 } }),
      HELPER.display({ id: "actions", size: 100, meta: { grow: true } }),
    ]),
  );
  const settings = reconcileTableSettings(defaults, { pinning: { start: [], end: ["actions"] } });
  expect(getTableColumnSizes(defaults, settings, 800)).toStrictEqual({
    name: 150,
    email: 350,
    rank: 100,
    id: 100,
    actions: 100,
  });
  const reordered = {
    ...settings,
    order: [...settings.order].reverse(),
    hidden: ["name"],
    pinning: { start: ["email"], end: ["actions"] },
  };
  expect(getTableColumnSizes(defaults, reordered, 800)).toStrictEqual(settings.sizes);
  const weighted = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 100, meta: { grow: true } }),
      HELPER.accessor("email", { size: 100, meta: { grow: 2 } }),
    ]),
  );
  expect(getTableColumnSizes(weighted, reconcileTableSettings(weighted, null), 500)).toStrictEqual({
    name: 200,
    email: 300,
  });
});

it("holds a chosen pixel width while remaining data columns grow, and restores growth at default", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 200 }),
      HELPER.accessor("email", { size: 200 }),
    ]),
  );
  const settings = reconcileTableSettings(defaults, { sizes: { name: 408 } });
  expect(getTableColumnSizes(defaults, settings, 800)).toStrictEqual({ name: 408, email: 392 });
  expect(
    getTableColumnSizes(
      defaults,
      { ...settings, sizes: { name: 200, email: 200 }, resized: [] },
      800,
    ),
  ).toStrictEqual({ name: 400, email: 400 });
});

it("allocates saved effective weights and honors zero and explicit resize intent", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 100, maxSize: 250 }),
      HELPER.accessor("email", { size: 100 }),
      HELPER.display({ id: "actions", size: 96, minSize: 96, maxSize: 96 }),
    ]),
  );
  const settings = reconcileTableSettings(defaults, {
    sizes: { name: 150, actions: 64 },
    resized: [],
    grow: { name: 1, email: 3, actions: 4 },
  });
  expect(getTableColumnSizes(defaults, settings, 796)).toStrictEqual({
    name: 250,
    email: 450,
    actions: 96,
  });
  expect(settings.sizes).toStrictEqual({ name: 150, email: 100, actions: 96 });
  expect(
    getTableColumnSizes(defaults, { ...settings, grow: { ...settings.grow, name: 0 } }, 796),
  ).toStrictEqual({ name: 150, email: 550, actions: 96 });
  expect(getTableColumnSizes(defaults, { ...settings, resized: ["name"] }, 796)).toStrictEqual({
    name: 150,
    email: 550,
    actions: 96,
  });
});
