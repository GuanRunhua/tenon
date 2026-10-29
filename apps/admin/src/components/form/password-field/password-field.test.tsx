// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PasswordField } from "./password-field.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Keep the real controlled owner so label-action renders cannot replace the password input.
function PasswordForm({ hasAction }: { hasAction: boolean }) {
  const [value, setValue] = useState("current-secret");
  return (
    <FormPresentation profile={{ layout: "vertical" }}>
      <PasswordField
        label="Password"
        labelAction={hasAction ? <a href="/forgot-password">Forgot password?</a> : undefined}
        value={value}
        onValueChange={setValue}
        onBlur={() => {}}
        autoComplete="current-password"
        enterKeyHint="go"
        error="Password rejected"
        disabled={false}
      />
    </FormPresentation>
  );
}

it("keeps recovery outside the actual label and preserves input, focus, error and visibility", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = (hasAction: boolean) =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <PasswordForm hasAction={hasAction} />
      </I18nextProvider>,
    );
  await act(async () => render(false));
  const input = container.querySelector("input");
  expect(input).not.toBeNull();
  expect(container.querySelector(".tenon-form-label-region")).toBeNull();
  expect(container.querySelector(".tenon-form-field > label")).not.toBeNull();
  await act(async () => input?.focus());
  await act(async () => render(true));
  expect(container.querySelector("input")).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input?.value).toBe("current-secret");
  expect(input?.getAttribute("autocomplete")).toBe("current-password");
  const label = container.querySelector("label");
  const action = container.querySelector("a");
  expect(label?.htmlFor).toBe(input?.id);
  expect(action?.closest("label")).toBeNull();
  expect(action?.parentElement).toBe(label?.parentElement);
  expect(input?.getAttribute("aria-invalid")).toBe("true");
  expect(
    input
      ?.getAttribute("aria-describedby")
      ?.split(" ")
      .some((id) => document.getElementById(id)?.textContent === "Password rejected"),
  ).toBe(true);
  const toggle = container.querySelector("button");
  await act(async () => toggle?.click());
  expect(input?.type).toBe("text");
  await act(async () => render(false));
  expect(container.querySelector("input")).toBe(input);
  expect(input?.type).toBe("text");
  expect(container.querySelector(".tenon-form-label-region")).toBeNull();
});
