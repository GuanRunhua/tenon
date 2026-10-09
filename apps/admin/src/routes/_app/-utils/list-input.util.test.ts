import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { userSearchConfig } from "@tenon/contracts";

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
        userSearchConfig,
      ),
    ).toStrictEqual({
      pagination: "offset",
      page: 2,
      pageSize: 20,
      sort: "-createdAt",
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
      userSearchConfig,
    ),
  ).toStrictEqual({
    pagination: "offset",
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
    userSearchConfig,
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
  "rejects unconvertible URL trees and drafts for $date in $timeZone",
  ({ timeZone, date, allowed }) => {
    vi.stubEnv("TZ", timeZone);
    const schema = createListSearchSchema(userSearchConfig);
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
      expect(schema.safeParse(search).success).toBe(isConvertible);
      const draft = { id: "date-group", combinator: "and", rules: [rule] };
      expect(toFilterTree(draft, userSearchConfig.filters).success).toBe(isConvertible);
      expect(getFilterValidation(draft, userSearchConfig.filters)).toStrictEqual({
        "date-group": isConvertible,
        "date-rule": isConvertible,
      });
    }
  },
);

const CONVERTIBLE_BOUNDARIES = BOUNDARY_CASES.flatMap((boundary) =>
  cases
    .filter(({ operator }) => boundary.allowed.includes(operator))
    .map(({ operator }) => ({ ...boundary, operator })),
);
const REJECTED_BOUNDARIES = BOUNDARY_CASES.flatMap((boundary) =>
  cases
    .filter(({ operator }) => !boundary.allowed.includes(operator))
    .map(({ operator }) => ({ ...boundary, operator })),
);
it("retains fourteen convertible and six rejected operation-specific bounds", () => {
  expect(CONVERTIBLE_BOUNDARIES).toHaveLength(14);
  expect(REJECTED_BOUNDARIES).toHaveLength(6);
});
it.each(CONVERTIBLE_BOUNDARIES)(
  "preserves valid $operator $date input in $timeZone",
  ({ timeZone, date, operator }) => {
    vi.stubEnv("TZ", timeZone);
    const search = {
      q: "Ada",
      pageSize: 50,
      filter: {
        combinator: "and",
        rules: [
          { field: "createdAt", operator, value: operator === "between" ? [date, date] : date },
        ],
      },
    };
    expect(createListSearchSchema(userSearchConfig).parse(search)).toStrictEqual(search);
    const input = toListInput(search, userSearchConfig);
    expect(userSearchConfig.offsetInput.safeParse(input).success).toBe(true);
    expect(Object.hasOwn(input, "filter")).toBe(true);
    expect(input.q).toBe("Ada");
    expect(input.pageSize).toBe(50);
  },
);
it.each(REJECTED_BOUNDARIES)(
  "rejects the whole $operator $date query in $timeZone",
  ({ timeZone, date, operator }) => {
    vi.stubEnv("TZ", timeZone);
    const search = {
      q: "Ada",
      status: "active",
      pageSize: 50,
      filter: {
        combinator: "and",
        rules: [
          { field: "createdAt", operator, value: operator === "between" ? [date, date] : date },
        ],
      },
    };
    expect(createListSearchSchema(userSearchConfig).safeParse(search).success).toBe(false);
    expect(() => toListInput(search, userSearchConfig)).toThrow(z.ZodError);
  },
);

it("rejects malformed calendar values before conversion and does not execute broader input from the other URL entries", () => {
  const invalidDates = ["invalid", "2026-02-30", "0000-01-01", "10000-01-01"];
  expect(invalidDates).toHaveLength(4);
  for (const value of invalidDates) {
    const filter = {
      combinator: "and",
      rules: [{ field: "createdAt", operator: ">=", value }],
    };
    const search = { q: "Ada", status: "active", filter };
    expect(createListSearchSchema(userSearchConfig).safeParse(search).success).toBe(false);
    expect(toFilterTree(filter, userSearchConfig.filters).success).toBe(false);
    expect(() => toListInput(search, userSearchConfig)).toThrow(z.ZodError);
  }
});

it("converts ordinary scalar/multi enum and optional calendar bounds into one AND expression", () => {
  vi.stubEnv("TZ", "Australia/Sydney");
  expect(
    toListInput(
      {
        name: "Ada",
        status: ["active", "disabled"],
        "createdAt.from": "2026-10-04",
        "createdAt.to": "2026-10-04",
        q: " Keyword ",
      },
      userSearchConfig,
    ),
  ).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 20,
    sort: "-createdAt",
    q: "Keyword",
    filter: {
      combinator: "and",
      rules: [
        { field: "name", operator: "contains", value: "Ada" },
        { field: "status", operator: "in", value: ["active", "disabled"] },
        {
          field: "createdAt",
          operator: "between",
          value: ["2026-10-03T14:00:00.000Z", "2026-10-04T13:00:00.000Z"],
        },
      ],
    },
  });
  expect(toListInput({ status: "active" }, userSearchConfig).filter?.rules).toStrictEqual([
    { field: "status", operator: "in", value: ["active"] },
  ]);
  expect(
    toListInput({ "createdAt.from": "2026-10-04" }, userSearchConfig).filter?.rules,
  ).toStrictEqual([{ field: "createdAt", operator: ">=", value: "2026-10-03T14:00:00.000Z" }]);
  expect(
    toListInput({ "createdAt.to": "2026-10-04" }, userSearchConfig).filter?.rules,
  ).toStrictEqual([{ field: "createdAt", operator: "<", value: "2026-10-04T13:00:00.000Z" }]);
});
it("keeps a fixed cursor caller's anchors and uses the same local-date expression", () => {
  vi.stubEnv("TZ", "UTC");
  const input = toListInput(
    { after: "anchor", name: "Ada", "createdAt.to": "2026-10-31" },
    userSearchConfig,
    { pagination: "cursor" },
  );
  expect(input).toStrictEqual({
    pagination: "cursor",
    after: "anchor",
    pageSize: 20,
    sort: "-createdAt",
    filter: {
      combinator: "and",
      rules: [
        { field: "name", operator: "contains", value: "Ada" },
        { field: "createdAt", operator: "<", value: "2026-11-01T00:00:00.000Z" },
      ],
    },
  });
  expect(input).not.toHaveProperty("page");
});
