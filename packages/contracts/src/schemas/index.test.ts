import { expect, it, vi } from "vitest";

vi.mock("@orpc/contract", () => {
  throw new Error("The schemas subpath loaded @orpc/contract");
});

it("exports form schemas and constants without loading @orpc/contract", async () => {
  const schemas = await import("./index.ts");

  expect(Object.keys(schemas).sort()).toStrictEqual([
    "PASSWORD_MAX_LENGTH",
    "PASSWORD_MIN_LENGTH",
    "completePasswordSetupInputSchema",
    "localeSchema",
    "passwordSchema",
    "updateLocaleInputSchema",
  ]);
});
