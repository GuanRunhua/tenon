import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { getQuickFilterValues } from "./quick-filter-values.util.ts";

it("retains finite literal values without conflating false, zero, empty string or all with clear", () => {
  expect(getQuickFilterValues(z.enum(["", "all", "ready"]))).toStrictEqual(["", "all", "ready"]);
  expect(getQuickFilterValues(z.boolean())).toStrictEqual([true, false]);
  expect(getQuickFilterValues(z.literal([0, 1]))).toStrictEqual([0, 1]);
});

it("requires explicit values for non-enumerable schemas and validates them without guessing coercions", () => {
  expect(() => getQuickFilterValues(z.number())).toThrow("explicit options");
  expect(getQuickFilterValues(z.number(), [{ value: 0 }, { value: 2 }])).toStrictEqual([0, 2]);
  expect(() => getQuickFilterValues(z.number(), [{ value: "0" }])).toThrow(
    "Invalid quick-filter option",
  );
  expect(() => getQuickFilterValues(z.number().min(1), [{ value: 0 }])).toThrow(
    "Invalid quick-filter option",
  );
  expect(
    getQuickFilterValues(z.string(), undefined, { ready: { label: "common:lists.true" } }),
  ).toStrictEqual(["ready"]);
});
