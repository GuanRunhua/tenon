import { DatabaseError } from "pg";
import { expect, it } from "vite-plus/test";

import { describeError } from "./describe-error.util.ts";

it("keeps raw error diagnostics, drops arbitrary metadata and terminates cyclic causes", () => {
  const error = new DatabaseError("original diagnostic", 0, "error");
  error.code = "not copied";
  error.constraint = "not copied";
  error.cause = error;
  expect(describeError(error)).toStrictEqual({
    type: "DatabaseError",
    message: "original diagnostic",
    stack: error.stack,
    causes: [],
  });
  expect(describeError("a thrown string")).toStrictEqual({
    type: "string",
    message: "a thrown string",
    causes: [],
  });
  expect(describeError({ password: "not copied" })).toStrictEqual({ type: "object", causes: [] });
});

it("includes at most five causes, even for a longer acyclic chain", () => {
  let error = new Error("last cause");
  for (let i = 0; i < 9; i++) {
    error = new Error(`cause ${i}`, { cause: error });
  }
  const result = describeError(error);
  expect(result.causes).toHaveLength(5);
  expect(result.causes.map((cause) => cause.message)).toStrictEqual([
    "cause 7",
    "cause 6",
    "cause 5",
    "cause 4",
    "cause 3",
  ]);
});
