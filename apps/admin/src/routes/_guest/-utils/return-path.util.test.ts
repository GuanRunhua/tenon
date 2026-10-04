import { expect, it } from "vite-plus/test";

import { getSafeReturnPath } from "./return-path.util.ts";

it("keeps same-origin application paths with their search and hash", () => {
  expect(getSafeReturnPath("/")).toBe("/");
  expect(getSafeReturnPath("/users?page=2#top")).toBe("/users?page=2#top");
});

it("returns home for anything that is not a same-origin application path", () => {
  const rejected = [
    undefined,
    null,
    1,
    "",
    "users",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "https://evil.example",
    "http://localhost/users",
    "javascript:alert(1)",
    "/.//evil.example",
    "/users/..//evil.example",
    "/sign-in",
    "/password-setup?redirect=%2Fusers",
    "/forgot-password",
    "/reset-password?token=abc",
    "/users/../sign-in",
    "/sign-in/",
    "/Reset-Password",
  ];
  expect(rejected).toHaveLength(20);
  expect(rejected.map((value) => getSafeReturnPath(value))).toStrictEqual(rejected.map(() => "/"));
});
