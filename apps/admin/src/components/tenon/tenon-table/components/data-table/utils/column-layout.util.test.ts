import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";
import { getTableSettingsDefaults } from "../../../utils/table-settings.util.ts";
import { getFillColumnId } from "./column-layout.util.ts";

const HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  { id: string; name: string; email: string; rank: number }
>();
const DEFAULTS = getTableSettingsDefaults(
  HELPER.columns([
    HELPER.display({ id: "select", size: 400 }),
    HELPER.accessor("name", { size: 200 }),
    HELPER.accessor("email", { size: 280 }),
    HELPER.accessor("rank", { meta: { valueType: "number" } }),
    HELPER.display({ id: "actions", size: 96 }),
  ]),
);
const IDS = ["select", "name", "email", "rank", "actions"];
const UNPINNED = { start: [], end: [] };

it("gives the leftover width to the widest declared data column, never a wider display column", () => {
  expect(getFillColumnId(DEFAULTS, IDS, UNPINNED)).toBe("email");
});

it("keeps the first of equally wide data columns in rendered order", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("name", { size: 200 }),
      HELPER.accessor("email", { size: 200 }),
    ]),
  );
  expect(getFillColumnId(defaults, ["name", "email"], UNPINNED)).toBe("name");
  expect(getFillColumnId(defaults, ["email", "name"], UNPINNED)).toBe("email");
});

it("prefers an explicit fill column, even a narrower display column", () => {
  const defaults = getTableSettingsDefaults(
    HELPER.columns([
      HELPER.accessor("email", { size: 280 }),
      HELPER.display({ id: "notes", size: 120, meta: { fill: true } }),
    ]),
  );
  expect(getFillColumnId(defaults, ["email", "notes"], UNPINNED)).toBe("notes");
  expect(getFillColumnId(defaults, ["email"], UNPINNED)).toBe("email");
});

it("falls back to the last unpinned column when only display columns remain", () => {
  expect(getFillColumnId(DEFAULTS, ["select", "actions"], UNPINNED)).toBe("actions");
});

it("moves the role off a pinned candidate and has none when every column is pinned", () => {
  expect(getFillColumnId(DEFAULTS, IDS, { start: ["email"], end: [] })).toBe("name");
  expect(
    getFillColumnId(DEFAULTS, IDS, { start: ["select"], end: ["name", "email", "rank"] }),
  ).toBe("actions");
  expect(getFillColumnId(DEFAULTS, ["name", "email"], { start: ["name"], end: ["email"] })).toBe(
    undefined,
  );
});
