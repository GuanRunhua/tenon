import { and, asc, desc, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { z } from "zod";

import { VALUE_TYPES } from "@tenon/contracts";
import type { SearchConfig, LIST_PAGINATION } from "@tenon/contracts";

import type { ListColumns } from "./types/list-columns.types.ts";
import type { CursorCallbacks, ListQueryInput, OffsetCallbacks } from "./types/list-query.types.ts";
import { createCursorCodec, isTimestampColumn } from "./utils/cursor-codec.util.ts";
import {
  compileFilterTree,
  compileKeyword,
  getKeywordMapping,
  getListColumn,
} from "./utils/filter-compiler.util.ts";

// PostgreSQL text operators accept text-family columns, including declared text enums, not native enums.
function isTextColumn(column: PgColumn) {
  return ["PgText", "PgVarchar", "PgChar"].includes(column.columnType);
}

// An empty list reads page 1 and a page past the end reads the last one; in-memory lists share it.
export function getOffsetPagination(requestedPage: number, pageSize: number, total: number) {
  const pageCount = Math.ceil(total / pageSize);
  const page = Math.min(requestedPage, Math.max(pageCount, 1));
  return {
    page,
    pageSize,
    total,
    pageCount,
    hasNextPage: page < pageCount,
    hasPreviousPage: page > 1,
  };
}

// Bind declared fields to real columns; services retain query execution and business data scope.
export function createListQuery<Definition extends SearchConfig, Table extends PgTable>(
  definition: Definition,
  originalTable: Table,
  columns: ListColumns<NoInfer<Definition>, Table>,
) {
  const originalFields = columns(originalTable);
  for (const [field, mapping] of Object.entries(originalFields)) {
    if ("sortNulls" in mapping && !isTimestampColumn(mapping.column)) {
      throw new Error(`Lowest-null sort requires a timezone timestamp: ${field}`);
    }
  }
  // Reject incompatible mappings before either pagination mode can generate invalid SQL.
  for (const field of definition.keywordFields) {
    const mapping = getKeywordMapping(originalFields, field);
    // A related keyword column must satisfy the same text rule; localized maps stay physical.
    const column = "related" in mapping ? mapping.column : mapping;
    if (definition.fields[field]?.keyword === "localizedText") {
      if ("related" in mapping || column.columnType !== "PgJsonb") {
        throw new Error(`Localized-text search field must map to a JSONB column: ${field}`);
      }
    } else if (!isTextColumn(column)) {
      throw new Error(`Search field must map to a text column: ${field}`);
    }
  }
  for (const [field, filter] of Object.entries(definition.filters)) {
    const mapping = originalFields[field];
    if (mapping && "expression" in mapping) {
      if (mapping.type !== filter.type) {
        throw new Error(`Incompatible derived filter: ${field}`);
      }
      continue;
    }
    const column = getListColumn(originalFields, field);
    let isCompatible = false;
    switch (filter.type) {
      case VALUE_TYPES.TEXT:
        isCompatible = isTextColumn(column);
        break;
      case VALUE_TYPES.NUMBER:
        isCompatible =
          column.dataType.startsWith("number") ||
          column.dataType.startsWith("bigint") ||
          column.dataType === "string numeric";
        break;
      case VALUE_TYPES.DATE_TIME:
        isCompatible = isTimestampColumn(column);
        break;
      case VALUE_TYPES.ENUM: {
        isCompatible =
          isTextColumn(column) ||
          column.columnType === "PgEnumColumn" ||
          column.columnType === "PgEnumObjectColumn";
        const allowedValues = column.enumValues;
        if (allowedValues && filter.values.some((value) => !allowedValues.includes(value))) {
          throw new Error(`Enum filter values must belong to the column options: ${field}`);
        }
        break;
      }
      case VALUE_TYPES.BOOLEAN:
        isCompatible = column.dataType === "boolean";
        break;
      case VALUE_TYPES.REFERENCE:
        isCompatible = column.dataType === "string uuid";
        break;
    }
    if (!isCompatible) {
      throw new Error(`Incompatible ${filter.type} filter column: ${field}`);
    }
  }
  // Cursor compatibility belongs to the selected request, so offset-only mappings remain valid.
  function validateCursorSort(sortField: string) {
    const idColumn = getListColumn(originalFields, "id");
    if (!idColumn.notNull || idColumn.dataType !== "string uuid") {
      throw new Error("Cursor id column must be a non-null UUID");
    }
    const column = getListColumn(originalFields, sortField);
    const mapping = originalFields[sortField];
    if (!column.notNull && !(mapping && "sortNulls" in mapping)) {
      throw new Error(`Cursor sort field must be non-null: ${sortField}`);
    }
    if (
      (column.columnType === "PgTimestamp" || column.columnType === "PgTimestampString") &&
      !isTimestampColumn(column)
    ) {
      throw new Error(`Cursor timestamp sort field must include a timezone: ${sortField}`);
    }
    return mapping && "sortNulls" in mapping ? mapping : column;
  }
  // Ordering and boundary comparison must normalize NULL identically on every SQL alias.
  function sortKey(table: Table, field: string) {
    const mapped = columns(table);
    const mapping = mapped[field];
    const column = getListColumn(mapped, field);
    return mapping && "sortNulls" in mapping
      ? sql`coalesce(${column}, '-infinity'::timestamptz)`
      : column;
  }
  // The id tie-breaker follows the selected sort direction, reversing together for previous pages.
  function orderBy(table: Table, sort: string, isReversed = false) {
    const isDescending = sort.startsWith("-");
    const sortField = isDescending ? sort.slice(1) : sort;
    const mapped = columns(table);
    const direction = isDescending !== isReversed ? desc : asc;
    return [direction(sortKey(table, sortField)), direction(getListColumn(mapped, "id"))];
  }
  // Resolve columns inside each callback so relational aliases and core queries share one compiler.
  function compile(input: z.output<Definition["input"]> & ListQueryInput) {
    return {
      where: (table: Table) =>
        and(
          compileFilterTree(input.filter, definition.filters, columns(table)),
          compileKeyword(input.q, definition.keywordFields, definition.fields, columns(table)),
        ) ?? sql`true`,
      orderBy: (table: Table) => orderBy(table, input.sort),
    };
  }
  // Pagination applies the module scope before any count, retry or cursor boundary uses it.
  function compileScoped(
    input: z.output<Definition["input"]> & ListQueryInput,
    scope: (table: Table) => SQL | undefined,
  ) {
    const query = compile(input);
    return {
      ...query,
      where: (table: Table) => and(scope(table), query.where(table)) ?? sql`false`,
    };
  }
  // Count and rows share the same compiled predicate; only a now-out-of-range page needs a re-read.
  async function paginateOffset(
    input: z.output<Definition["input"]> & ListQueryInput<typeof LIST_PAGINATION.OFFSET>,
    callbacks: OffsetCallbacks<Table, z.output<Definition["item"]>>,
  ) {
    const query = compileScoped(input, callbacks.scope);
    const [total, initialItems] = await Promise.all([
      callbacks.count(query.where),
      callbacks.rows({
        ...query,
        limit: input.pageSize,
        offset: (input.page - 1) * input.pageSize,
      }),
    ]);
    const pagination = getOffsetPagination(input.page, input.pageSize, total);
    const items =
      total > 0 && pagination.page !== input.page
        ? await callbacks.rows({
            ...query,
            limit: input.pageSize,
            offset: (pagination.page - 1) * input.pageSize,
          })
        : initialItems;
    return { items, pagination };
  }
  // Fetch one extra row for the travel direction and include the anchor when checking the other side.
  async function paginateCursor(
    input: z.output<Definition["input"]> & ListQueryInput<typeof LIST_PAGINATION.CURSOR>,
    callbacks: CursorCallbacks<Table, z.output<Definition["item"]>>,
  ) {
    const query = compileScoped(input, callbacks.scope);
    const isDescending = input.sort.startsWith("-");
    const sortField = isDescending ? input.sort.slice(1) : input.sort;
    const codec = createCursorCodec(input.sort, validateCursorSort(sortField));
    const isBefore = input.before !== undefined;
    const token = isBefore ? input.before : input.after;
    const anchor =
      token === undefined ? undefined : codec.decode(token, isBefore ? "before" : "after");
    const isLessThan = isDescending !== isBefore;
    // Compare original database values against raw bound values, retaining sub-millisecond precision.
    function compilePageWhere(table: Table, isOpposite = false) {
      if (!anchor) {
        return query.where(table);
      }
      const mapped = columns(table);
      const left = sql`(${sortKey(table, sortField)}, ${getListColumn(mapped, "id")})`;
      const mapping = mapped[sortField];
      const value =
        mapping && "sortNulls" in mapping
          ? sql`${anchor.value}::timestamptz`
          : sql`${anchor.value}`;
      const right = sql`(${value}, ${anchor.id})`;
      let operator = isLessThan ? sql`<` : sql`>`;
      if (isOpposite) {
        operator = isLessThan ? sql`>=` : sql`<=`;
      }
      const boundary = sql`${left} ${operator} ${right}`;
      return and(query.where(table), boundary) ?? sql`false`;
    }
    const [rows, hasOppositePage] = await Promise.all([
      callbacks.rows({
        where: (table) => compilePageWhere(table),
        orderBy: (table) => orderBy(table, input.sort, isBefore),
        limit: input.pageSize + 1,
        cursorValue: (table) => {
          const mapped = columns(table);
          const column = getListColumn(mapped, sortField);
          const mapping = mapped[sortField];
          if (mapping && "sortNulls" in mapping) {
            return sql<string>`case when ${column} is null then '-infinity' else to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end`;
          }
          return isTimestampColumn(column)
            ? sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
            : sql`${column}`.mapWith(column);
        },
      }),
      anchor ? callbacks.exists((table) => compilePageWhere(table, true)) : false,
    ]);
    const hasExtraRow = rows.length > input.pageSize;
    const pageRows = rows.slice(0, input.pageSize);
    if (isBefore) {
      pageRows.reverse();
    }
    const first = pageRows[0];
    const last = pageRows.at(-1);
    return {
      items: pageRows.map(({ item }) => item),
      pagination: {
        pageSize: input.pageSize,
        hasNextPage: isBefore ? hasOppositePage : hasExtraRow,
        hasPreviousPage: isBefore ? hasExtraRow : hasOppositePage,
        startCursor: first ? codec.encode(first.cursorValue, first.item.id) : null,
        endCursor: last ? codec.encode(last.cursorValue, last.item.id) : null,
      },
    };
  }
  return { compile, paginateOffset, paginateCursor };
}
