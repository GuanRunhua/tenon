import type { ReactNode } from "react";

import type {
  CascaderPrimitive,
  TenonFormCascaderOption,
} from "../../../types/tenon-form-cascader.types.ts";
export type { CascaderPrimitive } from "../../../types/tenon-form-cascader.types.ts";
export type CascaderNode = TenonFormCascaderOption<CascaderPrimitive>;
export type IndexedCascaderNode = {
  readonly option: CascaderNode;
  readonly value: CascaderPrimitive;
  readonly label: ReactNode;
  readonly textValue: string;
  readonly path: readonly IndexedCascaderNode[];
  readonly textPath: string;
  readonly disabled: boolean;
  readonly isLeaf: boolean;
  readonly children: readonly IndexedCascaderNode[];
  readonly enabledLeaves: readonly CascaderPrimitive[];
};
export type CascaderIndex = {
  readonly roots: readonly IndexedCascaderNode[];
  readonly byValue: ReadonlyMap<CascaderPrimitive, IndexedCascaderNode>;
  readonly leaves: readonly IndexedCascaderNode[];
};
export type CascaderSelection = {
  readonly value: CascaderPrimitive;
  readonly node?: IndexedCascaderNode;
  readonly issue?: "missing" | "branch";
  readonly disabled: boolean;
};
export type CascaderEdit = {
  readonly values: readonly CascaderPrimitive[];
  readonly changed: boolean;
  readonly blockedByMaximum: boolean;
};
export type CascaderConfig = { minSelected?: number; maxSelected?: number; maxTagCount?: number };

// Validate the complete supplied tree before deriving any selectable or searchable view.
export function buildCascaderIndex(options: readonly CascaderNode[]): CascaderIndex {
  if (!Array.isArray(options)) {
    throw new Error("Cascader options must be an array");
  }
  const byValue = new Map<CascaderPrimitive, IndexedCascaderNode>();
  const leaves: IndexedCascaderNode[] = [];
  const seen = new WeakSet<object>();
  function visit(
    option: CascaderNode,
    parents: readonly IndexedCascaderNode[],
  ): IndexedCascaderNode {
    if (!option || typeof option !== "object") {
      throw new Error("Cascader node must be an object");
    }
    if (seen.has(option)) {
      throw new Error("Cascader nodes must not repeat or form a cycle");
    }
    seen.add(option);
    const value = option.value;
    if (
      !["string", "number", "boolean"].includes(typeof value) ||
      (typeof value === "number" && !Number.isFinite(value))
    ) {
      throw new Error("Cascader values must be finite primitives");
    }
    if (byValue.has(value)) {
      throw new Error("Cascader values must be globally unique");
    }
    if (option.disabled !== undefined && typeof option.disabled !== "boolean") {
      throw new Error("Cascader disabled must be boolean");
    }
    if (option.children !== undefined && !Array.isArray(option.children)) {
      throw new Error("Cascader children must be an array");
    }
    const textValue = option.textValue === undefined ? option.label : option.textValue;
    if (typeof textValue !== "string" || !textValue.trim()) {
      throw new Error("Cascader nodes require nonblank textValue or a string label");
    }
    const path: IndexedCascaderNode[] = [...parents];
    const children: IndexedCascaderNode[] = [];
    const enabledLeaves: CascaderPrimitive[] = [];
    const node: IndexedCascaderNode = {
      option,
      value,
      label: option.label,
      textValue,
      path,
      textPath: [...parents.map((parent) => parent.textValue), textValue].join(" / "),
      disabled: (parents.at(-1)?.disabled ?? false) || (option.disabled ?? false),
      isLeaf: !option.children?.length,
      children,
      enabledLeaves,
    };
    path.push(node);
    byValue.set(value, node);
    if (node.isLeaf) {
      leaves.push(node);
      if (!node.disabled) {
        enabledLeaves.push(value);
      }
    } else {
      for (const child of option.children ?? []) {
        const indexed = visit(child, path);
        children.push(indexed);
        enabledLeaves.push(...indexed.enabledLeaves);
      }
    }
    return node;
  }
  return { roots: options.map((option) => visit(option, [])), byValue, leaves };
}

// Read-only and editable summaries share original paths, anomaly classification and order.
export function getCascaderSelection(
  index: CascaderIndex,
  values: readonly CascaderPrimitive[],
): {
  readonly entries: readonly CascaderSelection[];
  readonly duplicates: readonly CascaderPrimitive[];
} {
  const seen = new Set<CascaderPrimitive>();
  const duplicates = new Set<CascaderPrimitive>();
  const entries: CascaderSelection[] = [];
  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
      continue;
    }
    seen.add(value);
    const node = index.byValue.get(value);
    entries.push({
      value,
      node,
      issue: getSelectionIssue(node),
      disabled: node?.disabled ?? false,
    });
  }
  return { entries, duplicates: [...duplicates] };
}

function getSelectionIssue(
  node: IndexedCascaderNode | undefined,
): "missing" | "branch" | undefined {
  if (!node) {
    return "missing";
  }
  if (!node.isLeaf) {
    return "branch";
  }
  return undefined;
}

