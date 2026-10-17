import { expect, it } from "vite-plus/test";

import { buildTree } from "./build-tree.util.ts";

type UnitRow = { id: string | number | null; parentId: string | number | null; name: string };

const UNIT_ROWS: UnitRow[] = [
  { id: "hq", parentId: null, name: "Head office" },
  { id: "east", parentId: "hq", name: "East China" },
  { id: "shanghai", parentId: "east", name: "Shanghai store" },
  { id: "pudong", parentId: "shanghai", name: "Pudong branch" },
  { id: "jingan", parentId: "shanghai", name: "Jing'an branch" },
  { id: "south", parentId: "hq", name: "South China" },
];

it("nests rows under their parents in row order and keeps every field", () => {
  const tree = buildTree(UNIT_ROWS, { id: "id", parentId: "parentId" });
  expect(tree).toStrictEqual([
    {
      id: "hq",
      parentId: null,
      name: "Head office",
      children: [
        {
          id: "east",
          parentId: "hq",
          name: "East China",
          children: [
            {
              id: "shanghai",
              parentId: "east",
              name: "Shanghai store",
              children: [
                { id: "pudong", parentId: "shanghai", name: "Pudong branch" },
                { id: "jingan", parentId: "shanghai", name: "Jing'an branch" },
              ],
            },
          ],
        },
        { id: "south", parentId: "hq", name: "South China" },
      ],
    },
  ]);
});

it("does not change the rows it reads", () => {
  const rows = UNIT_ROWS.map((row) => ({ ...row }));
  buildTree(rows, { id: "id", parentId: "parentId" });
  expect(rows).toStrictEqual(UNIT_ROWS);
  expect(rows.some((row) => "children" in row)).toBe(false);
});

it("makes a row whose parent is missing a top-level node", () => {
  const tree = buildTree(
    [
      { id: "a", parentId: "missing", name: "A" },
      { id: "b", parentId: "a", name: "B" },
    ],
    { id: "id", parentId: "parentId" },
  );
  expect(tree.map((node) => [node.id, node.children?.map((child) => child.id)])).toStrictEqual([
    ["a", ["b"]],
  ]);
});

it("breaks a parent cycle into top-level nodes instead of looping", () => {
  const tree = buildTree(
    [
      { id: "a", parentId: "b", name: "A" },
      { id: "b", parentId: "a", name: "B" },
      { id: "c", parentId: "b", name: "C" },
    ],
    { id: "id", parentId: "parentId" },
  );
  expect(tree.map((node) => [node.id, node.children?.map((child) => child.id)])).toStrictEqual([
    ["a", undefined],
    ["b", ["c"]],
  ]);
});

it("keeps the first row of a repeated ID and skips rows without an ID", () => {
  const tree = buildTree(
    [
      { id: "a", parentId: null, name: "First" },
      { id: "a", parentId: null, name: "Second" },
      { id: null, parentId: null, name: "No ID" },
    ],
    { id: "id", parentId: "parentId" },
  );
  expect(tree.map((node) => node.name)).toStrictEqual(["First"]);
});

it("matches numeric and string IDs by their text", () => {
  const tree = buildTree(
    [
      { id: 1, parentId: null, name: "One" },
      { id: 2, parentId: "1", name: "Two" },
    ],
    { id: "id", parentId: "parentId" },
  );
  expect(tree.map((node) => [node.name, node.children?.map((child) => child.name)])).toStrictEqual([
    ["One", ["Two"]],
  ]);
});
