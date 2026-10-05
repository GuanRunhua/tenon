import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import type { User } from "#/modules/user/schemas/user.schema.ts";

import { userListDefinition } from "./user-list.factory.ts";

const OTHER_ID = "019a17e4-3c4b-7000-8000-000000000002";

it("declares user-list search, filters and sorting with offset pagination", () => {
  const definition = userListDefinition;
  expect(definition).toBeDefined();
  expect(definition.pagination).toBe("offset");
  expect(definition.search).toStrictEqual(["name", "email"]);
  expect(definition.filters).toStrictEqual({
    name: { type: "text" },
    email: { type: "text" },
    createdAt: { type: "date" },
  });
  expect(definition.sort).toStrictEqual(["name", "createdAt"]);
  expect(definition.input.parse({})).toStrictEqual({ page: 1, pageSize: 20, sort: "-createdAt" });
  expect(
    definition.input.parse({ page: 0, pageSize: 101, q: "  %_  ", status: "deleted" }),
  ).toStrictEqual({ page: 1, pageSize: 100, sort: "-createdAt", q: "%_", status: "deleted" });
  expectTypeOf(definition.pagination).toEqualTypeOf<"offset">();
  expectTypeOf<z.output<typeof definition.input>["sort"]>().toEqualTypeOf<
    "name" | "-name" | "createdAt" | "-createdAt"
  >();
});

it("allows only the declared user-list advanced fields and quick status", () => {
  const definition = userListDefinition;
  expect(definition).toBeDefined();
  const filter = {
    combinator: "and",
    rules: [
      { field: "name", operator: "contains", value: "Member" },
      { field: "email", operator: "endsWith", value: "@example.test" },
      { field: "createdAt", operator: ">=", value: "2026-10-05T00:00:00Z" },
    ],
  };
  expect(definition.input.parse({ filter, status: "disabled" }).filter).toStrictEqual(filter);
  expect(definition.input.safeParse({ status: "unknown" }).success).toBe(false);
  expect(definition.input.safeParse({ sort: "email" }).success).toBe(false);
  for (const field of ["status", "password"]) {
    expect(
      definition.input.safeParse({
        filter: { combinator: "and", rules: [{ field, operator: "=", value: "active" }] },
      }).success,
    ).toBe(false);
  }
});

it("returns public user rows with full pagination metadata", () => {
  const definition = userListDefinition;
  expect(definition).toBeDefined();
  const item = {
    id: OTHER_ID,
    name: "Member",
    email: "member@example.test",
    status: "active",
    isSuperAdmin: false,
    createdAt: "2026-10-05T00:00:00Z",
  };
  const pagination = {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  };
  expect(
    definition.output.parse({ items: [{ ...item, password: "private" }], pagination, total: 1 }),
  ).toStrictEqual({ items: [item], pagination });
  expect(definition.output.safeParse({ items: [item], total: 1 }).success).toBe(false);
  expectTypeOf<z.output<typeof definition.output>["items"][number]>().toEqualTypeOf<User>();
});
