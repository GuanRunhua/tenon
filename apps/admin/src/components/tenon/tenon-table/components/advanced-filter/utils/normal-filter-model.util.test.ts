import { expect, it } from "vite-plus/test";

import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";

import {
  createNormalFilterModel,
  encodeFilterName,
  projectNormalFilters,
} from "./normal-filter-model.util.ts";

const FIELDS = {
  "person.name": { type: VALUE_TYPES.TEXT },
  "count[0]": { type: VALUE_TYPES.NUMBER },
  "is.enabled": { type: VALUE_TYPES.BOOLEAN },
  states: { type: VALUE_TYPES.ENUM, values: ["", "ready"] },
  createdAt: { type: VALUE_TYPES.DATE_TIME },
} satisfies FilterFields;
it("encodes raw names injectively without exposing native path punctuation", () => {
  const names = ["person.name", "person[name]", "person_name", "", "😀", "__proto__"];
  const encoded = names.map(encodeFilterName);
  expect(new Set(encoded).size).toBe(names.length);
  expect(encoded.every((name) => /^[a-z0-9]+$/.test(name))).toBe(true);
});
it("round-trips every bound kind and retained criteria once, preserving zero, false and empty enum values", () => {
  const values = {
    "person.name": "Ada",
    "count[0]": 0,
    "is.enabled": false,
    states: [""],
    createdAt: { to: "2026-10-04" },
    hidden: "retained",
  };
  const model = createNormalFilterModel(FIELDS, values);
  expect(model.retained).toStrictEqual({ hidden: "retained" });
  expect(model.number[encodeFilterName("count[0]")]).toBe(0);
  expect(model.boolean[encodeFilterName("is.enabled")]).toBe(false);
  expect(projectNormalFilters(FIELDS, model)).toStrictEqual(values);
});
it("projects empty native values to absence and never borrows prototype members", () => {
  const model = createNormalFilterModel({ ...FIELDS, toString: { type: VALUE_TYPES.TEXT } }, {});
  expect(projectNormalFilters(FIELDS, model)).toStrictEqual({});
  expect(model.text[encodeFilterName("toString")]).toBe("");
  model.text[encodeFilterName("person.name")] = "changed";
  model.date[encodeFilterName("createdAt")] = { from: "2026-10-03", to: null };
  expect(projectNormalFilters(FIELDS, model)).toStrictEqual({
    "person.name": "changed",
    createdAt: { from: "2026-10-03" },
  });
});
