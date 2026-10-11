import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import { localeSchema } from "./locale.schema.ts";
import { localizedTextSchema, localizedTextPatchSchema } from "./localized-text.schema.ts";

it("keeps the finite locale registry and full/patch inference aligned", () => {
  expect(Object.keys(localizedTextSchema.shape)).toStrictEqual(localeSchema.options);
  expect(Object.keys(localizedTextPatchSchema.shape)).toStrictEqual(localeSchema.options);
  expectTypeOf<z.output<typeof localizedTextSchema>>().toEqualTypeOf<{
    en: string;
    "zh-CN"?: string;
  }>();
  expectTypeOf<z.input<typeof localizedTextPatchSchema>>().toEqualTypeOf<{
    en?: string;
    "zh-CN"?: string | null;
  }>();
  expect(localizedTextSchema.parse({ en: "Literal {{name}} $t(other)" })).toStrictEqual({
    en: "Literal {{name}} $t(other)",
  });
  expect(localizedTextPatchSchema.parse({})).toStrictEqual({});
  expect(localizedTextPatchSchema.parse({ "zh-CN": null })).toStrictEqual({ "zh-CN": null });
  expect(localizedTextPatchSchema.safeParse({ en: null }).success).toBe(false);
  expect(localizedTextSchema.safeParse({ en: "Name", "zh-CN": null }).success).toBe(false);
});
