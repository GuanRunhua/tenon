import { expect, it } from "vite-plus/test";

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
