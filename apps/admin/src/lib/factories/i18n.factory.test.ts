import { expect, expectTypeOf, it } from "vitest";

import en from "#/locales/en.json";
import zhCN from "#/locales/zh-cn.json";

import { createI18n } from "./i18n.factory.ts";

it("ships complete, nonempty system catalogs with matching interpolation parameters and tags", () => {
  // These catalogs have sections of literal messages; add language-specific plural checks with the first plural message.
  // Tags such as `<email>` name the elements `Trans` wraps around part of a message.
  const parameters = /{{\s*\w+\s*}}|<\/?\w+>/g;
  const english = Object.entries(en).flatMap(([section, messages]) =>
    Object.entries(messages).map(([key, value]) => ({ key: `${section}.${key}`, value })),
  );
  const chinese = Object.entries(zhCN).flatMap(([section, messages]) =>
    Object.entries(messages).map(([key, value]) => ({ key: `${section}.${key}`, value })),
  );
  expect(english.length).toBeGreaterThan(0);
  expect(chinese.map(({ key }) => key).sort()).toStrictEqual(english.map(({ key }) => key).sort());
  for (const message of english) {
    const translated = chinese.find(({ key }) => key === message.key);
    expect(message.value.trim()).not.toBe("");
    expect(translated?.value.trim()).toBeTruthy();
    expect(translated?.value.match(parameters) ?? []).toStrictEqual(
      message.value.match(parameters) ?? [],
    );
  }
});

it("isolates router languages and falls back to English when a Chinese catalog is unexpectedly missing", async () => {
  const first = createI18n();
  const second = createI18n();
  expect(first.isInitialized).toBe(true);
  expect(first.t("language.label")).toBe("Language");
  await first.changeLanguage("zh-CN");
  expect(first.t("language.label")).toBe("语言");
  expect(second.t("language.label")).toBe("Language");
  first.removeResourceBundle("zh-CN", "translation");
  expect(first.t("language.label")).toBe("Language");
  expectTypeOf(first.t("language.label")).not.toBeAny();
  // @ts-expect-error JSON resource keys constrain the translation API used by components.
  first.t("language.missing");
});
