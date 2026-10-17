import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_TREE_FIELD_NAMES } from "../constants/tenon-tree.constants.ts";
import type { TreeCheckedStrategy } from "../types/tenon-tree.types.ts";
import {
  getCheckedState,
  getPartiallyCheckedKeys,
  normalizeCheckedKeys,
  resolveCheckedValue,
  toggleCheckedKeys,
} from "./tree-checked.util.ts";
import { addLoadedChildren, createTreeStore } from "./tree-store.util.ts";

type Unit = { key: string; title: string; children?: Unit[]; isLeaf?: boolean; disabled?: boolean };

const UNITS: Unit[] = [
  {
    key: "hq",
    title: "Head office",
    children: [
      {
        key: "east",
        title: "East China",
        children: [
          {
            key: "shanghai",
            title: "Shanghai store",
            children: [
              { key: "pudong", title: "Pudong branch" },
              { key: "jingan", title: "Jing'an branch" },
            ],
          },
          { key: "hangzhou", title: "Hangzhou store", disabled: true },
          { key: "suzhou", title: "Suzhou store" },
        ],
      },
      { key: "south", title: "South China", isLeaf: false },
    ],
  },
];
const STORE = createTreeStore(UNITS, DEFAULT_TREE_FIELD_NAMES, new Map(), true);
const LOADED_STORE = addLoadedChildren(STORE, "south", [
  { key: "guangzhou", title: "Guangzhou store" },
  { key: "shenzhen", title: "Shenzhen store" },
]);
const EAST_BRANCH = ["east", "shanghai", "pudong", "jingan", "suzhou"];

function checkedStates(checkedKeys: readonly string[], keys: readonly string[], isStrict = false) {
  const checked = new Set(checkedKeys);
  const partial = isStrict ? new Set<string>() : getPartiallyCheckedKeys(STORE, checked);
  return keys.map((key) => getCheckedState(key, checked, partial));
}

describe("cascade", () => {
  it("checks a branch, skipping a disabled node, and shows the parents' states", () => {
    const checked = toggleCheckedKeys(STORE, [], "east", true, false);
    expect(checked).toStrictEqual(EAST_BRANCH);
    expect(checkedStates(checked, ["hq", "east", "hangzhou", "south"])).toStrictEqual([
      "indeterminate",
      "checked",
      "unchecked",
      "unchecked",
    ]);
  });

  it("unchecks a leaf and with it every ancestor that was full", () => {
    const checked = toggleCheckedKeys(STORE, EAST_BRANCH, "pudong", false, false);
    expect(checked).toStrictEqual(["jingan", "suzhou"]);
    expect(checkedStates(checked, ["east", "shanghai"])).toStrictEqual([
      "indeterminate",
      "indeterminate",
    ]);
  });

  it("checks a parent once its enabled children are all checked", () => {
    const shanghai = toggleCheckedKeys(STORE, [], "shanghai", true, false);
    expect(toggleCheckedKeys(STORE, shanghai, "suzhou", true, false)).toStrictEqual(EAST_BRANCH);
  });

  it("keeps one entry per node when a leaf and then its parent are checked", () => {
    const leaf = toggleCheckedKeys(STORE, [], "pudong", true, false);
    expect(toggleCheckedKeys(STORE, leaf, "shanghai", true, false)).toStrictEqual([
      "shanghai",
      "pudong",
      "jingan",
    ]);
  });

  it("leaves a disabled node and a disabled node's state alone", () => {
    expect(toggleCheckedKeys(STORE, [], "hangzhou", true, false)).toStrictEqual([]);
    const withDisabled = normalizeCheckedKeys(STORE, ["hangzhou"], false);
    expect(toggleCheckedKeys(STORE, withDisabled, "east", false, false)).toStrictEqual([
      "hangzhou",
    ]);
  });

  it("checks an unloaded folder itself; its children inherit the check once they load", () => {
    const checked = toggleCheckedKeys(STORE, [], "south", true, false);
    expect(checked).toStrictEqual(["south"]);
    expect(normalizeCheckedKeys(LOADED_STORE, checked, false)).toStrictEqual([
      "south",
      "guangzhou",
      "shenzhen",
    ]);
  });
});

describe("strict checking", () => {
  it("checks exactly the clicked node without indeterminate parents", () => {
    const checked = toggleCheckedKeys(STORE, [], "shanghai", true, true);
    expect(checked).toStrictEqual(["shanghai"]);
    expect(checkedStates(checked, ["east", "shanghai", "pudong"], true)).toStrictEqual([
      "unchecked",
      "checked",
      "unchecked",
    ]);
    expect(normalizeCheckedKeys(STORE, ["pudong", "hq", "pudong"], true)).toStrictEqual([
      "hq",
      "pudong",
    ]);
  });

  it("reports the checked nodes whatever the strategy", () => {
    expect(resolveCheckedValue(STORE, ["shanghai", "pudong"], "parent", true)).toStrictEqual([
      "shanghai",
      "pudong",
    ]);
    expect(resolveCheckedValue(STORE, ["shanghai", "pudong"], "child", true)).toStrictEqual([
      "shanghai",
      "pudong",
    ]);
  });
});

describe("checked strategy", () => {
  it.each([
    ["all", EAST_BRANCH],
    ["parent", ["east"]],
    ["child", ["pudong", "jingan", "suzhou"]],
  ] as const)("%s reports the documented keys for a checked region", (strategy, expected) => {
    expect(resolveCheckedValue(STORE, EAST_BRANCH, strategy, false)).toStrictEqual(expected);
  });

  it("reports partly checked branches by their checked nodes", () => {
    const checked = ["jingan", "suzhou"];
    expect(resolveCheckedValue(STORE, checked, "parent", false)).toStrictEqual(checked);
    expect(resolveCheckedValue(STORE, checked, "child", false)).toStrictEqual(checked);
  });

  it("keeps an unloaded checked folder as the child value until it loads", () => {
    expect(resolveCheckedValue(STORE, ["south"], "child", false)).toStrictEqual(["south"]);
    const loaded = normalizeCheckedKeys(LOADED_STORE, ["south"], false);
    expect(resolveCheckedValue(LOADED_STORE, loaded, "child", false)).toStrictEqual([
      "guangzhou",
      "shenzhen",
    ]);
  });

  const STRATEGIES: TreeCheckedStrategy[] = ["all", "parent", "child"];
  it("maps every strategy's value back to the same checked set", () => {
    expect(STRATEGIES).toHaveLength(3);
    const checked = normalizeCheckedKeys(LOADED_STORE, ["shanghai", "suzhou", "guangzhou"], false);
    for (const strategy of STRATEGIES) {
      const value = resolveCheckedValue(LOADED_STORE, checked, strategy, false);
      expect(normalizeCheckedKeys(LOADED_STORE, value, false)).toStrictEqual(checked);
    }
  });

  it("reports a repeated value key once and keeps keys the tree has not loaded", () => {
    expect(normalizeCheckedKeys(STORE, ["pudong", "pudong", "guangzhou"], false)).toStrictEqual([
      "pudong",
      "guangzhou",
    ]);
  });

  it("checks the head office when every enabled region is checked", () => {
    const east = toggleCheckedKeys(STORE, [], "east", true, false);
    const all = toggleCheckedKeys(STORE, east, "south", true, false);
    expect(all.slice(0, 2)).toStrictEqual(["hq", "east"]);
    expect(resolveCheckedValue(STORE, all, "parent", false)).toStrictEqual(["hq"]);
  });
});
