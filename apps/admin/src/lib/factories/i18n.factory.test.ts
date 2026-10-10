import { expect, expectTypeOf, it } from "vite-plus/test";

import { localeSchema } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";

import { createI18n } from "./i18n.factory.ts";

// Every language × namespace file, including nested sections such as table.columns.
const LOCALE_FILES = import.meta.glob<unknown>("/src/locales/*/*.json", {
  eager: true,
  import: "default",
});

// Traverse the actual catalog tree, accepting only literal text at its leaves.
function getMessages(value: unknown, prefix = ""): { key: string; value: string }[] {
  if (typeof value === "string") {
    return [{ key: prefix, value }];
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected message text or section at ${prefix}`);
  }
  return Object.entries(value).flatMap(([key, child]) =>
    getMessages(child, prefix ? `${prefix}.${key}` : key),
  );
}

it("ships complete, nonempty namespace files for every language with matching interpolation parameters and tags", () => {
  // Add language-specific plural checks with the first plural message.
  // Tags such as `<email>` name the elements `Trans` wraps around part of a message.
  const parameters = /{{\s*\w+\s*}}|<\/?\w+>/g;
  const catalogs = Object.entries(LOCALE_FILES).map(([path, sections]) => {
    const [language = "", file = ""] = path.split("/").slice(3);
    const messages = getMessages(sections);
    return { language, namespace: file.replace(/\.json$/, ""), messages };
  });
  const english = catalogs.filter(({ language }) => language === "en");
  const languages = localeSchema.options.map((locale) => locale.toLowerCase());
  expect(english.length).toBeGreaterThan(0);
  expect(new Set(catalogs.map(({ language }) => language))).toStrictEqual(new Set(languages));
  for (const language of languages) {
    expect(
      catalogs
        .filter((catalog) => catalog.language === language)
        .map(({ namespace }) => namespace)
        .sort(),
    ).toStrictEqual(english.map(({ namespace }) => namespace).sort());
  }
  for (const catalog of catalogs) {
    const source = english.find(({ namespace }) => namespace === catalog.namespace);
    expect(catalog.messages.length).toBeGreaterThan(0);
    expect(catalog.messages.map(({ key }) => key).sort()).toStrictEqual(
      source?.messages.map(({ key }) => key).sort(),
    );
    for (const message of catalog.messages) {
      const original = source?.messages.find(({ key }) => key === message.key);
      expect(message.value.trim()).not.toBe("");
      expect(message.value.match(parameters) ?? []).toStrictEqual(
        original?.value.match(parameters) ?? [],
      );
    }
  }
});

it("starts synchronously in English with only the bundled common namespace", () => {
  const i18n = createI18n();
  expect(i18n.isInitialized).toBe(true);
  expect(i18n.language).toBe("en");
  expect(i18n.t("brand.name")).toBe("Tenon Admin");
  expect(i18n.hasResourceBundle("en", "auth")).toBe(false);
  expect(i18n.hasResourceBundle("zh-CN", "common")).toBe(false);
});

it("isolates router languages and loads namespaces and languages on demand", async () => {
  const first = createI18n();
  const second = createI18n();
  await first.loadNamespaces("auth");
  expect(first.t("auth:signIn.title")).toBe("Sign in");
  await first.changeLanguage("zh-CN");
  expect(first.t("language.label")).toBe("语言");
  expect(first.t("auth:signIn.title")).toBe("登录");
  expect(second.t("language.label")).toBe("Language");
  expect(second.hasResourceBundle("en", "auth")).toBe(false);
  expectTypeOf(first.t("language.label")).not.toBeAny();
  // @ts-expect-error JSON resource keys constrain the translation API used by components.
  first.t("language.missing");
  // @ts-expect-error A namespace prefix limits the key to that namespace's file.
  first.t("auth:language.label");
});

it("falls back to the English file of the same namespace when a Chinese message is missing", async () => {
  const i18n = createI18n();
  await i18n.changeLanguage("zh-CN");
  await i18n.loadNamespaces("auth");
  expect(i18n.hasResourceBundle("en", "auth")).toBe(true);
  i18n
    .removeResourceBundle("zh-CN", "common")
    .addResourceBundle("zh-CN", "common", { language: { label: "语言" } })
    .removeResourceBundle("zh-CN", "auth")
    .addResourceBundle("zh-CN", "auth", { signIn: { submit: "登录" } });
  expect(i18n.t("language.label")).toBe("语言");
  expect(i18n.t("account.signOut")).toBe("Sign out");
  expect(i18n.t("auth:signIn.submit")).toBe("登录");
  expect(i18n.t("auth:signIn.title")).toBe("Sign in");
});

it("describes every real permission and its catalog-derived module in both languages", () => {
  for (const language of localeSchema.options.map((locale) => locale.toLowerCase())) {
    const role = new Map(
      getMessages(LOCALE_FILES[`/src/locales/${language}/role.json`]).map((message) => [
        message.key,
        message.value,
      ]),
    );
    const common = new Map(
      getMessages(LOCALE_FILES[`/src/locales/${language}/common.json`]).map((message) => [
        message.key,
        message.value,
      ]),
    );
    for (const permission of PERMISSIONS) {
      const module = permission.slice(0, permission.indexOf("."));
      expect(role.get(`permissionDescriptions.${permission}`)?.trim()).toBeTruthy();
      expect(role.get(`permissionEditor.modules.${module}`)?.trim()).toBeTruthy();
      expect(common.get(`permissions.${permission}`)?.trim()).toBeTruthy();
      expect(common.get(`permissionGroups.${module}`)?.trim()).toBeTruthy();
    }
  }
});
