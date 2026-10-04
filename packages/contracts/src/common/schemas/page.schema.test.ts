import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { createCursorPageSchema, createOffsetPageSchema } from "./page.schema.ts";

const itemSchema = z.object({ id: z.uuid(), name: z.string() });
const item = { id: "01900000-0000-7000-8000-000000000001", name: "Alice" };

it("returns only declared row and offset pagination fields", () => {
  const schema = createOffsetPageSchema(itemSchema);
  const pagination = {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  };
  expect(
    schema.parse({
      items: [{ ...item, password: undefined }],
      pagination: { ...pagination, q: undefined, endCursor: "cursor" },
      debug: undefined,
    }),
  ).toStrictEqual({ items: [item], pagination });
  expectTypeOf<z.output<typeof schema>["items"][number]>().toEqualTypeOf<{
    id: string;
    name: string;
  }>();
});

it("returns only declared row and cursor pagination fields, including empty-page cursors", () => {
  const schema = createCursorPageSchema(itemSchema);
  const pagination = {
    pageSize: 20,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    endCursor: null,
  };
  expect(
    schema.parse({ items: [], pagination: { ...pagination, total: undefined, page: 1 } }),
  ).toStrictEqual({ items: [], pagination });
  const populated = { ...pagination, startCursor: "start", endCursor: "end", hasNextPage: true };
  expect(schema.parse({ items: [item], pagination: populated })).toStrictEqual({
    items: [item],
    pagination: populated,
  });
});

const invalidPages = [
  { page: 0 },
  { page: 1.5 },
  { pageSize: 0 },
  { pageSize: 101 },
  { total: -1 },
  { pageCount: -1 },
  { hasNextPage: "false" },
];

it("retains seven invalid offset metadata cases", () => {
  expect(invalidPages).toHaveLength(7);
});

it.each(invalidPages)("rejects invalid response metadata %j", (invalid) => {
  expect(
    createOffsetPageSchema(itemSchema).safeParse({
      items: [],
      pagination: {
        page: 1,
        pageSize: 20,
        total: 0,
        pageCount: 0,
        hasNextPage: false,
        hasPreviousPage: false,
        ...invalid,
      },
    }).success,
  ).toBe(false);
});
