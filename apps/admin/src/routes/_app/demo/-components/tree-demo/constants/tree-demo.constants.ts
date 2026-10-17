import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";

import type { DemoUnitId } from "../types/tree-demo.types.ts";

// The synthetic organization as its list API returns it: parent-ID rows in display order, names
// in the demo catalog. Hangzhou store is disabled; South China's stores arrive only from its lazy
// read, so the trees start with South China marked `isLeaf: false`.
export const DEMO_UNIT_ROWS = [
  { id: "hq", parentId: null },
  { id: "east", parentId: "hq" },
  { id: "shanghai", parentId: "east" },
  { id: "pudong", parentId: "shanghai" },
  { id: "jingan", parentId: "shanghai" },
  { id: "hangzhou", parentId: "east", disabled: true },
  { id: "suzhou", parentId: "east" },
  { id: "south", parentId: "hq", isLeaf: false },
  { id: "guangzhou", parentId: "south" },
  { id: "shenzhen", parentId: "south" },
] as const satisfies readonly {
  id: DemoUnitId;
  parentId: DemoUnitId | null;
  disabled?: true;
  isLeaf?: false;
}[];

export const LAZY_UNIT_ID = "south" satisfies DemoUnitId;

// The people the list filter example narrows by unit.
export const DEMO_PEOPLE = [
  { id: "zhouJie", unitId: "east" },
  { id: "sunLi", unitId: "shanghai" },
  { id: "wangFang", unitId: "pudong" },
  { id: "liWei", unitId: "jingan" },
  { id: "zhangMin", unitId: "hangzhou" },
  { id: "liuYang", unitId: "suzhou" },
  { id: "chenJing", unitId: "guangzhou" },
  { id: "zhaoLei", unitId: "shenzhen" },
] as const satisfies readonly { id: string; unitId: DemoUnitId }[];

// Long enough to see a lazy row's loading state.
export const LOAD_DELAY_MS = 800;

export const CHECKED_STRATEGIES = [
  "all",
  "parent",
  "child",
] as const satisfies readonly TreeCheckedStrategy[];

// Shanghai store and Suzhou store checked, as each strategy reports them: East China counts as
// fully checked because its other store is disabled.
export const SAMPLE_CHECKED_VALUES = {
  all: ["east", "shanghai", "pudong", "jingan", "suzhou"],
  parent: ["east"],
  child: ["pudong", "jingan", "suzhou"],
} as const satisfies Record<TreeCheckedStrategy, readonly DemoUnitId[]>;
