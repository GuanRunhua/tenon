import type { TenonDateRange } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";

import type { NormalFilterValue } from "../../../types/list-search.types.ts";

export type NormalFilterModel = {
  retained: Record<string, NormalFilterValue | undefined>;
  text: Record<string, string>;
  number: Record<string, number | null>;
  boolean: Record<string, boolean | null>;
  multiple: Record<string, string[]>;
  date: Record<string, TenonDateRange<string>>;
};
type NormalValues = Readonly<Record<string, NormalFilterValue | undefined>>;

// Fixed-width UTF-16 encoding prevents raw dots/brackets from becoming native form path syntax.
export function encodeFilterName(name: string) {
  let key = "f";
  for (let index = 0; index < name.length; index += 1) {
    key += name.charCodeAt(index).toString(16).padStart(4, "0");
  }
  return key;
}

// Contextual template-literal typing keeps the selected dictionary correlated without a cast.
export function getFilterMemberName<Group extends keyof NormalFilterModel>(
  group: Group,
  key: string,
): `${Group}.${string}` {
  return `${group}.${key}`;
}

// Separate draft domains make each installed member's write channel honest.
export function createNormalFilterModel(
  fields: FilterFields,
  values: NormalValues,
): NormalFilterModel {
  const draft: NormalFilterModel = {
    retained: { ...values },
    text: {},
    number: {},
    boolean: {},
    multiple: {},
    date: {},
  };
  for (const [name, field] of Object.entries(fields)) {
    delete draft.retained[name];
    const key = encodeFilterName(name);
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    switch (field.type) {
      case VALUE_TYPES.TEXT:
        if (value !== undefined && typeof value !== "string") {
          throw new Error("Invalid text");
        }
        draft.text[key] = value ?? "";
        break;
      case VALUE_TYPES.NUMBER:
        if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
          throw new Error("Invalid number");
        }
        draft.number[key] = value ?? null;
        break;
      case VALUE_TYPES.BOOLEAN:
        if (value !== undefined && typeof value !== "boolean") {
          throw new Error("Invalid boolean");
        }
        draft.boolean[key] = value ?? null;
        break;
      case VALUE_TYPES.ENUM:
      case VALUE_TYPES.REFERENCE:
        if (value !== undefined && !Array.isArray(value)) {
          throw new Error("Invalid selection");
        }
        draft.multiple[key] =
          value === undefined
            ? []
            : Array.from(value).map((item: unknown) => {
                if (typeof item !== "string") {
                  throw new Error("Invalid option");
                }
                return item;
              });
        break;
      case VALUE_TYPES.DATE_TIME: {
        if (
          value !== undefined &&
          (typeof value !== "object" || value === null || Array.isArray(value))
        ) {
          throw new Error("Invalid range");
        }
        const from: unknown = value === undefined ? undefined : Reflect.get(value, "from");
        const to: unknown = value === undefined ? undefined : Reflect.get(value, "to");
        if (from !== undefined && typeof from !== "string") {
          throw new Error("Invalid start");
        }
        if (to !== undefined && typeof to !== "string") {
          throw new Error("Invalid end");
        }
        draft.date[key] = { from: from ?? null, to: to ?? null };
      }
    }
  }
  return draft;
}

// Project only configured fields back to existing normal values; never drop zero or false.
export function projectNormalFilters(fields: FilterFields, draft: NormalFilterModel): NormalValues {
  const values = new Map<string, NormalFilterValue | undefined>(Object.entries(draft.retained));
  for (const [name, field] of Object.entries(fields)) {
    const key = encodeFilterName(name);
    switch (field.type) {
      case VALUE_TYPES.TEXT: {
        const value = draft.text[key];
        if (value !== undefined && value !== "") {
          values.set(name, value);
        }
        break;
      }
      case VALUE_TYPES.NUMBER: {
        const value = draft.number[key];
        if (value !== undefined && value !== null) {
          if (!Number.isFinite(value)) {
            throw new Error("Invalid number");
          }
          values.set(name, value);
        }
        break;
      }
      case VALUE_TYPES.BOOLEAN: {
        const value = draft.boolean[key];
        if (value !== undefined && value !== null) {
          values.set(name, value);
        }
        break;
      }
      case VALUE_TYPES.ENUM:
      case VALUE_TYPES.REFERENCE: {
        const value = draft.multiple[key];
        if (value && value.length > 0) {
          values.set(name, value);
        }
        break;
      }
      case VALUE_TYPES.DATE_TIME: {
        const value = draft.date[key];
        if (value && (value.from !== null || value.to !== null)) {
          values.set(name, {
            ...(value.from === null ? {} : { from: value.from }),
            ...(value.to === null ? {} : { to: value.to }),
          });
        }
      }
    }
  }
  return Object.fromEntries(values);
}