// Limits are configuration failures, while an excessive stored selection stays native invalid data.
export function checkCascaderConfig(config: CascaderConfig): void {
  for (const value of [config.minSelected, config.maxSelected]) {
    if (value !== undefined && (!Number.isFinite(value) || !Number.isInteger(value) || value < 0)) {
      throw new Error("Cascader count bounds must be finite nonnegative integers");
    }
  }
  if (
    config.maxTagCount !== undefined &&
    (!Number.isSafeInteger(config.maxTagCount) || config.maxTagCount < 0)
  ) {
    throw new Error("Cascader tag count must be a nonnegative safe integer");
  }
  if (
    config.minSelected !== undefined &&
    config.maxSelected !== undefined &&
    config.minSelected > config.maxSelected
  ) {
    throw new Error("Cascader minimum exceeds maximum");
  }
}

// Count validation is independent of enabled branch coverage and does not normalize the model.
export function getCascaderCountIssue(
  values: readonly CascaderPrimitive[],
  config: CascaderConfig,
): "min" | "max" | undefined {
  checkCascaderConfig(config);
  const count = new Set(values).size;
  if (config.minSelected !== undefined && count < config.minSelected) {
    return "min";
  }
  if (config.maxSelected !== undefined && count > config.maxSelected) {
    return "max";
  }
  return undefined;
}

// Configured disabled ancestry controls coverage; temporary quota disabling never changes the scope.
export function getCascaderBranchState(
  node: IndexedCascaderNode,
  values: readonly CascaderPrimitive[],
): "none" | "mixed" | "all" | "unavailable" {
  if (node.isLeaf || node.enabledLeaves.length === 0) {
    return "unavailable";
  }
  const selected = new Set(values);
  const count = node.enabledLeaves.filter((value) => selected.has(value)).length;
  if (count === 0) {
    return "none";
  }
  if (count === node.enabledLeaves.length) {
    return "all";
  }
  return "mixed";
}
function unchanged(values: readonly CascaderPrimitive[], blockedByMaximum = false): CascaderEdit {
  return { values, changed: false, blockedByMaximum };
}
// Project all additions before enforcing the maximum; removals always remain possible.
function addCascaderValues(
  values: readonly CascaderPrimitive[],
  scope: readonly CascaderPrimitive[],
  maximum?: number,
): CascaderEdit {
  checkCascaderConfig({ maxSelected: maximum });
  const selected = new Set(values);
  const additions: CascaderPrimitive[] = [];
  for (const value of scope) {
    if (!selected.has(value)) {
      selected.add(value);
      additions.push(value);
    }
  }
  if (!additions.length) {
    return unchanged(values);
  }
  if (maximum !== undefined && selected.size > maximum) {
    return unchanged(values, true);
  }
  return { values: [...values, ...additions], changed: true, blockedByMaximum: false };
}

// Explicit anomaly removal is permitted, but recognized disabled ancestry remains individually locked.
export function removeCascaderValue(
  index: CascaderIndex,
  values: readonly CascaderPrimitive[],
  value: CascaderPrimitive,
): CascaderEdit {
  if (index.byValue.get(value)?.disabled || !values.includes(value)) {
    return unchanged(values);
  }
  return {
    values: values.filter((selected) => !(selected === value || Object.is(selected, value))),
    changed: true,
    blockedByMaximum: false,
  };
}

// A leaf operation writes one complete array and removes every copy only of its operated value.
export function toggleCascaderLeaf(
  index: CascaderIndex,
  values: readonly CascaderPrimitive[],
  value: CascaderPrimitive,
  maximum?: number,
): CascaderEdit {
  const node = index.byValue.get(value);
  if (!node?.isLeaf || node.disabled) {
    return unchanged(values);
  }
  return values.includes(value)
    ? removeCascaderValue(index, values, value)
    : addCascaderValues(values, [value], maximum);
}

// A mixed branch selects its full enabled scope; an all branch cancels only that scope.
export function toggleCascaderBranch(
  index: CascaderIndex,
  values: readonly CascaderPrimitive[],
  value: CascaderPrimitive,
  maximum?: number,
): CascaderEdit {
  const node = index.byValue.get(value);
  if (!node || node.isLeaf || !node.enabledLeaves.length) {
    return unchanged(values);
  }
  if (getCascaderBranchState(node, values) !== "all") {
    return addCascaderValues(values, node.enabledLeaves, maximum);
  }
  const scope = new Set(node.enabledLeaves);
  return {
    values: values.filter((selected) => !scope.has(selected)),
    changed: true,
    blockedByMaximum: false,
  };
}

// Search keeps complete tree order and original React labels; only textual paths participate.
export function searchCascader(
  index: CascaderIndex,
  query: string,
): readonly IndexedCascaderNode[] {
  const normalized = query.trim().toLowerCase();
  return normalized
    ? index.leaves.filter((node) => node.textPath.toLowerCase().includes(normalized))
    : [];
}

// Current-tree replacement trims navigation to the longest valid enabled branch prefix.
export function repairCascaderBrowsePath(
  index: CascaderIndex,
  values: readonly CascaderPrimitive[],
): CascaderPrimitive[] {
  const repaired: CascaderPrimitive[] = [];
  let level = index.roots;
  for (const value of values) {
    const node = level.find((candidate) => candidate.value === value);
    if (!node || node.isLeaf || node.disabled) {
      break;
    }
    repaired.push(value);
    level = node.children;
  }
  return repaired;
}
