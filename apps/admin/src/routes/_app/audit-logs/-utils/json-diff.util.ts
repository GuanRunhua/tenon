// One changed path of a recorded `{ from, to }`; `items` lists a scalar list's added and removed items.
export type JsonDiffEntry =
  | { path: string[]; kind: "changed"; from: unknown; to: unknown }
  | { path: string[]; kind: "added"; to: unknown }
  | { path: string[]; kind: "removed"; from: unknown }
  | { path: string[]; kind: "items"; added: unknown[]; removed: unknown[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isScalarList(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.every((item) => item === null || typeof item !== "object");
}

function isSameJson(first: unknown, second: unknown) {
  return JSON.stringify(first) === JSON.stringify(second);
}

// The changed paths between two recorded JSON values. Objects recurse by key, the new value's keys
// first and then the removed ones; scalar lists compare as sets, like the change list's tags; any
// other difference, including a type change, is one old → new entry.
export function diffJson(from: unknown, to: unknown, path: string[] = []): JsonDiffEntry[] {
  if (isSameJson(from, to)) {
    return [];
  }
  if (isRecord(from) && isRecord(to)) {
    const keys = [
      ...Object.keys(to),
      ...Object.keys(from).filter((key) => !Object.hasOwn(to, key)),
    ];
    return keys.flatMap((key): JsonDiffEntry[] => {
      if (!Object.hasOwn(from, key)) {
        return [{ path: [...path, key], kind: "added", to: to[key] }];
      }
      if (!Object.hasOwn(to, key)) {
        return [{ path: [...path, key], kind: "removed", from: from[key] }];
      }
      return diffJson(from[key], to[key], [...path, key]);
    });
  }
  if (isScalarList(from) && isScalarList(to)) {
    const added = to.filter((item) => !from.some((other) => isSameJson(other, item)));
    const removed = from.filter((item) => !to.some((other) => isSameJson(other, item)));
    // A reorder of the same items is still a change.
    if (added.length || removed.length) {
      return [{ path, kind: "items", added, removed }];
    }
  }
  return [{ path, kind: "changed", from, to }];
}
