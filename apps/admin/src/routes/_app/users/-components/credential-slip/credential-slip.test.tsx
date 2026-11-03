// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CredentialSlip } from "./credential-slip.tsx";

const PASSWORD = "AbcD2345EfgH6789";
let root: Root | undefined;
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount(language = "en") {
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  await i18n.changeLanguage(language);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <CredentialSlip email="new@example.test" password={PASSWORD} sendSetupEmail={false} />
      </I18nextProvider>,
    ),
  );
  return container;
}

it("shows the password in groups of four with a local show/hide toggle in both languages", async () => {
  const container = await mount();
  const password = container.querySelector("dl > dd:last-child");
  const toggle = password?.querySelector("button");
  expect(password?.textContent).toBe("AbcD 2345 EfgH 6789");
  expect(toggle?.getAttribute("aria-label")).toBe("Hide password");
  expect(toggle?.hasAttribute("aria-pressed")).toBe(false);
  await act(async () => toggle?.click());
  expect(password?.textContent).toBe("•".repeat(16));
  expect(toggle?.getAttribute("aria-label")).toBe("Show password");
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const chinese = await mount("zh-CN");
  expect(chinese.querySelector("dl button")?.getAttribute("aria-label")).toBe("隐藏密码");
});

it("focuses the labelled copy action and opens a selected manual copy above the actions when the clipboard fails", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockRejectedValue(new Error("Denied"));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const container = await mount();
  const copy = document.activeElement;
  expect(copy?.textContent).toBe("Copy sign-in details");
  // Copy is the slip's primary action; the overlay's footer owns closing, so the slip has no Done.
  expect(copy?.className).toContain("bg-primary");
  expect(container.querySelectorAll("dl ~ * button")).toHaveLength(1);
  await act(async () => (copy instanceof HTMLButtonElement ? copy.click() : undefined));
  expect(writeText).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(PASSWORD));
  const fallback = container.querySelector("textarea");
  expect(fallback?.readOnly).toBe(true);
  expect(fallback?.getAttribute("aria-label")).toBe("Sign-in details");
  expect(fallback?.value).toContain(`Initial password: ${PASSWORD}`);
  expect(document.activeElement).toBe(fallback);
  expect(fallback?.selectionEnd).toBe(fallback?.value.length);
  // The manual copy sits in the dialog body, directly above the copy action.
  expect(fallback?.closest("div.empty\\:hidden")?.nextElementSibling?.contains(copy)).toBe(true);
});
