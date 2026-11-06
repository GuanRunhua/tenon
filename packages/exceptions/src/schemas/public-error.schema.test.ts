import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { publicErrorSchema } from "#/schemas/public-error.schema.ts";

it("accepts only positive whole retry delays in rate-limit public data", () => {
  const dto = {
    code: "TOO_MANY_REQUESTS",
    codeNumber: 12004,
    kind: "rate_limited",
    message: "Too many requests. Please try again later.",
    data: { retryAfterSeconds: 17 },
  };
  expect(publicErrorSchema.safeParse(dto).success).toBe(true);
  expect(publicErrorSchema.safeParse({ ...dto, data: { retryAfterSeconds: -1 } }).success).toBe(
    false,
  );
  expect(publicErrorSchema.safeParse({ ...dto, data: { retryAfterSeconds: 1.5 } }).success).toBe(
    false,
  );
});

it("accepts only the four email delivery failure kinds in public data", () => {
  const dto = {
    code: "EMAIL_DELIVERY_FAILED",
    codeNumber: 11003,
    kind: "business",
    message: "Email delivery failed.",
  };
  const kinds = ["transient", "rate-limited", "quota", "rejected"];
  for (const kind of kinds) {
    const input = { ...dto, data: { kind } };
    expect(publicErrorSchema.parse(input)).toStrictEqual(input);
  }
  expect(TENON_ERRORS.EMAIL_DELIVERY_FAILED.data.safeParse(undefined).success).toBe(false);
  expect(publicErrorSchema.safeParse({ ...dto, data: { kind: "unknown" } }).success).toBe(false);
  expect(
    publicErrorSchema.safeParse({
      ...dto,
      data: { kind: "quota", recipient: "person@example.test" },
    }).success,
  ).toBe(false);
});
