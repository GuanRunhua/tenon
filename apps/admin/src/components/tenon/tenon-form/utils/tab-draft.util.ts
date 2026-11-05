import { getBy, makePathArray } from "@tanstack/react-form";

// What a page tab draft reads from and writes to a native form.
type DraftFieldsForm = {
  store: { get: () => { values: unknown; fieldMeta: unknown } };
  fieldInfo: Record<string, unknown>;
  setFieldValue(name: string, value: unknown): void;
};

// An array is kept whole, so a changed element records the path of its outermost array.
function getRecordedPath(name: string) {
  const index = name.indexOf("[");
  return index < 0 ? name : name.slice(0, index);
}

function isWithin(ancestor: string, path: string) {
  return path.startsWith(`${ancestor}.`) || path.startsWith(`${ancestor}[`);
}

function isMountedField(info: unknown) {
  return typeof info === "object" && info !== null && "instance" in info && Boolean(info.instance);
}

function isChangedField(fieldMeta: unknown, name: string) {
  if (typeof fieldMeta !== "object" || fieldMeta === null) {
    return false;
  }
  const meta: unknown = Reflect.get(fieldMeta, name);
  return (
    typeof meta === "object" && meta !== null && "isDefaultValue" in meta && !meta.isDefaultValue
  );
}

// Whether every segment of the path exists in the latest values, such as an object a newer
// record still has.
function hasValuePath(values: unknown, path: string) {
  let current = values;
  for (const segment of makePathArray(path)) {
    if (typeof current !== "object" || current === null || !(segment in current)) {
      return false;
    }
    current = Reflect.get(current, segment);
  }
  return true;
}

// The mounted fields that differ from their defaults, by their outermost recorded path, with the
// values they hold now. Unchanged fields stay out, so a replay leaves their newer data alone.
export function readChangedFields(form: DraftFieldsForm): ReadonlyMap<string, unknown> {
  const { values, fieldMeta } = form.store.get();
  const changed = new Set(
    Object.entries(form.fieldInfo)
      .filter(([name, info]) => isMountedField(info) && isChangedField(fieldMeta, name))
      .map(([name]) => getRecordedPath(name)),
  );
  const outermost = [...changed]
    .filter((path) => ![...changed].some((other) => isWithin(other, path)))
    .sort();
  return new Map(outermost.map((path) => [path, getBy(values, path)]));
}

// Replays recorded fields over the form's current values as user changes, so they read dirty and
// validate as edits do. A field the form no longer has, by registration or by value, is skipped.
export function writeChangedFields(form: DraftFieldsForm, fields: ReadonlyMap<string, unknown>) {
  const { values } = form.store.get();
  for (const [path, value] of fields) {
    if (path in form.fieldInfo || hasValuePath(values, path)) {
      form.setFieldValue(path, value);
    }
  }
}
