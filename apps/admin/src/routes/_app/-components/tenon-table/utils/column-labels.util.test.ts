import { createColumnHelper } from "@tanstack/react-table";
import { expect, it } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";

import { getColumnLabels } from "./column-labels.util.ts";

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
            valueType: { type: "enum", options: { ready: { label: "common:actions.done" } } },
          },
        }),
      ]),
    }),
  ]);
  const labels = getColumnLabels(columns);
  expect(labels.get("id")?.label).toBe("Identifier");
  expect(labels.get("status")).toEqual({
    isLeaf: true,
    label: undefined,
    enumOptions: { ready: { label: "common:actions.done" } },
  });
  expect(labels.get("group")?.isLeaf).toBe(false);
});
