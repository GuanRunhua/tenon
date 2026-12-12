import { z } from "zod";

import { MAX_PAGE_SIZE } from "#/common/constants/list-query.constants.ts";

export const offsetPaginationSchema = z.object({
  page: z.int().min(1),
  pageSize: z.int().min(1).max(MAX_PAGE_SIZE),
  total: z.int().min(0),
  pageCount: z.int().min(0),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
});

export const cursorPaginationSchema = z.object({
  pageSize: z.int().min(1).max(MAX_PAGE_SIZE),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  startCursor: z.string().nullable(),
  endCursor: z.string().nullable(),
});

export type OffsetPageSchema<Item extends z.ZodType> = z.ZodObject<{
  items: z.ZodArray<Item>;
  pagination: typeof offsetPaginationSchema;
}>;

export type CursorPageSchema<Item extends z.ZodType> = z.ZodObject<{
  items: z.ZodArray<Item>;
  pagination: typeof cursorPaginationSchema;
}>;

// Select public item fields independently of persistence rows and attach corrected offset metadata.
export function createOffsetPageSchema<Item extends z.ZodType>(item: Item): OffsetPageSchema<Item> {
  return z.object({ items: z.array(item), pagination: offsetPaginationSchema });
}

// Cursor responses expose positions and navigation flags without inventing a total count.
export function createCursorPageSchema<Item extends z.ZodType>(item: Item): CursorPageSchema<Item> {
  return z.object({ items: z.array(item), pagination: cursorPaginationSchema });
}
