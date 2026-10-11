// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";

import { useLocalizedText } from "./use-localized-text.ts";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
// The production hook reads each mounted provider rather than a test-supplied language.
function Name({ name }: { name: LocalizedText }) {
  const localize = useLocalizedText();
  expectTypeOf(localize(name)).toEqualTypeOf<string>();
  return <span title={localize(name)}>{localize(name)}</span>;
}
it("resolves provider language order reactively, with English fallback and literal values", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const first = createI18n();
  const second = createI18n();
  await first.loadLanguages("zh-CN");
  const literal = "{{name}} $t(other) <strong>Editor</strong>";
  const resourceSnapshot = JSON.stringify(first.store.data);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <>
        <I18nextProvider i18n={first}>
          <Name name={{ en: literal, "zh-CN": "编辑" }} />
          <Name name={{ en: literal }} />
        </I18nextProvider>
        <I18nextProvider i18n={second}>
          <Name name={{ en: "Reader", "zh-CN": "读者" }} />
        </I18nextProvider>
      </>,
    ),
  );
  expect(Array.from(container.querySelectorAll("span"), (node) => node.textContent)).toStrictEqual([
    literal,
    literal,
    "Reader",
  ]);
  await act(async () => {
    await first.changeLanguage("zh-CN");
  });
  expect(Array.from(container.querySelectorAll("span"), (node) => node.textContent)).toStrictEqual([
    "编辑",
    literal,
    "Reader",
  ]);
  expect(container.querySelectorAll("span")[1]?.title).toBe(literal);
  expect(container.querySelector("strong")).toBeNull();
  expect(JSON.stringify(first.store.data)).toBe(resourceSnapshot);
  // Seed the ambient instance's actual fallback configuration, without widening map keys.
  await act(async () => {
    await first.init({
      ...first.options,
      supportedLngs: false,
      fallbackLng: ["zh-CN", "en"],
      lng: "fr",
      ns: ["common"],
      resources: first.store.data,
    });
    await first.changeLanguage("fr");
  });
  expect(container.querySelector("span")?.textContent).toBe("编辑");
  await act(async () => {
    await first.changeLanguage("en");
  });
  expect(container.querySelector("span")?.textContent).toBe(literal);
});
