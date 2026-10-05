import { afterEach, expect, it, vi } from "vite-plus/test";

import { userListDefinition } from "@tenon/contracts";

import { getFilterValidation, toFilterTree } from "./filter-tree.util.ts";
import { toListInput } from "./list-input.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";
afterEach(() => vi.unstubAllEnvs());
const cases = [
  {
    operator: "<",
    value: "2026-10-04",
    expected: { operator: "<", value: "2026-10-03T14:00:00.000Z" },
  },
  {
    operator: "<=",
    value: "2026-10-04",
    expected: { operator: "<", value: "2026-10-04T13:00:00.000Z" },
  },
  {
    operator: ">",
    value: "2026-10-04",
    expected: { operator: ">=", value: "2026-10-04T13:00:00.000Z" },
  },
  {
    operator: ">=",
    value: "2026-10-04",
    expected: { operator: ">=", value: "2026-10-03T14:00:00.000Z" },
  },
  {
    operator: "between",
    value: ["2026-10-04", "2026-10-04"],
    expected: {
      operator: "between",
      value: ["2026-10-03T14:00:00.000Z", "2026-10-04T13:00:00.000Z"],
    },
  },
];
it("retains all five calendar operators", () => expect(cases).toHaveLength(5));
it.each(cases)(
  "converts $operator around the Sydney daylight-saving boundary",
  ({ operator, value, expected }) => {
    vi.stubEnv("TZ", "Australia/Sydney");
    expect(
      toListInput(
        {
          page: 2,
          status: "active",
          filter: {
            combinator: "and",
            rules: [{ combinator: "or", rules: [{ field: "createdAt", operator, value }] }],
          },
        },
        userListDefinition,
      ),
    ).toStrictEqual({
      page: 2,
      pageSize: 20,
      sort: "-createdAt",
      status: "active",
      filter: {
        combinator: "and",
        rules: [{ combinator: "or", rules: [{ field: "createdAt", ...expected }] }],
      },
    });
  },
);
it("uses local calendar rollover at month end and preserves non-date rules", () => {
  vi.stubEnv("TZ", "Australia/Sydney");
  expect(
    toListInput(
      {
        q: " Ada ",
        filter: {
          combinator: "and",
          rules: [
            { field: "createdAt", operator: "<=", value: "2026-10-31" },
            { field: "name", operator: "contains", value: "Ada" },
          ],
        },
      },
      userListDefinition,
    ),
  ).toStrictEqual({
    page: 1,
    pageSize: 20,
    sort: "-createdAt",
    q: "Ada",
    filter: {
      combinator: "and",
      rules: [
        { field: "createdAt", operator: "<", value: "2026-10-31T13:00:00.000Z" },
        { field: "name", operator: "contains", value: "Ada" },
      ],
    },
  });
});
it("retains calendar years below 100 instead of adding 1900", () => {
  vi.stubEnv("TZ", "UTC");
  const input = toListInput(
    {
      filter: {
        combinator: "and",
        rules: [{ field: "createdAt", operator: ">=", value: "0001-01-01" }],
      },
    },
    userListDefinition,
  );
  expect(input.filter?.rules).toStrictEqual([
    { field: "createdAt", operator: ">=", value: "0001-01-01T00:00:00.000Z" },
  ]);
});

const BOUNDARY_CASES = [
  {
    timeZone: "Australia/Sydney",
    date: "0001-01-01",
    allowed: ["<=", ">"],
  },
  {
    timeZone: "America/Los_Angeles",
    date: "0001-01-01",
    allowed: ["<", "<=", ">", ">=", "between"],
  },
  {
    timeZone: "Australia/Sydney",
    date: "9999-12-31",
    allowed: ["<", "<=", ">", ">=", "between"],
  },
  {
    timeZone: "America/Los_Angeles",
    date: "9999-12-31",
    allowed: ["<", ">="],
  },
];

it("retains all four local-date boundary cases and five date operators", () => {
  expect(BOUNDARY_CASES).toHaveLength(4);
  expect(cases).toHaveLength(5);
});

it.each(BOUNDARY_CASES)(
  "keeps only convertible URL trees and drafts for $date in $timeZone",
  ({ timeZone, date, allowed }) => {
    vi.stubEnv("TZ", timeZone);
    const schema = createListSearchSchema(userListDefinition);
    for (const { operator } of cases) {
      const rule = {
        id: "date-rule",
        field: "createdAt",
        operator,
        value: operator === "between" ? [date, date] : date,
      };
      const filter = {
        combinator: "and",
        rules: [
          { field: "name", operator: "contains", value: "Ada" },
          { combinator: "or", rules: [{ field: rule.field, operator, value: rule.value }] },
        ],
      };
      const search = { q: "Ada", pageSize: 50, filter };
      const isConvertible = allowed.includes(operator);
      expect(schema.parse(search)).toStrictEqual(
        isConvertible ? search : { q: "Ada", pageSize: 50 },
      );
      const draft = { id: "date-group", combinator: "and", rules: [rule] };
      expect(toFilterTree(draft, userListDefinition.filters).success).toBe(isConvertible);
      expect(getFilterValidation(draft, userListDefinition.filters)).toStrictEqual({
        "date-group": isConvertible,
        "date-rule": isConvertible,
      });
      const input = toListInput(search, userListDefinition);
      expect(userListDefinition.input.safeParse(input).success).toBe(true);
      expect(Object.hasOwn(input, "filter")).toBe(isConvertible);
      expect(input.q).toBe("Ada");
      expect(input.pageSize).toBe(50);
    }
  },
);

it("rejects malformed calendar values before conversion and preserves the other URL entries", () => {
  const invalidDates = ["invalid", "2026-02-30", "0000-01-01", "10000-01-01"];
  expect(invalidDates).toHaveLength(4);
  for (const value of invalidDates) {
    const filter = {
      combinator: "and",
      rules: [{ field: "createdAt", operator: ">=", value }],
    };
    expect(createListSearchSchema(userListDefinition).parse({ q: "Ada", filter })).toStrictEqual({
      q: "Ada",
    });
    expect(toFilterTree(filter, userListDefinition.filters).success).toBe(false);
    expect(toListInput({ q: "Ada", filter }, userListDefinition)).toStrictEqual({
      page: 1,
      pageSize: 20,
      sort: "-createdAt",
      q: "Ada",
    });
  }
});
