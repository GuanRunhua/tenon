import { expect, it } from "vite-plus/test";

import { DEFAULT_TREE_FIELD_NAMES } from "../constants/tenon-tree.constants.ts";
import {
  addLoadedChildren,
  createTreeStore,
  getAncestorKeys,
  getDescendantKeys,
  isFolder,
  isUnloaded,
  sortKeysInTreeOrder,
} from "./tree-store.util.ts";

type Unit = { id: string | number; name: string; units?: Unit[]; isLeaf?: boolean; off?: boolean };

const FIELDS = {
  ...DEFAULT_TREE_FIELD_NAMES,
  key: "id",
  title: "name",
  children: "units",
  disabled: "off",
};
const UNITS: Unit[] = [
  {
    id: "hq",
    name: "Head office",
    units: [
      {
        id: "east",
        name: "East China",
        units: [
          { id: "pudong", name: "Pudong branch" },
          { id: "hangzhou", name: "Hangzhou store", off: true },
        ],
      },
      { id: "south", name: "South China", isLeaf: false },
      { id: 7, name: "Numbered", units: [] },
    ],
  },
];

it("reads nodes through the field names and marks isLeaf: false nodes as unloaded folders", () => {
  const store = createTreeStore(UNITS, FIELDS, new Map(), true);
  expect(store.rootKeys).toStrictEqual(["hq"]);
  expect(getDescendantKeys(store, null)).toStrictEqual([
    "hq",
    "east",
    "pudong",
    "hangzhou",
    "south",
    "7",
  ]);
  expect(store.entries.get("east")).toMatchObject({ title: "East China", parentKey: "hq" });
  expect(store.entries.get("hangzhou")?.isDisabled).toBe(true);
  expect(["south", "east", "pudong", "7"].map((key) => isFolder(store, key))).toStrictEqual([
    true,
    true,
    false,
    false,
  ]);
  expect(isUnloaded(store, "south")).toBe(true);
});

it("treats isLeaf: false as a leaf when the tree cannot load children", () => {
  const store = createTreeStore(UNITS, FIELDS, new Map(), false);
  expect([isUnloaded(store, "south"), isFolder(store, "south")]).toStrictEqual([false, false]);
});

it("attaches loaded children, also when the store is rebuilt from the same tree data", () => {
  const loaded = new Map<string, Unit[]>([
    ["south", [{ id: "guangzhou", name: "Guangzhou store" }]],
  ]);
  const rebuilt = createTreeStore(UNITS, FIELDS, loaded, true);
  const added = addLoadedChildren(
    createTreeStore(UNITS, FIELDS, new Map(), true),
    "south",
    loaded.get("south") ?? [],
  );
  for (const store of [rebuilt, added]) {
    expect(store.entries.get("south")?.childKeys).toStrictEqual(["guangzhou"]);
    expect(getAncestorKeys(store, "guangzhou")).toStrictEqual(["south", "hq"]);
  }
});

it("skips a repeated key and a node without a usable key, with their branches", () => {
  const store = createTreeStore(
    [
      { id: "a", name: "First", units: [{ id: "a", name: "Repeated child" }] },
      { id: "a", name: "Repeated", units: [{ id: "b", name: "Lost" }] },
      { name: "No key", units: [{ id: "c", name: "Lost too" }] },
    ],
    FIELDS,
    new Map(),
    false,
  );
  expect(getDescendantKeys(store, null)).toStrictEqual(["a"]);
  expect(store.entries.get("a")?.title).toBe("First");
});

it("sorts keys in tree order and keeps keys the store does not hold after them", () => {
  const store = createTreeStore(UNITS, FIELDS, new Map(), true);
  expect(sortKeysInTreeOrder(store, ["later", "pudong", "hq", "pudong"])).toStrictEqual([
    "hq",
    "pudong",
    "later",
  ]);
});
