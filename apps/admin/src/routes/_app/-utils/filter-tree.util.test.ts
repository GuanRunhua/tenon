import { expect, it } from "vite-plus/test";

import { userListDefinition } from "@tenon/contracts";

import { countFilterRules, toFilterTree, toQueryBuilder } from "./filter-tree.util.ts";

it("round trips a two-level tree without UI ids or valueSource metadata", () => {
  const tree = {
    combinator: "and",
    rules: [
      { field: "name", operator: "contains", value: "Ada" },
      {
        combinator: "or",
        rules: [{ field: "email", operator: "endsWith", value: "example.test" }],
      },
    ],
  };
  const query = toQueryBuilder(tree, userListDefinition.filters);
  expect(query.id).toBeTruthy();
  expect(countFilterRules(query)).toBe(2);
  const result = toFilterTree(query, userListDefinition.filters);
  expect(result.success && result.data).toStrictEqual(tree);
});
it("cannot apply an empty root, empty subgroup, incomplete rule, deep group or eleven rules", () => {
  const cases = [
    { combinator: "and", rules: [] },
    { combinator: "and", rules: [{ combinator: "or", rules: [] }] },
    { combinator: "and", rules: [{ field: "name", operator: "contains", value: "" }] },
    {
      combinator: "and",
      rules: [
        {
          combinator: "or",
          rules: [
            { combinator: "and", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
          ],
        },
      ],
    },
    {
      combinator: "and",
      rules: Array.from({ length: 11 }, () => ({
        field: "name",
        operator: "contains",
        value: "Ada",
      })),
    },
  ];
  expect(cases).toHaveLength(5);
  for (const query of cases) {
    expect(toFilterTree(query, userListDefinition.filters).success).toBe(false);
  }
});
