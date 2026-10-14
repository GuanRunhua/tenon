import { expect, it } from "vite-plus/test";

import { rateLimits, users } from "#/infra/db/schema/auth.table.ts";
import { TenonValidationException, toPublicError } from "@tenon/exceptions";

import { createCursorCodec } from "./cursor-codec.util.ts";

const id = "01910000-0000-7000-8000-000000000001";

it("round-trips Unicode string positions without relying on Node Buffer", () => {
  const codec = createCursorCodec("name", users.name);
  const cursor = codec.encode("李 / 🦊 %_\\", id);
  expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(codec.decode(cursor, "after")).toStrictEqual({ value: "李 / 🦊 %_\\", id });
});

const scalarCases = [
  { name: "integer", column: rateLimits.count, sort: "count", value: 2 },
  { name: "boolean", column: users.emailVerified, sort: "-emailVerified", value: false },
  {
    name: "date",
    column: users.createdAt,
    sort: "createdAt",
    value: "2026-10-04T00:00:00.123456Z",
  },
  { name: "uuid", column: users.id, sort: "id", value: id },
];
it("retains four non-text scalar cursor cases", () => {
  expect(scalarCases).toHaveLength(4);
});
it.each(scalarCases)("round-trips $name positions", ({ column, sort, value }) => {
  const codec = createCursorCodec(sort, column);
  expect(codec.decode(codec.encode(value, id), "before")).toStrictEqual({ value, id });
});

// Construct hostile wire payloads independently of the production encoder.
function wireCursor(value: unknown) {
  return btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

const invalidCursors = [
  "!".repeat(600),
  "eHh4".repeat(300),
  "",
  "invalid!",
  "a",
  "__8",
  "e30",
  "bnVsbA",
  "W10",
  wireCursor({ s: "other", k: ["Alice", id] }),
  wireCursor({ s: "name", k: ["Alice", "invalid-id"] }),
  wireCursor({ s: "name", k: ["Alice", id, "extra"] }),
  wireCursor({ s: "name", k: [null, id] }),
  wireCursor({ s: "name", k: [1, id] }),
  wireCursor({ s: "name", k: ["Alice", id], extra: true }),
];
it("retains 15 invalid cursor payloads", () => {
  expect(invalidCursors).toHaveLength(15);
});
it.each(invalidCursors)(
  "rejects invalid payload %s with the cursor parameter's public issue",
  (cursor) => {
    const codec = createCursorCodec("name", users.name);
    expect(() => codec.decode(cursor, "after")).toThrow(TenonValidationException);
    expect(getPublicCursorError(cursor)).toMatchObject({
      code: "BAD_REQUEST",
      codeNumber: 10005,
      data: { issues: [{ path: ["before"], code: "INVALID_VALUE" }] },
    });
  },
);

// Keep assertions unconditional while checking the public projection of a semantic cursor failure.
function getPublicCursorError(cursor: string) {
  try {
    createCursorCodec("name", users.name).decode(cursor, "before");
  } catch (error) {
    if (error instanceof TenonValidationException) {
      return toPublicError(error, "cursor-test");
    }
    throw error;
  }
  throw new Error("Expected invalid cursor");
}

it("rejects wrong scalar types and invalid dates for the selected database column", () => {
  const number = createCursorCodec("count", rateLimits.count);
  const date = createCursorCodec("createdAt", users.createdAt);
  const boolean = createCursorCodec("emailVerified", users.emailVerified);
  expect(() => number.decode(wireCursor({ s: "count", k: ["2", id] }), "after")).toThrow(
    TenonValidationException,
  );
  expect(() => number.decode(wireCursor({ s: "count", k: [2 ** 31, id] }), "after")).toThrow(
    TenonValidationException,
  );
  expect(() => date.decode(wireCursor({ s: "createdAt", k: ["not-date", id] }), "after")).toThrow(
    TenonValidationException,
  );
  expect(() =>
    boolean.decode(wireCursor({ s: "emailVerified", k: ["false", id] }), "after"),
  ).toThrow(TenonValidationException);
});

it("admits only the lowest-null timestamp mapping's private sentinel", () => {
  const codec = createCursorCodec("lastSignInAt", {
    column: users.disabledAt,
    sortNulls: "lowest",
  });
  for (const value of ["-infinity", "2026-10-14T00:00:00.123456Z"]) {
    expect(codec.decode(codec.encode(value, id), "after")).toStrictEqual({ value, id });
  }
  for (const value of [null, "infinity", "-Infinity", "NaN", "0000-01-01T00:00:00Z"]) {
    expect(() => codec.decode(wireCursor({ s: "lastSignInAt", k: [value, id] }), "before")).toThrow(
      TenonValidationException,
    );
  }
  expect(() =>
    createCursorCodec("createdAt", users.createdAt).decode(
      wireCursor({ s: "createdAt", k: ["-infinity", id] }),
      "after",
    ),
  ).toThrow(TenonValidationException);
});
