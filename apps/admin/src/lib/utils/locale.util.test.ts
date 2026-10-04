import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { applyLocale, loadLocale } from "./locale.util.ts";

// A Chinese file whose chunk cannot load while offline, as when the network drops during a language
// change.
const network = vi.hoisted(() => ({ isOffline: true }));
vi.mock("#/locales/zh-cn/auth.json", async (importOriginal) => {
  if (network.isOffline) {
    throw new Error("Offline");
  }
  return importOriginal<Record<string, unknown>>();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubStorage() {
  const storage = { getItem: vi.fn<Storage["getItem"]>(), setItem: vi.fn<Storage["setItem"]>() };
  vi.stubGlobal("localStorage", storage);
  return storage;
}

it("loads a language's files before switching to it and remembers it", async () => {
  const storage = stubStorage();
  const i18n = createI18n();

  await applyLocale(i18n, "zh-CN");

  expect(i18n.language).toBe("zh-CN");
  expect(i18n.t("language.label")).toBe("语言");
  expect(storage.setItem).toHaveBeenLastCalledWith("tenon.locale", "zh-CN");
  // A preloaded language would have its file read for every namespace loaded later.
  expect(i18n.options.preload || []).not.toContain("zh-CN");
});

it("loads a language's files without switching to it, keeping the language when one fails", async () => {
  const i18n = createI18n();

  await loadLocale(i18n, "zh-CN");
  expect(i18n.language).toBe("en");
  expect(i18n.getFixedT("zh-CN")("language.label")).toBe("语言");

  await i18n.loadNamespaces("auth");
  await expect(loadLocale(i18n, "zh-CN")).rejects.toThrow("Missing zh-CN translations: auth");
  expect(i18n.language).toBe("en");
});

it("reads only the files a language is missing", async () => {
  const i18n = createI18n();
  const reads: unknown[] = [];
  i18n.on("loaded", (loaded) => reads.push(loaded));

  // Bundled English `common` never reaches the backend, and a loaded file is not read again.
  await loadLocale(i18n, "en");
  await loadLocale(i18n, "zh-CN");
  await loadLocale(i18n, "zh-CN");

  expect(reads).toStrictEqual([{ "zh-CN": { common: true } }]);
});

it("does not remember a language when its operation ends while the language switch completes", async () => {
  const storage = stubStorage();
  const i18n = createI18n();
  const completion = Promise.withResolvers<Awaited<ReturnType<typeof i18n.changeLanguage>>>();
  const change = vi.spyOn(i18n, "changeLanguage").mockReturnValue(completion.promise);
  let isCurrent = true;
  const applying = applyLocale(i18n, "en", () => isCurrent);
  await vi.waitFor(() => expect(change).toHaveBeenCalledOnce());
  isCurrent = false;
  completion.resolve(i18n.t);
  await applying;
  expect(storage.setItem).not.toHaveBeenCalled();
});

it("keeps the current language when a file in use fails to load, including on retry", async () => {
  const storage = stubStorage();
  const i18n = createI18n();
  await i18n.loadNamespaces("auth");

  await expect(applyLocale(i18n, "zh-CN")).rejects.toThrow("Missing zh-CN translations: auth");
  expect(i18n.language).toBe("en");
  expect(i18n.t("language.label")).toBe("Language");
  // While the file still cannot load, a second attempt must not switch either.
  await expect(applyLocale(i18n, "zh-CN")).rejects.toThrow("Missing zh-CN translations: auth");
  expect(i18n.language).toBe("en");
  expect(storage.setItem).not.toHaveBeenCalled();
});

// Last in this file: once the file loads, the module cache keeps it loaded for later tests.
it("reads a file that failed before when the language is chosen again", async () => {
  const storage = stubStorage();
  const i18n = createI18n();
  await i18n.loadNamespaces("auth");
  await expect(applyLocale(i18n, "zh-CN")).rejects.toThrow("Missing zh-CN translations: auth");

  network.isOffline = false;
  await applyLocale(i18n, "zh-CN");

  expect(i18n.language).toBe("zh-CN");
  expect(i18n.t("auth:signIn.title")).toBe("登录");
  expect(storage.setItem).toHaveBeenLastCalledWith("tenon.locale", "zh-CN");
});
