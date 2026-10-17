import { RiFolder3Line, RiStore2Line } from "@remixicon/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { buildTree } from "#/components/tenon/tenon-tree/utils/build-tree.util.ts";
import type { TreeRow } from "#/components/tenon/tenon-tree/utils/build-tree.util.ts";

import { DEMO_UNIT_ROWS, LAZY_UNIT_ID, LOAD_DELAY_MS } from "../constants/tree-demo.constants.ts";
import type { DemoLoadState, DemoUnit, TreeDemoOptions } from "../types/tree-demo.types.ts";
import { findDemoUnitRow, getDemoUnitPath } from "../utils/demo-unit.util.ts";

// The rows' own ID and name fields; `children`, `isLeaf` and `disabled` keep their defaults.
const UNIT_FIELD_NAMES = { key: "id", title: "name" };

// A folder icon for units with units below them, loaded or not, and a store icon for the rest.
function renderUnitIcon(unit: TreeRow<DemoUnit>) {
  return unit.children || unit.isLeaf === false ? (
    <RiFolder3Line aria-hidden="true" />
  ) : (
    <RiStore2Line aria-hidden="true" />
  );
}

// One example's organization: the props every tree in the Demo shares, unit names and paths for
// its readouts, and South China's read, which takes LOAD_DELAY_MS and fails once when the Demo
// option asks. Each example calls it, so each tree loads South China on its own.
export function useDemoUnits({ showLine, showIcons, failFirstLoad }: TreeDemoOptions) {
  const { t } = useTranslation(["demo"]);
  const [loadState, setLoadState] = useState<DemoLoadState>("idle");
  const failuresLeft = useRef(failFirstLoad ? 1 : 0);
  const getName = useCallback(
    (key: string) => {
      const row = findDemoUnitRow(key);
      return row ? t(`treeDemo.units.${row.id}`) : key;
    },
    [t],
  );
  const toUnit = useCallback(
    (row: (typeof DEMO_UNIT_ROWS)[number]): DemoUnit => ({
      ...row,
      name: t(`treeDemo.units.${row.id}`),
    }),
    [t],
  );
  const treeData = useMemo(
    () =>
      buildTree(DEMO_UNIT_ROWS.filter((row) => row.parentId !== LAZY_UNIT_ID).map(toUnit), {
        id: "id",
        parentId: "parentId",
      }),
    [toUnit],
  );
  const loadChildren = useCallback(
    (unit: DemoUnit) => {
      setLoadState("loading");
      return new Promise<DemoUnit[]>((resolve, reject) => {
        window.setTimeout(() => {
          if (failuresLeft.current > 0) {
            failuresLeft.current -= 1;
            setLoadState("error");
            reject(new Error("Simulated load failure"));
            return;
          }
          setLoadState("loaded");
          resolve(DEMO_UNIT_ROWS.filter((row) => row.parentId === unit.id).map(toUnit));
        }, LOAD_DELAY_MS);
      });
    },
    [toUnit],
  );
  return {
    treeProps: {
      treeData,
      fieldNames: UNIT_FIELD_NAMES,
      loadChildren,
      showLine,
      icon: showIcons ? renderUnitIcon : undefined,
    },
    loadState,
    getName,
    getPathText: (key: string) => getDemoUnitPath(key).map(getName).join(" / "),
  };
}
