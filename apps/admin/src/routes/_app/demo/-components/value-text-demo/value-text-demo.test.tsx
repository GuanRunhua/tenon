// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CopyExample } from "./components/copy-example/copy-example.tsx";
import { MaskedExample } from "./components/masked-example/masked-example.tsx";

const i18n = createI18n();
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let root: ReturnType<typeof createRoot> | undefined;

// Mount with the real translation owner and the route's namespace instead of mocking strings.
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
  return container;
}
async function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Clickable element missing");
  }
  await act(async () => element.click());
}
function buttonByText(container: HTMLElement, text: string) {
  return [...container.querySelectorAll("button")].find((button) => button.textContent === text);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("simulates a clipboard failure with the manual-copy fallback and restores the browser's method", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
  // The browser's method lives on Clipboard's prototype, not on the instance.
  const clipboard: object = Object.create({ writeText });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
  const container = await mount(<CopyExample />);
  const toggle = container.querySelector('[role="checkbox"]');
  await click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(true);
  await click(buttonByText(container, "Copy all"));
  expect(writeText).not.toHaveBeenCalled();
  const fallback = container.querySelector("textarea");
  expect(fallback?.value.split("\n")).toHaveLength(8);
  expect(document.activeElement).toBe(fallback);
  await click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(false);
  await click(buttonByText(container, "Copy all"));
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^7KQ2-M9XD\nP4LW-8RTZ/));
  expect(buttonByText(container, "Copied")).toBeDefined();
  // Leaving the Demo while it simulates a failure also gives the method back.
  await click(toggle);
  expect(Object.hasOwn(clipboard, "writeText")).toBe(true);
  await act(async () => root?.unmount());
  root = undefined;
  expect(Object.hasOwn(clipboard, "writeText")).toBe(false);
});

it("reveals masked ends locally and loads the fetched number, with retry after a simulated failure", async () => {
  vi.useFakeTimers();
  const container = await mount(<MaskedExample />);
  const showButtons = () =>
    container.querySelectorAll<HTMLButtonElement>('button[aria-label="Show mobile number"]');
  // The credential slip starts revealed in groups of four.
  expect(container.textContent).toContain("Q7mz 4KpR 2xWb 9TcN");
  expect(container.textContent?.match(/138\*{4}5678/g)).toHaveLength(2);
  await click(showButtons()[0]);
  expect(container.textContent).toContain("13812345678");
  await click(container.querySelector('[role="checkbox"]'));
  await click(showButtons()[0]);
  expect(container.textContent).toContain("Loading full value…");
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Couldn't load the full value.",
  );
  expect(buttonByText(container, "Try again")).toBeDefined();
  // Turning the simulation off starts the fetched value afresh, so the next reveal succeeds.
  await click(container.querySelector('[role="checkbox"]'));
  expect(container.querySelector('[role="alert"]')).toBeNull();
  await click(showButtons()[0]);
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(container.querySelectorAll('button[aria-label="Hide mobile number"]')).toHaveLength(2);
  expect(container.textContent?.match(/13812345678/g)).toHaveLength(2);
});
