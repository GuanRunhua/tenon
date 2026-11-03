import type { ValidationCause, ValidationErrorMap } from "@tanstack/react-form";

export type ListRevalidation = { name: string; causes: ValidationCause[] };
type FieldMetaSnapshot = {
  errors: readonly unknown[];
  errorMap: ValidationErrorMap;
  isTouched: boolean;
  isValidating: boolean;
  isBlurred: boolean;
};

// Each error slot reruns with the cause that produces it. revalidateLogic runs dynamic validators
// for every submit event, whatever its modes, so an onDynamic error reruns with submit; the rerun
// changes no submission count. Mount and server errors are not rerun: mount runs once and server
// errors belong to submission.
const CAUSES_BY_ERROR_KEY = [
  ["onChange", "change"],
  ["onBlur", "blur"],
  ["onSubmit", "submit"],
  ["onDynamic", "submit"],
] as const satisfies readonly (readonly [keyof ValidationErrorMap, ValidationCause])[];

// Q37: before a move or removal, every touched registered field under a row whose index will
// change and that has errors or is validating is planned to rerun, at its new index, after React
// commits. An untouched field shows no errors and stays untouched: validateField would touch it.
export function planListRevalidation(
  listName: string,
  fieldNames: readonly string[],
  readMeta: (name: string) => FieldMetaSnapshot | undefined,
  nextIndex: (index: number) => number | undefined,
): ListRevalidation[] {
  const plan: ListRevalidation[] = [];
  for (const fieldName of fieldNames) {
    const path = parseRowPath(listName, fieldName);
    if (!path) {
      continue;
    }
    const target = nextIndex(path.index);
    if (target === undefined || target === path.index) {
      continue;
    }
    const meta = readMeta(fieldName);
    if (!meta?.isTouched || (meta.errors.length === 0 && !meta.isValidating)) {
      continue;
    }
    const causes = new Set<ValidationCause>();
    for (const [key, cause] of CAUSES_BY_ERROR_KEY) {
      if (meta.errorMap[key] !== undefined) {
        causes.add(cause);
      }
    }
    if (meta.isValidating) {
      causes.add("change");
      if (meta.isBlurred) {
        causes.add("blur");
      }
    }
    if (causes.size > 0) {
      plan.push({ name: `${listName}[${target}]${path.rest}`, causes: [...causes] });
    }
  }
  return plan;
}

export function moveListIndex(from: number, to: number) {
  return (index: number) => {
    if (index === from) {
      return to;
    }
    if (from < to && index > from && index <= to) {
      return index - 1;
    }
    if (to < from && index >= to && index < from) {
      return index + 1;
    }
    return index;
  };
}

export function removeListIndex(removed: number) {
  return (index: number) => {
    if (index === removed) {
      return undefined;
    }
    return index > removed ? index - 1 : index;
  };
}

// A row's own path or one below it: `items[2]`, `items[2].name`, `items[2].tags[0]`.
function parseRowPath(listName: string, fieldName: string) {
  const prefix = `${listName}[`;
  if (!fieldName.startsWith(prefix)) {
    return undefined;
  }
  const end = fieldName.indexOf("]", prefix.length);
  const digits = fieldName.slice(prefix.length, end);
  if (end === -1 || !/^\d+$/.test(digits)) {
    return undefined;
  }
  const rest = fieldName.slice(end + 1);
  if (rest !== "" && !rest.startsWith(".") && !rest.startsWith("[")) {
    return undefined;
  }
  return { index: Number(digits), rest };
}
