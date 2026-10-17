import type { TagCondition } from "../types/tenon-form-tag.types.ts";

// Absence is display-only; never normalize canonical external entries while reading them.
export function readTags(value: unknown): readonly string[] {
  return Array.isArray(value) && value.every((entry: unknown) => typeof entry === "string")
    ? value
    : [];
}

// Every exact occurrence is marked, including the first member of a duplicate group.
export function getTagConditions(values: readonly string[]): TagCondition[] {
  const conditions: TagCondition[] = [];
  if (new Set(values).size !== values.length) {
    conditions.push("duplicate");
  }
  if (values.some((value) => value.trim() === "")) {
    conditions.push("empty_string");
  }
  return conditions;
}

// One confirmation or multiline batch yields one append and only preexisting duplicate targets.
export function createTagBatch(values: readonly string[], candidates: readonly string[]) {
  const seen = new Set(values);
  const additions: string[] = [];
  const duplicateValues = new Set<string>();
  let skipped = 0;
  for (const raw of candidates) {
    const value = raw.trim();
    if (!value) {
      continue;
    }
    if (seen.has(value)) {
      skipped += 1;
      if (values.includes(value)) {
        duplicateValues.add(value);
      }
    } else {
      seen.add(value);
      additions.push(value);
    }
  }
  return { additions, skipped, duplicateValues };
}

// Data-derived occurrence keys preserve duplicate rows without persisting a second tag model.
export function getTagEntries(values: readonly string[]) {
  const counts = new Map<string, number>();
  const occurrences = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return values.map((value) => {
    const occurrence = occurrences.get(value) ?? 0;
    occurrences.set(value, occurrence + 1);
    return {
      value,
      key: JSON.stringify([value, occurrence]),
      isDuplicate: (counts.get(value) ?? 0) > 1,
      isBlank: value.trim() === "",
    };
  });
}
