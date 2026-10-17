// @vitest-environment jsdom
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonMaskedText } from "./tenon-masked-text.tsx";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount(children: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<I18nextProvider i18n={createI18n()}>{children}</I18nextProvider>),
  );
  return container;
}

function text(container: HTMLElement) {
  return container.querySelector("span > span")?.textContent;
}

it("toggles a value on the page locally with show/hide names and no pressed state", async () => {
  const container = await mount(
    <>
      <TenonMaskedText label="password" value="Q7mz4KpR2xWb9TcN" />
      <TenonMaskedText label="mobile number" value="13812345678" mask={{ head: 3, tail: 4 }} />
      <TenonMaskedText label="code" value="1234" mask={{ head: 3, tail: 4 }} />
    </>,
  );
  const [password, mobile, short] = Array.from(container.children, (child) => child as HTMLElement);
  const toggle = password?.querySelector("button");
  expect(password?.firstElementChild?.textContent).toBe("•".repeat(16));
  expect(mobile?.firstElementChild?.textContent).toBe("138****5678");
  expect(short?.firstElementChild?.textContent).toBe("****");
  expect(toggle?.getAttribute("aria-label")).toBe("Show password");
  // The changing name is the toggle's one state cue; a pressed state would repeat it.
  expect(toggle?.hasAttribute("aria-pressed")).toBe(false);
  await act(async () => toggle?.click());
  expect(password?.firstElementChild?.textContent).toBe("Q7mz4KpR2xWb9TcN");
  expect(toggle?.getAttribute("aria-label")).toBe("Hide password");
  expect(toggle?.hasAttribute("aria-pressed")).toBe(false);
  await act(async () => toggle?.click());
  expect(password?.firstElementChild?.textContent).toBe("•".repeat(16));
});

it("starts revealed and formats the value when asked", async () => {
  const container = await mount(
    <TenonMaskedText
      label="password"
      value="Q7mz4KpR2xWb9TcN"
      defaultRevealed
      format={(value) => value.match(/.{1,4}/g)?.join(" ") ?? value}
    />,
  );
  expect(text(container)).toBe("Q7mz 4KpR 2xWb 9TcN");
  expect(container.querySelector("button")?.getAttribute("aria-label")).toBe("Hide password");
});

it("loads a caller-fetched value with inline loading and a retryable error, keeping focus on the toggle and caching the value", async () => {
  const pending: { resolve: (value: string) => void; reject: (error: unknown) => void }[] = [];
  const reveal = vi.fn<() => Promise<string>>(
    () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  );
  const container = await mount(
    <TenonMaskedText label="mobile number" mask="138****5678" reveal={reveal} />,
  );
  const toggle = container.querySelector("button");
  toggle?.focus();
  expect(text(container)).toBe("138****5678");
  await act(async () => toggle?.click());
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role="status"]')?.textContent).toBe("Loading full value…");
  expect(toggle?.getAttribute("aria-disabled")).toBe("true");
  expect(toggle?.disabled).toBe(false);
  // A second press while loading sends no second request.
  await act(async () => toggle?.click());
  expect(reveal).toHaveBeenCalledTimes(1);
  await act(async () => pending[0]?.reject(new Error("Offline")));
  const alert = container.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("Couldn't load the full value.");
  expect(container.querySelector('[role="status"]')).toBeNull();
  expect(toggle?.hasAttribute("aria-disabled")).toBe(false);
  expect(document.activeElement).toBe(toggle);
  expect(text(container)).toBe("138****5678");
  const retry = alert?.querySelector("button");
  expect(retry?.textContent).toBe("Try again");
  await act(async () => retry?.click());
  expect(document.activeElement).toBe(toggle);
  expect(reveal).toHaveBeenCalledTimes(2);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  await act(async () => pending[1]?.resolve("13812345678"));
  expect(text(container)).toBe("13812345678");
  expect(toggle?.getAttribute("aria-label")).toBe("Hide mobile number");
  expect(document.activeElement).toBe(toggle);
  await act(async () => toggle?.click());
  expect(text(container)).toBe("138****5678");
  await act(async () => toggle?.click());
  expect(text(container)).toBe("13812345678");
  expect(reveal).toHaveBeenCalledTimes(2);
});
