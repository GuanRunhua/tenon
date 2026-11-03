import { expect, it } from "vite-plus/test";

import { moveListIndex, planListRevalidation, removeListIndex } from "./list-revalidation.util.ts";

type MetaOptions = { isTouched?: boolean; isValidating?: boolean; isBlurred?: boolean };
const meta = (
  errorMap: Record<string, unknown>,
  { isTouched = true, isValidating = false, isBlurred = false }: MetaOptions = {},
) => ({
  errors: Object.values(errorMap).filter((error) => error !== undefined),
  errorMap,
  isTouched,
  isValidating,
  isBlurred,
});

it("plans every touched registered field below a shifted row at its new index, and only those", () => {
  const metas = new Map([
    ["items[0]", meta({ onBlur: "row" })],
    ["items[0].name", meta({ onChange: "name" })],
    ["items[0].tags[1]", meta({ onSubmit: "tag" })],
    ["items[2].name", meta({ onBlur: "unshifted" })],
    ["itemsExtra[0].name", meta({ onBlur: "other list" })],
    ["items[x].name", meta({ onBlur: "not an index" })],
    ["items[0]name", meta({ onBlur: "not a member" })],
  ]);
  const plan = planListRevalidation(
    "items",
    [...metas.keys()],
    (name) => metas.get(name),
    moveListIndex(0, 1),
  );
  expect(plan).toStrictEqual([
    { name: "items[1]", causes: ["blur"] },
    { name: "items[1].name", causes: ["change"] },
    { name: "items[1].tags[1]", causes: ["submit"] },
  ]);
});

it("reruns onDynamic errors with submit and leaves untouched fields alone", () => {
  const metas = new Map([
    ["items[0].name", meta({ onDynamic: "dynamic" })],
    ["items[1].name", meta({ onBlur: "blur", onDynamic: "dynamic" })],
    ["items[2].name", meta({ onDynamic: "hidden" }, { isTouched: false })],
  ]);
  const plan = planListRevalidation(
    "items",
    [...metas.keys()],
    (name) => metas.get(name),
    moveListIndex(2, 0),
  );
  expect(plan).toStrictEqual([
    { name: "items[1].name", causes: ["submit"] },
    { name: "items[2].name", causes: ["blur", "submit"] },
  ]);
});

it("reruns pending fields on change, plus blur once blurred, and never mount or server alone", () => {
  const metas = new Map([
    ["order.lines[1].code", meta({}, { isValidating: true, isBlurred: true })],
    ["order.lines[2].code", meta({}, { isValidating: true })],
    ["order.lines[3].code", meta({ onMount: "mount", onServer: "server" })],
    ["order.lines[4].code", meta({})],
  ]);
  const plan = planListRevalidation(
    "order.lines",
    [...metas.keys()],
    (name) => metas.get(name),
    removeListIndex(0),
  );
  expect(plan).toStrictEqual([
    { name: "order.lines[0].code", causes: ["change", "blur"] },
    { name: "order.lines[1].code", causes: ["change"] },
  ]);
});

it("maps indexes through a move in either direction and through a removal", () => {
  expect([0, 1, 2, 3].map(moveListIndex(0, 2))).toStrictEqual([2, 0, 1, 3]);
  expect([0, 1, 2, 3].map(moveListIndex(3, 1))).toStrictEqual([0, 2, 3, 1]);
  expect([0, 1, 2, 3].map(removeListIndex(1))).toStrictEqual([0, undefined, 1, 2]);
});
