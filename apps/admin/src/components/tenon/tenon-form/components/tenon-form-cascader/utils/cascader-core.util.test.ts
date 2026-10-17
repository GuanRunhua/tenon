import { createElement } from "react";
import { expect, it } from "vite-plus/test";

import {
  buildCascaderIndex,
  checkCascaderConfig,
  getCascaderBranchState,
  getCascaderCountIssue,
  getCascaderSelection,
  removeCascaderValue,
  repairCascaderBrowsePath,
  searchCascader,
  toggleCascaderBranch,
  toggleCascaderLeaf,
} from "./cascader-core.util.ts";
import type { CascaderNode, CascaderPrimitive } from "./cascader-core.util.ts";

const rich = createElement("strong", null, "Original rich label");
const tree: readonly CascaderNode[] = [
  {
    value: "world",
    label: rich,
    textValue: "World",
    children: [
      {
        value: "asia",
        label: "Asia",
        children: [
          { value: 0, label: "Zero", children: [] },
          { value: false, label: "False" },
          { value: "", label: "Empty" },
        ],
      },
      { value: "locked", label: "Locked", disabled: true, children: [{ value: 1, label: "One" }] },
      { value: "b", label: "Bee" },
    ],
  },
  { value: "1", label: "String one" },
  {
    value: "all-locked",
    label: "Unavailable branch",
    children: [{ value: "x", label: "Disabled child", disabled: true }],
  },
];
function index() {
  return buildCascaderIndex(tree);
}
function node(value: CascaderPrimitive) {
  const found = index().byValue.get(value);
  if (!found) {
    throw new Error("Missing test node");
  }
  return found;
}
it("preserves exact primitive identity, original option/React labels and full paths", () => {
  const value = index();
  expect(value.byValue.size).toBe(11);
  expect(value.leaves.map((item) => item.value)).toStrictEqual([0, false, "", 1, "b", "1", "x"]);
  expect(value.byValue.get(0)?.isLeaf).toBe(true);
  expect(value.byValue.get(1)?.value).toBe(1);
  expect(value.byValue.get("1")?.value).toBe("1");
  const zero = value.byValue.get(0);
  expect(zero?.path.map((item) => item.value)).toStrictEqual(["world", "asia", 0]);
  expect(zero?.path[0]?.label).toBe(rich);
  expect(zero?.path[0]?.option).toBe(tree[0]);
  expect(zero?.textPath).toBe("World / Asia / Zero");
});
it("inherits disabled ancestry without disabling unrelated nodes or losing data", () => {
  const value = index();
  expect(value.byValue.get(1)?.disabled).toBe(true);
  expect(value.byValue.get(0)?.disabled).toBe(false);
  expect(value.byValue.get("world")?.enabledLeaves).toStrictEqual([0, false, "", "b"]);
  expect(value.byValue.get("all-locked")?.disabled).toBe(false);
  expect(value.byValue.get("all-locked")?.enabledLeaves).toStrictEqual([]);
});
it("reports missing, current branch, duplicate and disabled selections in stored order", () => {
  const values: CascaderPrimitive[] = ["gone", "asia", 1, 0, 0, "gone", false];
  const result = getCascaderSelection(index(), values);
  expect(result.entries.map((item) => [item.value, item.issue, item.disabled])).toStrictEqual([
    ["gone", "missing", false],
    ["asia", "branch", false],
    [1, undefined, true],
    [0, undefined, false],
    [false, undefined, false],
  ]);
  expect(result.duplicates).toStrictEqual([0, "gone"]);
  expect(values).toStrictEqual(["gone", "asia", 1, 0, 0, "gone", false]);
});
it("count includes disabled/missing/branch values and distinct duplicates", () => {
  const values = ["gone", "asia", 1, 0, 0];
  expect(getCascaderCountIssue(values, { maxSelected: 3 })).toBe("max");
  expect(getCascaderCountIssue(values, { minSelected: 4, maxSelected: 4 })).toBeUndefined();
  expect(getCascaderCountIssue([], { minSelected: 1 })).toBe("min");
  expect(
    getCascaderCountIssue([], { minSelected: 0, maxSelected: 0, maxTagCount: 0 }),
  ).toBeUndefined();
});
it("branch coverage uses only its enabled descendants, including empty scope", () => {
  expect(getCascaderBranchState(node("world"), [1, "gone", "world"])).toBe("none");
  expect(getCascaderBranchState(node("world"), [0, 0, 1])).toBe("mixed");
  expect(getCascaderBranchState(node("world"), [0, false, "", "b", 1, "gone"])).toBe("all");
  expect(getCascaderBranchState(node("all-locked"), ["x"])).toBe("unavailable");
  expect(getCascaderBranchState(node(0), [0])).toBe("unavailable");
});
it("mixed batch appends missing leaves in complete tree order and preserves unrelated duplicates", () => {
  const input = ["gone", 1, 0, 0, "asia"];
  const result = toggleCascaderBranch(index(), input, "world");
  expect(result).toStrictEqual({
    values: ["gone", 1, 0, 0, "asia", false, "", "b"],
    changed: true,
    blockedByMaximum: false,
  });
  expect(input).toStrictEqual(["gone", 1, 0, 0, "asia"]);
});
it("all batch removes only enabled descendant scope with every operated duplicate", () => {
  const result = toggleCascaderBranch(
    index(),
    [0, false, "", "b", 0, 1, "gone", "world"],
    "world",
    0,
  );
  expect(result).toStrictEqual({
    values: [1, "gone", "world"],
    changed: true,
    blockedByMaximum: false,
  });
});
it("maximum rejects an entire excessive batch without partial selection or changing semantic scope", () => {
  const value = index();
  const before = ["gone", 0];
  const scope = value.byValue.get("world")?.enabledLeaves;
  const blocked = toggleCascaderBranch(value, before, "world", 4);
  expect(blocked.values).toBe(before);
  expect(blocked.changed).toBe(false);
  expect(blocked.blockedByMaximum).toBe(true);
  expect(value.byValue.get("world")?.enabledLeaves).toBe(scope);
  expect(scope).toStrictEqual([0, false, "", "b"]);
  expect(getCascaderBranchState(node("world"), before)).toBe("mixed");
});
it("exact maximum allows full batch, max zero blocks additions, and external excess stays intact", () => {
  expect(toggleCascaderBranch(index(), [0], "world", 4).values).toStrictEqual([0, false, "", "b"]);
  expect(toggleCascaderLeaf(index(), [], 0, 0).blockedByMaximum).toBe(true);
  const input = [0, false, 1, "gone"];
  const blocked = toggleCascaderLeaf(index(), input, "b", 1);
  expect(blocked.values).toBe(input);
  expect(toggleCascaderLeaf(index(), input, 0, 0).values).toStrictEqual([false, 1, "gone"]);
});
it("leaf removal removes all copies and reselection appends without sorting", () => {
  const value = index();
  const removed = toggleCascaderLeaf(value, [false, 0, 0, "gone"], 0);
  expect(removed.values).toStrictEqual([false, "gone"]);
  expect(toggleCascaderLeaf(value, removed.values, 0).values).toStrictEqual([false, "gone", 0]);
});
it("configured disabled ancestry protects every individual operation while anomaly removal remains explicit", () => {
  const value = index();
  const before = [1, "x", "gone", "asia", 0, "gone"];
  for (const key of [1, "x"]) {
    expect(removeCascaderValue(value, before, key).values).toBe(before);
    expect(toggleCascaderLeaf(value, before, key).values).toBe(before);
  }
  expect(removeCascaderValue(value, before, "gone").values).toStrictEqual([1, "x", "asia", 0]);
  expect(removeCascaderValue(value, before, "asia").values).toStrictEqual([
    1,
    "x",
    "gone",
    0,
    "gone",
  ]);
  expect(toggleCascaderLeaf(value, before, "asia").values).toBe(before);
  expect(toggleCascaderLeaf(value, before, "missing").values).toBe(before);
  expect(toggleCascaderBranch(value, before, "locked").values).toBe(before);
  expect(toggleCascaderBranch(value, before, "all-locked").values).toBe(before);
});
it("minimum validates a removal result and never prevents the removal", () => {
  const removed = toggleCascaderLeaf(index(), [0, 0], 0);
  expect(removed.values).toStrictEqual([]);
  expect(getCascaderCountIssue(removed.values, { minSelected: 1 })).toBe("min");
});
it("search uses trimmed case-insensitive complete textual paths in leaf order without values or parent results", () => {
  const value = index();
  expect(searchCascader(value, "  ASIA  ").map((item) => item.value)).toStrictEqual([0, false, ""]);
  expect(searchCascader(value, "World / Asia / Z").map((item) => item.value)).toStrictEqual([0]);
  expect(searchCascader(value, "false").map((item) => item.value)).toStrictEqual([false]);
  expect(searchCascader(value, "locked").map((item) => item.value)).toStrictEqual([1]);
  expect(searchCascader(value, "0")).toStrictEqual([]);
  expect(searchCascader(value, "   ")).toStrictEqual([]);
  expect(searchCascader(value, "Asia Zero")).toStrictEqual([]);
  expect(searchCascader(value, "ZERO / WORLD")).toStrictEqual([]);
});
it("rename/reparent rebuilds current paths without changing canonical values or rich label identity", () => {
  const stored = [0, "gone", 0];
  const current: CascaderNode[] = [
    {
      value: "new-parent",
      label: rich,
      textValue: "Renamed",
      children: [{ value: 0, label: "Moved" }],
    },
  ];
  const rebuilt = buildCascaderIndex(current);
  expect(getCascaderSelection(rebuilt, stored).entries[0]?.node?.textPath).toBe("Renamed / Moved");
  expect(rebuilt.byValue.get(0)?.path[0]?.label).toBe(rich);
  expect(stored).toStrictEqual([0, "gone", 0]);
  expect(
    getCascaderSelection(
      buildCascaderIndex([
        { value: 0, label: "Now branch", children: [{ value: "new", label: "Child" }] },
      ]),
      stored,
    ).entries[0]?.issue,
  ).toBe("branch");
});
it("browse repair retains only longest valid enabled branch prefix without jumping", () => {
  const value = index();
  expect(repairCascaderBrowsePath(value, ["world", "asia", 0])).toStrictEqual(["world", "asia"]);
  expect(repairCascaderBrowsePath(value, ["world", "locked"])).toStrictEqual(["world"]);
  expect(repairCascaderBrowsePath(value, ["world", "gone", "asia"])).toStrictEqual(["world"]);
  expect(repairCascaderBrowsePath(value, ["asia"])).toStrictEqual([]);
  expect(repairCascaderBrowsePath(value, ["all-locked"])).toStrictEqual(["all-locked"]);
});
it("rejects repeated keys globally, including disabled branches, typed +/-0 and nested duplicates", () => {
  for (const options of [
    [
      { value: 0, label: "Zero" },
      { value: -0, label: "Negative zero" },
    ],
    [{ value: "a", label: "A", disabled: true, children: [{ value: "a", label: "Again" }] }],
  ]) {
    expect(() => buildCascaderIndex(options)).toThrow("globally unique");
  }
});
it("rejects cycles and repeated node references before unbounded traversal", () => {
  const children: CascaderNode[] = [];
  const cycle = { value: "cycle", label: "Cycle", children };
  children.push(cycle);
  expect(() => buildCascaderIndex([cycle])).toThrow("repeat or form a cycle");
  const repeated = { value: "once", label: "Once" };
  expect(() => buildCascaderIndex([repeated, repeated])).toThrow("repeat or form a cycle");
});
it("rejects nonfinite keys and malformed runtime node/children/disabled shapes", () => {
  for (const number of [NaN, Infinity, -Infinity]) {
    expect(() => buildCascaderIndex([{ value: number, label: "Bad" }])).toThrow(
      "finite primitives",
    );
  }
  const bad = { value: "a", label: "A" };
  Reflect.set(bad, "value", null);
  expect(() => buildCascaderIndex([bad])).toThrow("finite primitives");
  const badChildren = { value: "a", label: "A" };
  Reflect.set(badChildren, "children", {});
  expect(() => buildCascaderIndex([badChildren])).toThrow("children must be an array");
  const badDisabled = { value: "a", label: "A" };
  Reflect.set(badDisabled, "disabled", "false");
  expect(() => buildCascaderIndex([badDisabled])).toThrow("disabled must be boolean");
  expect(() => Reflect.apply(buildCascaderIndex, undefined, [{}])).toThrow(
    "options must be an array",
  );
  expect(() => Reflect.apply(buildCascaderIndex, undefined, [[null]])).toThrow(
    "node must be an object",
  );
});
it("requires nonblank explicit text and rich-label text even when search will be off", () => {
  expect(() => buildCascaderIndex([{ value: "a", label: " " }])).toThrow("nonblank");
  expect(() => buildCascaderIndex([{ value: "a", label: "Fallback", textValue: " " }])).toThrow(
    "nonblank",
  );
  expect(() =>
    Reflect.apply(buildCascaderIndex, undefined, [[{ value: "a", label: rich }]]),
  ).toThrow("nonblank");
  expect(
    buildCascaderIndex([{ value: "a", label: rich, textValue: "Rich" }]).byValue.get("a")?.label,
  ).toBe(rich);
});
it("validates finite integer count bounds separately from safe tag folding bounds", () => {
  for (const number of [-1, 0.5, Infinity, NaN]) {
    for (const property of ["minSelected", "maxSelected", "maxTagCount"]) {
      expect(() => checkCascaderConfig({ [property]: number })).toThrow(/nonnegative/);
    }
  }
  expect(() => checkCascaderConfig({ maxTagCount: Number.MAX_SAFE_INTEGER + 1 })).toThrow(
    "safe integer",
  );
  expect(() => checkCascaderConfig({ minSelected: 2, maxSelected: 1 })).toThrow(
    "minimum exceeds maximum",
  );
  expect(() =>
    checkCascaderConfig({ maxTagCount: 0, minSelected: 0, maxSelected: 0 }),
  ).not.toThrow();
});
it("accepts large finite integer count bounds while tag counts remain safe integers", () => {
  const large = 9007199254740992;
  expect(() => checkCascaderConfig({ maxSelected: large })).not.toThrow();
  expect(() => checkCascaderConfig({ minSelected: large, maxSelected: large })).not.toThrow();
  expect(toggleCascaderLeaf(index(), [], 0, large).values).toStrictEqual([0]);
  expect(getCascaderCountIssue([], { minSelected: large })).toBe("min");
});
it("explicitly removes retained NaN occurrences using the same identity as coverage and counts", () => {
  const stored = [NaN, "gone", NaN, 0, -0];
  const current = index();
  expect(getCascaderSelection(current, stored).entries[0]?.issue).toBe("missing");
  expect(getCascaderSelection(current, stored).duplicates).toStrictEqual([NaN, 0]);
  expect(removeCascaderValue(current, stored, NaN).values).toStrictEqual(["gone", 0, -0]);
  expect(removeCascaderValue(current, stored, 0).values).toStrictEqual([NaN, "gone", NaN]);
  expect(stored).toStrictEqual([NaN, "gone", NaN, 0, -0]);
});

