// @vitest-environment jsdom
import { act, createRef, useState } from "react";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PasswordInput } from "./password-input.tsx";

let root: ReturnType<typeof createRoot> | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// The input's owner keeps its text, as a form field does.
function Owner(props: ComponentProps<typeof PasswordInput>) {
  const [value, setValue] = useState("secret");
  return (
    <PasswordInput
      value={value}
      onChange={(event) => setValue(event.target.value)}
      aria-label="Password"
      {...props}
    />
  );
}

async function mount(props: ComponentProps<typeof PasswordInput> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <Owner {...props} />
      </I18nextProvider>,
    ),
  );
  const input = container.querySelector("input");
  const toggle = container.querySelector("button");
  if (!input || !toggle) {
    throw new Error("Expected the input and its visibility button");
  }
  return { input, toggle };
}

it("reveals and hides its own value without replacing the input or its text", async () => {
  const { input, toggle } = await mount();
  expect(input.type).toBe("password");
  expect(toggle.getAttribute("type")).toBe("button");
  expect(toggle.getAttribute("aria-label")).toBe("Show password");
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  await act(async () => toggle.click());
  expect(input.type).toBe("text");
  expect(input.value).toBe("secret");
  expect(toggle.getAttribute("aria-label")).toBe("Hide password");
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await act(async () => toggle.click());
  expect(input.type).toBe("password");
});

it("follows controlled visibility and reports each toggle", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  const { input, toggle } = await mount({ isVisible: true, onVisibilityChange: change });
  expect(input.type).toBe("text");
  await act(async () => toggle.click());
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  // The owner decides, so the value stays revealed until it changes the prop.
  expect(input.type).toBe("text");
});

it("still reveals when a caller only listens to the change", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  const { input, toggle } = await mount({ onVisibilityChange: change });
  await act(async () => toggle.click());
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  expect(input.type).toBe("text");
});

it("passes input attributes through and disables both controls together", async () => {
  const ref = createRef<HTMLInputElement>();
  const { input, toggle } = await mount({
    ref,
    autoComplete: "new-password",
    enterKeyHint: "go",
    className: "caller-class",
    disabled: true,
  });
  expect(ref.current).toBe(input);
  expect(input.autocomplete).toBe("new-password");
  expect(input.getAttribute("enterkeyhint")).toBe("go");
  expect(input.className).toContain("caller-class");
  // A password is exact text: browsers must not rewrite or spell-check it.
  expect(input.getAttribute("autocapitalize")).toBe("none");
  expect(input.getAttribute("autocorrect")).toBe("off");
  expect(input.getAttribute("spellcheck")).toBe("false");
  expect(input.disabled).toBe(true);
  expect(toggle.disabled).toBe(true);
});
