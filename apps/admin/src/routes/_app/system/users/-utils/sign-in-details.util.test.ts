import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { switchAndRememberLocale } from "#/lib/utils/locale.util.ts";

import { formatSignInDetails } from "./sign-in-details.util.ts";

afterEach(() => vi.unstubAllGlobals());
it("copies ungrouped credentials and the setup instruction in both supported languages", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const i18n = createI18n();
  const details = {
    url: "http://localhost:16001/sign-in",
    email: "user@example.test",
    password: "AbcD2345EfgH6789",
  };
  expect(formatSignInDetails(details, i18n.getFixedT(null, "common"))).toBe(
    "Sign-in URL: http://localhost:16001/sign-in\nEmail: user@example.test\nInitial password: AbcD2345EfgH6789\nYou'll set a new password after you first sign in.",
  );
  await switchAndRememberLocale(i18n, "zh-CN");
  expect(formatSignInDetails(details, i18n.getFixedT(null, "common"))).toBe(
    "登录地址：http://localhost:16001/sign-in\n邮箱：user@example.test\n初始密码：AbcD2345EfgH6789\n首次登录后需要设置新密码。",
  );
});
