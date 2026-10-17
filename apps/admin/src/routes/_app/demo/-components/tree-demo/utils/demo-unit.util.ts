import { DEMO_UNIT_ROWS } from "../constants/tree-demo.constants.ts";

// The synthetic API's row for a tree key, including units the browser has not loaded yet.
export function findDemoUnitRow(key: string) {
  return DEMO_UNIT_ROWS.find((row) => row.id === key);
}

// A unit and its ancestors, from the top level down.
export function getDemoUnitPath(key: string): string[] {
  const path: string[] = [];
  for (let row = findDemoUnitRow(key); row; row = findDemoUnitRow(row.parentId ?? "")) {
    path.unshift(row.id);
  }
  return path;
}

// Whether a unit has units below it, loaded or not.
export function isDemoUnitFolder(key: string) {
  return DEMO_UNIT_ROWS.some((row) => row.parentId === key);
}
