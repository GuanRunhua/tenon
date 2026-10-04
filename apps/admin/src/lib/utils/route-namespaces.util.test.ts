import { expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { loadRouteNamespaces } from "./route-namespaces.util.ts";

// A Chinese file whose chunk cannot load while offline, as when the network drops during
// navigation.
const network = vi.hoisted(() => ({ isOffline: true }));
vi.mock("#/locales/zh-cn/auth.json", async (importOriginal) => {
  if (network.isOffline) {
    throw new Error("Offline");
  }
  return importOriginal<Record<string, unknown>>();
});

it("loads each namespace that the matched routes declare, once", async () => {
  const i18n = createI18n();
  const loadNamespaces = vi.spyOn(i18n, "loadNamespaces");

  await loadRouteNamespaces(i18n, [
    { staticData: {} },
    { staticData: { ns: ["auth"] } },
    { staticData: { ns: ["auth", "common"] } },
  ]);

  expect(loadNamespaces).toHaveBeenCalledExactlyOnceWith(["auth", "common"]);
  expect(i18n.t("auth:signIn.title")).toBe("Sign in");
});

it("fails when a declared namespace cannot load in the current language, including on retry", async () => {
  const i18n = createI18n();
  await i18n.changeLanguage("zh-CN");
  const matches: Parameters<typeof loadRouteNamespaces>[1] = [{ staticData: { ns: ["auth"] } }];

  await expect(loadRouteNamespaces(i18n, matches)).rejects.toThrow(
    "Missing zh-CN translations: auth",
  );
  // While the file still cannot load, a retry must fail instead of rendering raw keys.
  await expect(loadRouteNamespaces(i18n, matches)).rejects.toThrow(
    "Missing zh-CN translations: auth",
  );
});

// Last in this file: once the file loads, the module cache keeps it loaded for later tests.
it("reads a file that failed before when the route loads again", async () => {
  const i18n = createI18n();
  await i18n.changeLanguage("zh-CN");
  const matches: Parameters<typeof loadRouteNamespaces>[1] = [{ staticData: { ns: ["auth"] } }];
  await expect(loadRouteNamespaces(i18n, matches)).rejects.toThrow(
    "Missing zh-CN translations: auth",
  );

  network.isOffline = false;
  await loadRouteNamespaces(i18n, matches);

  expect(i18n.t("auth:signIn.title")).toBe("登录");
});
