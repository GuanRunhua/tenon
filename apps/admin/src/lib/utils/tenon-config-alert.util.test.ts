import { expect, it } from "vite-plus/test";

import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";

import { DEFAULT_TENON_CONFIG, resolveTenonConfig } from "./tenon-config.util.ts";

it("defaults to filled icons on the standard surface with foreground titles and merges each leaf", () => {
  expect(DEFAULT_TENON_CONFIG.components).toHaveProperty("alert", {
    isIconFilled: true,
    isSurfaceEmphasized: false,
    isTitleColored: false,
  });
  const enabled = resolveTenonConfig(
    { components: { alert: { isIconFilled: false, isSurfaceEmphasized: true } } },
    { components: { alert: { isIconFilled: undefined, isTitleColored: true } } },
  );
  expect(enabled.components.alert).toStrictEqual({
    isIconFilled: false,
    isSurfaceEmphasized: true,
    isTitleColored: true,
  });
  const disabled = resolveTenonConfig(enabled, {
    components: { alert: { isSurfaceEmphasized: false, isTitleColored: false } },
  });
  expect(disabled.components.alert).toStrictEqual({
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
