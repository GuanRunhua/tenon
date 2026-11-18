// A flat row with the rows that name it as their parent nested under `children`.
export type TreeRow<Row> = Row & { children?: TreeRow<Row>[] };

type BuildTreeFields<Row> = { id: keyof Row; parentId: keyof Row };

// String and number IDs match by their text, so a numeric parent ID finds a string ID.
function readId(row: object, field: PropertyKey) {
  const value: unknown = Reflect.get(row, field);
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

// Nests parent-ID rows, such as an organization-unit list, into tree data. Rows keep their fields
// and gain `children` when any row names them as parent; the first row with an ID wins, a row
// without an ID is skipped, a row whose parent is missing (or would close a cycle) becomes a top
// level node, and children keep the rows' order.
export function buildTree<Row extends object>(
  rows: readonly Row[],
  fields: BuildTreeFields<Row>,
): TreeRow<Row>[] {
  const rowsById = new Map<string, Row>();
  for (const row of rows) {
    const id = readId(row, fields.id);
    if (id !== undefined && !rowsById.has(id)) {
      rowsById.set(id, row);
    }
  }
  const findParentId = (id: string) => {
    const row = rowsById.get(id);
    const parentId = row ? readId(row, fields.parentId) : undefined;
    return parentId !== undefined && rowsById.has(parentId) ? parentId : undefined;
  };
  // A row whose parent chain returns to it would never reach the top level.
  const closesCycle = (id: string) => {
    const seen = new Set<string>();
    for (let current = findParentId(id); current !== undefined; current = findParentId(current)) {
      if (current === id) {
        return true;
      }
      if (seen.has(current)) {
        return false;
      }
      seen.add(current);
    }
    return false;
  };
  const rootIds: string[] = [];
  const childIds = new Map<string, string[]>();
  for (const id of rowsById.keys()) {
    const parentId = findParentId(id);
    if (parentId === undefined || closesCycle(id)) {
      rootIds.push(id);
      continue;
    }
    // Each parent keeps one array of child IDs, appended in row order.
    const siblingIds = childIds.get(parentId) ?? [];
    siblingIds.push(id);
    childIds.set(parentId, siblingIds);
  }
  const buildNode = (id: string): TreeRow<Row>[] => {
    const row = rowsById.get(id);
    if (!row) {
      return [];
    }
    const children = (childIds.get(id) ?? []).flatMap(buildNode);
    return [children.length > 0 ? { ...row, children } : { ...row }];
  };
  return rootIds.flatMap(buildNode);
}
