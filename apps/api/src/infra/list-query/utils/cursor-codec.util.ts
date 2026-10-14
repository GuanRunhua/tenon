import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";

import type { ListSortField } from "#/infra/list-query/types/list-columns.types.ts";
import { listDateTimeSchema } from "@tenon/contracts";
import { TENON_ERRORS, TenonValidationException } from "@tenon/exceptions";

// Only timezone-aware timestamps share the list's ISO instant and exact UTC cursor semantics.
export function isTimestampColumn(column: PgColumn) {
  return (
    (column.columnType === "PgTimestamp" || column.columnType === "PgTimestampString") &&
    "withTimezone" in column &&
    column.withTimezone === true
  );
}

// Cursor values describe a real scalar database position, including enum and UUID constraints.
function createCursorValueSchema(mapping: ListSortField): z.ZodType<string | number | boolean> {
  const column = "sortNulls" in mapping ? mapping.column : mapping;
  if (isTimestampColumn(column)) {
    return "sortNulls" in mapping
      ? z.union([listDateTimeSchema, z.literal("-infinity")])
      : listDateTimeSchema;
  }
  if ("sortNulls" in mapping) {
    throw new Error(`Lowest-null cursor sort requires a timezone timestamp: ${column.name}`);
  }
  if (column.dataType === "string uuid") {
    return z.uuid();
  }
  if (column.dataType === "boolean") {
    return z.boolean();
  }
  if (column.dataType === "number int32") {
    return z.int32();
  }
  if (column.dataType === "number int16") {
    return z.int().min(-32768).max(32767);
  }
  if (column.dataType.startsWith("number")) {
    return column.dataType.startsWith("number int") ? z.int() : z.number();
  }
  if (column.enumValues?.length) {
    return z.enum(column.enumValues);
  }
  if (column.dataType === "string") {
    return z.string();
  }
  throw new Error(`Unsupported cursor sort column: ${column.name}`);
}

// Web-platform primitives preserve Unicode and work in both Node and Workers.
function encodeBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

// Bind an opaque position to its effective sort and reject malformed public payloads at their path.
export function createCursorCodec(sort: string, mapping: ListSortField) {
  const payloadSchema = z.strictObject({
    s: z.literal(sort),
    k: z.tuple([createCursorValueSchema(mapping), z.uuid()]),
  });
  return {
    // Service-selected position metadata is validated before any cursor is issued.
    encode(value: unknown, id: unknown) {
      return encodeBase64Url(JSON.stringify(payloadSchema.parse({ s: sort, k: [value, id] })));
    },
    // Translate every malformed wire position into the established pathful validation error.
    decode(cursor: string, path: "after" | "before") {
      try {
        if (!/^[A-Za-z0-9_-]+$/.test(cursor)) {
          throw new Error("Invalid cursor alphabet");
        }
        const binary = atob(cursor.replaceAll("-", "+").replaceAll("_", "/"));
        const json = new TextDecoder("utf-8", { fatal: true }).decode(
          Uint8Array.from(binary, (char) => char.charCodeAt(0)),
        );
        if (encodeBase64Url(json) !== cursor) {
          throw new Error("Noncanonical cursor");
        }
        const payload = payloadSchema.parse(JSON.parse(json));
        return { value: payload.k[0], id: payload.k[1] };
      } catch (cause) {
        throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
          cause,
          data: { issues: [{ path: [path], code: "INVALID_VALUE" }] },
        });
      }
    },
  };
}
