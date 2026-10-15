import { getBy } from "@tanstack/react-form";

import type { TenonFormDependencyValues } from "../../../types/tenon-form-dependency.types.ts";

// Native reads preserve null ancestors; wildcard absence only affects the array parent.
export function readDependencyValue(model: unknown, name: string): unknown {
  const wildcardIndex = name.indexOf("[*]");
  if (wildcardIndex === -1) {
    const value: unknown = getBy(model, name);
    return value;
  }
  if (name.includes("[*]", wildcardIndex + 3)) {
    throw new Error("Dependency paths support at most one array wildcard.");
  }
  const parent: unknown = wildcardIndex === 0 ? model : getBy(model, name.slice(0, wildcardIndex));
  if (!Array.isArray(parent)) {
    return [];
  }
  const rows: readonly unknown[] = parent;
  const tail = name.slice(wildcardIndex + 3).replace(/^\./, "");
  return Array.from(rows, (row) => {
    const value: unknown = tail === "" ? row : getBy(row, tail);
    return value;
  });
}

// Compare only selected positions; whole arrays and objects keep native reference identity.
export function areDependencyValuesEqual(name: string, left: unknown, right: unknown): boolean {
  if (!name.includes("[*]")) {
    return Object.is(left, right);
  }
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }
  const leftValues: readonly unknown[] = left;
  const rightValues: readonly unknown[] = right;
  for (let index = 0; index < leftValues.length; index += 1) {
    if (!Object.is(leftValues[index], rightValues[index])) {
      return false;
    }
  }
  return true;
}

// Verify every own result key against the same trusted model snapshot before narrowing.
function isDependencySelection<
  Model,
  Names extends readonly (keyof TenonFormDependencyValues<Model> & string)[],
>(
  model: Model,
  names: Names,
  selection: Record<string, unknown>,
): selection is Pick<TenonFormDependencyValues<Model>, Names[number]> {
  return names.every(
    (name) =>
      Object.hasOwn(selection, name) &&
      areDependencyValuesEqual(name, selection[name], readDependencyValue(model, name)),
  );
}

// Construct a path-keyed view without asserting an unverified generic record shape.
export function readDependencySelection<
  Model,
  Names extends readonly (keyof TenonFormDependencyValues<Model> & string)[],
>(model: Model, names: Names): Pick<TenonFormDependencyValues<Model>, Names[number]> {
  const selection: Record<string, unknown> = {};
  for (const name of names) {
    Object.defineProperty(selection, name, {
      value: readDependencyValue(model, name),
      enumerable: true,
      configurable: true,
    });
  }
  if (!isDependencySelection(model, names, selection)) {
    throw new Error("Dependency selection does not match the model snapshot.");
  }
  return selection;
}
