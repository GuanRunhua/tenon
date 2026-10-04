import { expect, it } from "vite-plus/test";

import { localeSchema } from "./locale.schema.ts";

it("accepts only the supported account languages", () => {
  expect(localeSchema.options).toStrictEqual(["en", "zh-CN"]);
  for (const locale of localeSchema.options) {
    expect(localeSchema.parse(locale)).toBe(locale);
  }
  for (const locale of ["zh", "zh-TW", "EN", "", null, 1]) {
    expect(localeSchema.safeParse(locale).success).toBe(false);
  }
});
