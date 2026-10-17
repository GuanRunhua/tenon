import { expect, it } from "vite-plus/test";

import { DEFAULT_TREE_FIELD_NAMES } from "../constants/tenon-tree.constants.ts";
import { findTypeaheadIndex, searchTree } from "./tree-search.util.ts";
import { addLoadedChildren, createTreeStore } from "./tree-store.util.ts";

type Unit = { key: string; title: string; children?: Unit[]; isLeaf?: boolean };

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
          { key: "suzhou", title: "Suzhou store" },
        ],
      },
      { key: "south", title: "South China", isLeaf: false },
    ],
  },
];
const STORE = createTreeStore(UNITS, DEFAULT_TREE_FIELD_NAMES, new Map(), true);

it("keeps a match with its ancestors, which start expanded", () => {
  const search = searchTree(STORE, "  pudong ");
  expect(search?.query).toBe("pudong");
  expect([...(search?.matchKeys ?? [])]).toStrictEqual(["pudong"]);
  expect([...(search?.visibleKeys ?? [])].toSorted()).toStrictEqual(
    ["east", "hq", "pudong", "shanghai"].toSorted(),
  );
  expect(search?.expandedKeys).toStrictEqual(["hq", "east", "shanghai"]);
});

it("keeps a matching folder's branch, collapsed", () => {
  const search = searchTree(STORE, "shanghai");
  expect([...(search?.visibleKeys ?? [])].toSorted()).toStrictEqual(
    ["east", "hq", "jingan", "pudong", "shanghai"].toSorted(),
  );
  expect(search?.expandedKeys).toStrictEqual(["hq", "east"]);
});

it("matches case-insensitively and finds unloaded nodes only after they load", () => {
  expect([...(searchTree(STORE, "SUZHOU")?.matchKeys ?? [])]).toStrictEqual(["suzhou"]);
  expect(searchTree(STORE, "guangzhou")?.matchKeys.size).toBe(0);
  const loaded = addLoadedChildren(STORE, "south", [
    { key: "guangzhou", title: "Guangzhou store" },
  ]);
  expect([...(searchTree(loaded, "guangzhou")?.matchKeys ?? [])]).toStrictEqual(["guangzhou"]);
});

it("returns no search for a blank value", () => {
  expect(searchTree(STORE, "   ")).toBeNull();
});

const NAMES = [
  "Head office",
  "East China",
  "Shanghai store",
  "Hangzhou store",
  "Suzhou store",
  "South China",
];
const CHINESE_NAMES = ["总公司", "华东区"];

it.each([
  ["moves to the next name with the typed letter", NAMES, 1, ["s"], 2],
  ["cycles when the same letter repeats", NAMES, 2, ["s", "s"], 4],
  ["wraps around", NAMES, 5, ["h"], 0],
  ["matches several letters from the current name", NAMES, 2, ["s", "o"], 5],
  ["ignores case", NAMES, 0, ["E"], 1],
  ["stays when nothing matches", NAMES, 0, ["x"], -1],
  ["needs Chinese characters for Chinese names", CHINESE_NAMES, 0, ["h"], -1],
  ["matches typed Chinese characters", CHINESE_NAMES, 0, ["华"], 1],
] as const)("type-ahead %s", (_case, names, currentIndex, typedKeys, expected) => {
  expect(findTypeaheadIndex(names, currentIndex, typedKeys)).toBe(expected);
});
