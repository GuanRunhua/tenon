import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { createSearchConfig, roleSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { createTableColumns } from "../factories/table-columns.factory.ts";
import type { TENON_TABLE_FEATURES } from "../tenon-table.tsx";
import { getColumnLabels } from "./column-labels.util.ts";

it("matches native deep-accessor column ids and retains explicit ids", () => {
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, { profile: { name: string } }>();
  const labels = getColumnLabels(
    helper.columns([
      helper.accessor("profile.name", { header: "Name" }),
      helper.accessor("profile.name", { id: "explicit.name", header: "Second name" }),
    ]),
  );
  expect(labels.get("profile_name")?.label).toBe("Name");
  expect(labels.get("profile.name")).toStrictEqual({
    id: "profile_name",
    isLeaf: true,
    label: "Name",
    enumOptions: undefined,
  });
  expect(labels.get("profile.name")).toBe(labels.get("profile_name"));
  expect(labels.get("explicit.name")?.label).toBe("Second name");
});

it("retains generated dotted field capabilities and presentation under the native column id", () => {
  const config = createSearchConfig({
    item: z.object({ id: z.string(), "legacy.phase": z.enum(["ready"]) }),
    fields: { "legacy.phase": { valueType: VALUE_TYPES.ENUM, search: true, sort: true } },
    defaultSort: "legacy.phase",
  });
  const columns = createTableColumns(config, {
    "legacy.phase": {
      header: "Phase",
      enumOptions: { ready: { label: "common:actions.done" } },
      meta: { search: false },
    },
  });
  const labels = getColumnLabels(columns);
  expect(labels.get("legacy.phase")).toBe(labels.get("legacy_phase"));
  expect(labels.get("legacy.phase")?.search).toBe(false);
});
it("reads string labels and enum metadata from complete nested column definitions", () => {
  const helper = createColumnHelper<
    typeof TENON_TABLE_FEATURES,
    { id: string; status: "ready" | null }
  >();
  const columns = helper.columns([
    helper.group({
      id: "group",
      header: "Group",
      columns: helper.columns([
        helper.accessor("id", { header: "Identifier" }),
        helper.accessor("status", {
          header: () => "Custom status",
          meta: {
            label: "Declared status",
            valueType: { type: "enum", options: { ready: { label: "common:actions.done" } } },
          },
        }),
      ]),
    }),
  ]);
  const labels = getColumnLabels(columns);
  expect(labels.get("id")?.label).toBe("Identifier");
  expect(labels.get("status")).toEqual({
    id: "status",
    isLeaf: true,
    label: "Declared status",
    enumOptions: { ready: { label: "common:actions.done" } },
  });
  expect(labels.get("group")?.isLeaf).toBe(false);
});

it("labels the raw Role name map column by its field key", () => {
  const labels = getColumnLabels(
    createTableColumns(roleSearchConfig, { name: { header: "Name" } }),
  );
  expect(labels.get("name")?.id).toBe("name");
  expect(labels.get("name")?.label).toBe("Name");
});
