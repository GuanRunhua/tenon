import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { toValidationIssues } from "#/utils/validation-issues.util.ts";

it("converts structured validation constraints and explicit custom rules without leaking input", () => {
  const parsed = z.object({ password: z.string().min(12) }).safeParse({ password: "secret" });
  if (parsed.success) {
    throw new Error("Expected validation to fail");
  }
  expect(toValidationIssues(parsed.error.issues)).toStrictEqual([
    { path: ["password"], code: "MIN_LENGTH", params: { min: 12 } },
  ]);
  expect(
    toValidationIssues([
      {
        code: "custom",
        path: ["confirmation"],
        message: "private",
        input: "secret",
        params: { rule: "PASSWORD_MISMATCH", secret: "private" },
      },
    ]),
  ).toStrictEqual([{ path: ["confirmation"], code: "PASSWORD_MISMATCH" }]);
  expect(toValidationIssues([{ code: "future-rule", path: [], message: "private" }])).toStrictEqual(
    [{ path: [], code: "INVALID_VALUE" }],
  );
});

it("keeps the format name of an invalid-format issue, never the submitted value", () => {
  const result = z.object({ email: z.email() }).safeParse({ email: "not-an-email" });

  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["email"], code: "INVALID_FORMAT", params: { format: "email" } },
  ]);
});

it("normalizes the missing read permission without exposing extra custom metadata", () => {
  expect(
    toValidationIssues([
      {
        code: "custom",
        path: ["permissions"],
        params: {
          rule: "PERMISSION_READ_REQUIRED",
          permission: "user.read",
          submitted: "private",
        },
      },
    ]),
  ).toStrictEqual([
    {
      path: ["permissions"],
      code: "PERMISSION_READ_REQUIRED",
      params: { permission: "user.read" },
    },
  ]);
});
