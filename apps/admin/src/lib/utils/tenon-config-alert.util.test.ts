import { expect, it } from "vite-plus/test";

import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";

import { DEFAULT_TENON_CONFIG, resolveTenonConfig } from "./tenon-config.util.ts";

it("defaults every Alert enhancement on and merges false and undefined per leaf", () => {
  expect(DEFAULT_TENON_CONFIG.components).toHaveProperty("alert", {
    isIconFilled: true,
    isSurfaceEmphasized: true,
    isTitleColored: true,
  });
  const config = resolveTenonConfig(
    { components: { alert: { isIconFilled: false, isSurfaceEmphasized: false } } },
    { components: { alert: { isIconFilled: undefined, isTitleColored: false } } },
  );
  expect(config.components.alert).toStrictEqual({
    isIconFilled: false,
    isSurfaceEmphasized: false,
    isTitleColored: false,
  });
});

it("rejects malformed known Alert settings at the finite config boundary", () => {
  const keys = ["isIconFilled", "isSurfaceEmphasized", "isTitleColored"] as const;
  expect(keys).toHaveLength(3);
  for (const key of keys) {
    for (const value of [null, 0, "false"]) {
      expect(
        tenonConfigSchema.safeParse({
          ...DEFAULT_TENON_CONFIG,
          components: {
            ...DEFAULT_TENON_CONFIG.components,
            alert: { ...DEFAULT_TENON_CONFIG.components.alert, [key]: value },
          },
        }).success,
      ).toBe(false);
    }
  }
});
