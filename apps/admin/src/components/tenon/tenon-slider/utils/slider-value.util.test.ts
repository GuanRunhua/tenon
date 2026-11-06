import { expect, it } from "vite-plus/test";

import { isSliderValueInDomain, validateSliderDomain } from "./slider-value.util.ts";

it("rejects invalid domains and out-of-domain values", () => {
  const domains = [
    [0, 10, 3],
    [0, Infinity, 1],
    [0, 1, 0],
    [1, 1, 1],
    [NaN, 100, 1],
  ] as const;
  expect(domains).toHaveLength(5);
  for (const [min, max, step] of domains) {
    expect(() => validateSliderDomain(min, max, step)).toThrow("finite, aligned");
  }
  expect(isSliderValueInDomain([70, 30], 0, 100, 1)).toBe(false);
  expect(isSliderValueInDomain(0.3, 0.1, 0.4, 0.1)).toBe(true);
});

it("rejects large fractional step counts while accepting ordinary decimal roundoff", () => {
  expect(() => validateSliderDomain(0, 200000000000000.5, 1)).toThrow("finite, aligned");
  expect(isSliderValueInDomain(200000000000000.5, 0, 400000000000000, 1)).toBe(false);
  expect(() => validateSliderDomain(0.1, 0.4, 0.1)).not.toThrow();
  expect(isSliderValueInDomain(0.3, 0.1, 0.4, 0.1)).toBe(true);
});
