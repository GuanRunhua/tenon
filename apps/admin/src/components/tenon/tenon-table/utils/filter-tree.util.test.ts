import { expect, it } from "vite-plus/test";

import { userSearchConfig, VALUE_TYPES } from "@tenon/contracts";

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
  const query = toQueryBuilder(tree, userSearchConfig.filters);
  expect(query.id).toBeTruthy();
  expect(countFilterRules(query)).toBe(2);
  const result = toFilterTree(query, userSearchConfig.filters);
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
    expect(toFilterTree(query, userSearchConfig.filters).success).toBe(false);
  }
});

it("seeds fresh RQB identities for each opening and keeps simple AND expressions as trees", () => {
  const tree = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["active", "deleted"] }],
  };
  const first = toQueryBuilder(tree, userSearchConfig.filters);
  const reopened = toQueryBuilder(tree, userSearchConfig.filters);
  expect(first.id).not.toBe(reopened.id);
  expect(first.rules[0]?.id).not.toBe(reopened.rules[0]?.id);
  expect(toFilterTree(first, userSearchConfig.filters).success).toBe(true);
  const result = toFilterTree(first, userSearchConfig.filters);
  expect(result.success && result.data).toStrictEqual(tree);
});

it("round trips reference membership and exclusion through RQB drafts", () => {
  const fields = { actorId: { type: VALUE_TYPES.REFERENCE } } as const;
  const actorIds = ["019a17e4-3c4b-7000-8000-000000000001", "019a17e4-3c4b-7000-8000-000000000002"];
  const tree = {
    combinator: "or",
    rules: [
      { field: "actorId", operator: "in", value: actorIds },
      { field: "actorId", operator: "notIn", value: [actorIds[0]] },
    ],
  };
  const result = toFilterTree(toQueryBuilder(tree, fields), fields);
  expect(result.success && result.data).toStrictEqual(tree);
  const empty = toQueryBuilder(tree, fields);
  const [first] = empty.rules;
  if (!first || "rules" in first) {
    throw new Error("Missing reference rule");
  }
  expect(toFilterTree({ ...empty, rules: [{ ...first, value: [] }] }, fields).success).toBe(false);
});
