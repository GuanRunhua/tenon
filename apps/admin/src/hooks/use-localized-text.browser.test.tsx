import { I18nextProvider } from "react-i18next";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";

import { useLocalizedText } from "./use-localized-text.ts";

// The production hook reads each mounted provider rather than a test-supplied language.
function Name({ name }: { name: LocalizedText }) {
  const localize = useLocalizedText();
  expectTypeOf(localize(name)).toEqualTypeOf<string>();
  return <li title={localize(name)}>{localize(name)}</li>;
}

it("resolves provider language order reactively, with English fallback and literal values", async () => {
  const first = createI18n();
  const second = createI18n();
  await first.loadLanguages("zh-CN");
  const literal = "{{name}} $t(other) <strong>Editor</strong>";
  const resourceSnapshot = JSON.stringify(first.store.data);
  const screen = await render(
    <ul>
      <I18nextProvider i18n={first}>
        <Name name={{ en: literal, "zh-CN": "编辑" }} />
        <Name name={{ en: literal }} />
      </I18nextProvider>
      <I18nextProvider i18n={second}>
        <Name name={{ en: "Reader", "zh-CN": "读者" }} />
      </I18nextProvider>
    </ul>,
  );
  const names = () =>
    screen
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent);
  expect(names()).toStrictEqual([literal, literal, "Reader"]);
  await first.changeLanguage("zh-CN");
  await expect.poll(names).toStrictEqual(["编辑", literal, "Reader"]);
  expect(screen.getByRole("listitem").nth(1).element().getAttribute("title")).toBe(literal);
  // The literal stays text: no element is parsed out of it.
  expect(screen.container.querySelector("strong")).toBeNull();
  expect(JSON.stringify(first.store.data)).toBe(resourceSnapshot);
  await first.changeLanguage("en");
  await expect.poll(() => names()[0]).toBe(literal);
  // Seed the ambient instance's actual fallback configuration, without widening map keys. English
  // is shown before the switch, so the fallback must re-render the name rather than keep it.
  await first.init({
    ...first.options,
    supportedLngs: false,
    fallbackLng: ["zh-CN", "en"],
    lng: "fr",
    ns: ["common"],
    resources: first.store.data,
  });
  await first.changeLanguage("fr");
  await expect.poll(() => names()[0]).toBe("编辑");
});
