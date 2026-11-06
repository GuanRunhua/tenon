import { expect, it } from "vite-plus/test";

import type { TenonDescriptionConfig } from "../hooks/use-tenon-form-config.ts";
import { resolveDescriptionConfig } from "./description-config.util.ts";

it.each([
  { type: "text", position: "label-block-end" },
  { type: "text", position: "control-block-end" },
  { type: "tooltip", position: "label-inline-end" },
  { type: "tooltip", position: "control-inline-end" },
] satisfies TenonDescriptionConfig[])("keeps the $type position $position", (description) => {
  expect(resolveDescriptionConfig(undefined, description)).toStrictEqual(description);
});

it("resolves description kinds independently and rejects incompatible explicit configuration", () => {
  expect(
    resolveDescriptionConfig({ type: "text", position: "label-block-end" }, { type: "tooltip" }),
  ).toStrictEqual({ type: "tooltip", position: "label-inline-end" });
  expect(
    resolveDescriptionConfig({ type: "tooltip", position: "control-inline-end" }, { type: "text" }),
  ).toStrictEqual({ type: "text", position: "control-block-end" });
  expect(
    resolveDescriptionConfig({ type: "tooltip", position: "control-inline-end" }, undefined),
  ).toStrictEqual({ type: "tooltip", position: "control-inline-end" });
});

it("rejects dynamically incompatible description pairs without silently changing them", () => {
  const configuration = { type: "text", position: "label-block-end" } satisfies Parameters<
    typeof resolveDescriptionConfig
  >[1];
  Reflect.set(configuration, "position", "control-inline-end");
  expect(() => resolveDescriptionConfig(undefined, configuration)).toThrow(TypeError);
});
