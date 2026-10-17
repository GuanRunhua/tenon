export type DemoUnitId =
  | "hq"
  | "east"
  | "shanghai"
  | "pudong"
  | "jingan"
  | "hangzhou"
  | "suzhou"
  | "south"
  | "guangzhou"
  | "shenzhen";

// One unit as the examples pass it to the trees: an API row with its translated name.
export type DemoUnit = {
  id: DemoUnitId;
  parentId: DemoUnitId | null;
  name: string;
  disabled?: true;
  isLeaf?: false;
};

export type TreeDemoStage = "tree" | "tree-select";

// The Demo options every example follows.
export type TreeDemoOptions = {
  showLine: boolean;
  showIcons: boolean;
  // South China's first read fails, so the row's error and Retry show.
  failFirstLoad: boolean;
};

// South China's read, as the lazy example reports it.
export type DemoLoadState = "idle" | "loading" | "error" | "loaded";