it("retains all ordinary large-tree search matches without truncation", () => {
  const groups: CascaderNode[] = Array.from({ length: 100 }, (_, group) => ({
    value: `group-${group}`,
    label: `Group ${group}`,
    children: Array.from({ length: 50 }, (_, leaf) => ({
      value: `item-${group}-${leaf}`,
      label: `Leaf ${leaf}`,
    })),
  }));
  const value = buildCascaderIndex(groups);
  const found = searchCascader(value, "leaf");
  expect(value.byValue.size).toBe(5100);
  expect(found).toHaveLength(5000);
  expect(found[0]?.value).toBe("item-0-0");
  expect(found.at(-1)?.value).toBe("item-99-49");
  const branch = toggleCascaderBranch(value, [], "group-99", 50);
  expect(branch.values).toHaveLength(50);
});
it("works with frozen readonly stored arrays without mutating defaults or unrelated duplicates", () => {
  const before = Object.freeze(["gone", 0, 0]);
  const result = toggleCascaderLeaf(index(), before, false);
  expect(result.values).toStrictEqual(["gone", 0, 0, false]);
  expect(before).toStrictEqual(["gone", 0, 0]);
  expect(getCascaderSelection(index(), before).duplicates).toStrictEqual([0]);
});

import { getCascaderOfferedValues, isCascaderFieldValue } from "./cascader-value.util.ts";
it("native write guard permits retained anomalies and typed leaves but rejects newly introduced branches and wrong shapes", () => {
  type Model = { ids: (string | number | boolean)[]; single: string | null };
  const offeredValues = getCascaderOfferedValues(index(), ["gone", "asia", 1]);
  expect(
    isCascaderFieldValue<Model, "ids">(["gone", "asia", 1, 0, false, ""], {
      multiple: true,
      nullable: false,
      offeredValues,
    }),
  ).toBe(true);
  expect(
    isCascaderFieldValue<Model, "ids">(["world"], {
      multiple: true,
      nullable: false,
      offeredValues,
    }),
  ).toBe(false);
  expect(
    isCascaderFieldValue<Model, "ids">(["new-unknown"], {
      multiple: true,
      nullable: false,
      offeredValues,
    }),
  ).toBe(false);
  expect(
    isCascaderFieldValue<Model, "ids">(0, { multiple: true, nullable: false, offeredValues }),
  ).toBe(false);
  expect(
    isCascaderFieldValue<Model, "single">(null, {
      multiple: false,
      nullable: false,
      offeredValues,
    }),
  ).toBe(false);
  expect(
    isCascaderFieldValue<Model, "single">(null, { multiple: false, nullable: true, offeredValues }),
  ).toBe(true);
  expect(
    isCascaderFieldValue<Model, "ids">([], { multiple: true, nullable: false, offeredValues }),
  ).toBe(true);
});
