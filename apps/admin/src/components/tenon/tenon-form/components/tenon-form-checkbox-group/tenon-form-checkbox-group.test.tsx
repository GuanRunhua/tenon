import { expect, it } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import {
  checkCheckboxGroupOptions,
  checkCheckboxGroupBounds,
  getCheckboxCountFailure,
} from "./tenon-form-checkbox-group.tsx";

const i18n = createI18n();

it("rejects duplicate/nonfinite option config and invalid bounds explicitly; default errors are bilingual", async () => {
  await i18n.loadLanguages("zh-CN");
  expect(() =>
    checkCheckboxGroupOptions([
      { value: 0, label: "zero" },
      { value: -0, label: "negative zero" },
    ]),
  ).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupOptions([{ value: NaN, label: "bad" }])).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupOptions([{ value: Infinity, label: "bad" }])).toThrow(
    /Checkbox group/,
  );
  expect(() =>
    checkCheckboxGroupOptions<string | number>([
      { value: 1, label: "one" },
      { value: "1", label: "string" },
    ]),
  ).not.toThrow();
  for (const bad of [-1, 1.2, NaN, Infinity]) {
    expect(() => checkCheckboxGroupBounds(bad)).toThrow(/Checkbox group/);
  }
  expect(() => checkCheckboxGroupBounds(2, 1)).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupBounds(0, 0)).not.toThrow();
  expect(getCheckboxCountFailure([], 1, 2, i18n.getFixedT("zh-CN", "common"))).toContain("至少");
  expect(
    getCheckboxCountFailure([0, false, "", 1, "1", 1], 0, 4, i18n.getFixedT("en", "common")),
  ).toContain("no more than 4");
});
