import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_TREE_FIELD_NAMES } from "#/components/tenon/tenon-tree/constants/tenon-tree.constants.ts";
import { createTreeStore } from "#/components/tenon/tenon-tree/utils/tree-store.util.ts";

import { getNodePath, removeCheckedValue } from "./tree-select-value.util.ts";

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

describe("getNodePath", () => {
  it("lists the nodes from the top level to the node, and an unknown key as itself", () => {
    expect(getNodePath(STORE, "pudong").map(({ title }) => title)).toStrictEqual([
      "Head office",
      "East China",
      "Shanghai store",
      "Pudong branch",
    ]);
    expect(getNodePath(STORE, "hq")).toStrictEqual([{ key: "hq", title: "Head office" }]);
    expect(getNodePath(STORE, "guangzhou")).toStrictEqual([
      { key: "guangzhou", title: "guangzhou" },
    ]);
  });
});

describe("removeCheckedValue", () => {
  it("unchecks the node with its branch and the ancestors it completed", () => {
    expect(
      removeCheckedValue(
        STORE,
        ["east", "shanghai", "pudong", "jingan", "suzhou"],
        "pudong",
        "all",
        false,
      ),
    ).toStrictEqual(["jingan", "suzhou"]);
    expect(removeCheckedValue(STORE, ["east"], "east", "parent", false)).toStrictEqual([]);
    expect(
      removeCheckedValue(STORE, ["pudong", "jingan", "suzhou"], "jingan", "child", false),
    ).toStrictEqual(["pudong", "suzhou"]);
  });

  it("removes exactly the key when strict", () => {
    expect(removeCheckedValue(STORE, ["east", "pudong"], "east", "all", true)).toStrictEqual([
      "pudong",
    ]);
  });

  it("drops a key the tree cannot uncheck without touching the rest", () => {
    expect(
      removeCheckedValue(STORE, ["hangzhou", "suzhou", "guangzhou"], "hangzhou", "all", false),
    ).toStrictEqual(["suzhou", "guangzhou"]);
    expect(
      removeCheckedValue(STORE, ["suzhou", "guangzhou"], "guangzhou", "all", false),
    ).toStrictEqual(["suzhou"]);
  });
});
