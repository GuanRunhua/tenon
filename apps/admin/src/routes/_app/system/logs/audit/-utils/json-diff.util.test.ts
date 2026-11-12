import { expect, it } from "vite-plus/test";

import { diffJson } from "./json-diff.util.ts";

it("returns no entries for equal values, including objects whose keys were recorded in another order", () => {
  expect(diffJson({ a: 1, b: [1, 2] }, { a: 1, b: [1, 2] })).toStrictEqual([]);
  expect(diffJson({ a: 1, b: 2 }, { b: 2, a: 1 })).toStrictEqual([]);
});

it("lists a changed scalar, then added keys, then removed keys, at their nested paths", () => {
  expect(diffJson({ a: 1, m: { r: true } }, { a: 2, m: { r: false } })).toStrictEqual([
    { path: ["a"], kind: "changed", from: 1, to: 2 },
    { path: ["m", "r"], kind: "changed", from: true, to: false },
  ]);
  expect(diffJson({ a: 1, b: 2 }, { c: 3, a: 1 })).toStrictEqual([
    { path: ["c"], kind: "added", to: 3 },
    { path: ["b"], kind: "removed", from: 2 },
  ]);
});

it("compares scalar lists as sets and treats a reorder or a type change as one change", () => {
  expect(diffJson({ t: ["x", "y"] }, { t: ["y", "z"] })).toStrictEqual([
    { path: ["t"], kind: "items", added: ["z"], removed: ["x"] },
  ]);
  expect(diffJson(["x", "y"], ["y", "x"])).toStrictEqual([
    { path: [], kind: "changed", from: ["x", "y"], to: ["y", "x"] },
  ]);
  expect(diffJson({ v: [1] }, { v: { a: 1 } })).toStrictEqual([
    { path: ["v"], kind: "changed", from: [1], to: { a: 1 } },
  ]);
  // Lists of objects are not sets: one change.
  expect(diffJson([{ a: 1 }], [{ a: 2 }])).toStrictEqual([
    { path: [], kind: "changed", from: [{ a: 1 }], to: [{ a: 2 }] },
  ]);
});

it("reads the recorded appearance change as three rows", () => {
  const from = { density: "compact", tokens: ["brand"] };
  const to = { density: "comfortable", tokens: ["brand", "panel"], motion: {} };
  expect(diffJson(from, to)).toStrictEqual([
    { path: ["density"], kind: "changed", from: "compact", to: "comfortable" },
    { path: ["tokens"], kind: "items", added: ["panel"], removed: [] },
    { path: ["motion"], kind: "added", to: {} },
  ]);
});
