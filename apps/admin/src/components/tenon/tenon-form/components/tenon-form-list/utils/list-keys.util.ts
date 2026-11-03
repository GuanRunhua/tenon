export type ListKeyEntry = { key: string; id: string | number | undefined };
// One List lifetime's UI keys: the last reconciled array, its keys, the order List's own action
// planned before writing, and the identity problems found in the last array and reported so far.
export type ListKeyState = {
  rows: unknown;
  entries: ListKeyEntry[];
  planned: ListKeyEntry[] | undefined;
  problems: string[];
  reported: ReadonlySet<string>;
};

let keySequence = 0;

export function createListKeyState(): ListKeyState {
  return { rows: undefined, entries: [], planned: undefined, problems: [], reported: new Set() };
}

// List's own action records the key order it is about to write; the next array adopts it.
export function planListKeys(state: ListKeyState, planned: ListKeyEntry[]) {
  state.planned = planned;
}

// Each problem is reported once while it lasts, rather than on every edit that clones the array.
export function takeUnreportedProblems(state: ListKeyState) {
  const fresh = state.problems.filter((problem) => !state.reported.has(problem));
  state.reported = new Set(state.problems);
  return fresh;
}

// UI keys are internal to the page and never enter business values.
export function createListKey() {
  keySequence += 1;
  return `tenon-form-list-${keySequence}`;
}

// Keys follow List's own planned writes. Otherwise a known identity keeps its key, a
// length-preserving change is an edit (an unidentified row keeps its positional key, which also
// covers an ID assigned to it), and every other row gets a fresh key rather than a positional guess.
export function reconcileListKeys<Row>(
  state: ListKeyState,
  rows: readonly Row[],
  readKey: (row: Row) => unknown,
  name: string,
): ListKeyEntry[] {
  if (rows === state.rows) {
    return state.entries;
  }
  const problems: string[] = [];
  const seen = new Set<string | number>();
  const ids = rows.map((row, index) => {
    const raw = readKey(row);
    if (raw === null || raw === undefined) {
      return undefined;
    }
    if (!isIdentity(raw)) {
      problems.push(`TenonFormList: ${name}[${index}] has an invalid row key`);
      return undefined;
    }
    if (seen.has(raw)) {
      problems.push(`TenonFormList: ${name}[${index}] repeats row key ${String(raw)}`);
      return undefined;
    }
    seen.add(raw);
    return raw;
  });
  const planned = state.planned;
  const entries =
    planned && planned.length === rows.length
      ? planned.map((entry, index) => ({ key: entry.key, id: ids[index] }))
      : matchEntries(state.entries, ids);
  state.rows = rows;
  state.entries = entries;
  state.planned = undefined;
  state.problems = problems;
  return entries;
}

// Q25: nonempty strings and finite numbers, including zero; 1 and "1" stay distinct.
function isIdentity(value: unknown): value is string | number {
  return (typeof value === "string" && value !== "") || Number.isFinite(value);
}

function matchEntries(
  previous: readonly ListKeyEntry[],
  ids: readonly (string | number | undefined)[],
): ListKeyEntry[] {
  const byId = new Map<string | number, string>();
  for (const entry of previous) {
    if (entry.id !== undefined) {
      byId.set(entry.id, entry.key);
    }
  }
  const isSameLength = ids.length === previous.length;
  const used = new Set<string>();
  return ids.map((id, index) => {
    const prior = isSameLength ? previous[index] : undefined;
    let key = id === undefined ? undefined : byId.get(id);
    if (key === undefined && prior && (prior.id === undefined || prior.id === id)) {
      key = prior.key;
    }
    if (key === undefined || used.has(key)) {
      key = createListKey();
    }
    used.add(key);
    return { key, id };
  });
}
