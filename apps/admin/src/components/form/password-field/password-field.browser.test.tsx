import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PasswordField } from "./password-field.tsx";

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

// Headless Chromium has a fine pointer, which the old `matchMedia → false` stub implied.
it("keeps recovery outside the actual label and preserves input, focus, error and visibility", async () => {
  const i18n = createI18n();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <PasswordForm hasAction={false} />
    </I18nextProvider>,
  );
  const input = screen.getByLabelText(/^Password/).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Password input missing");
  }
  const fieldRoot = input.closest("[data-form-field]");
  // Without an action the label sits directly in the field, with no label region around it.
  expect(screen.container.querySelector("label")?.parentElement).toBe(fieldRoot);
  input.focus();
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <PasswordForm hasAction />
    </I18nextProvider>,
  );
  const action = screen.getByRole("link", { name: "Forgot password?" });
  await expect.element(action).toBeVisible();
  expect(screen.container.querySelector("input")).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("current-secret");
  expect(input.getAttribute("autocomplete")).toBe("current-password");
  const label = screen.container.querySelector("label");
  expect(label?.htmlFor).toBe(input.id);
  expect(action.element().closest("label")).toBeNull();
  expect(action.element().parentElement).toBe(label?.parentElement);
  expect(label?.parentElement).not.toBe(fieldRoot);
  // The recovery link shares the label's line, after it.
  const labelBox = label?.getBoundingClientRect();
  const actionBox = action.element().getBoundingClientRect();
  expect(labelBox === undefined ? -1 : actionBox.left - labelBox.right).toBeGreaterThanOrEqual(0);
  expect(labelBox === undefined ? false : actionBox.top < labelBox.bottom).toBe(true);
  expect(labelBox === undefined ? false : actionBox.bottom > labelBox.top).toBe(true);
  await expect.element(screen.getByLabelText(/^Password/)).toHaveAttribute("aria-invalid", "true");
  expect(
    input
      .getAttribute("aria-describedby")
      ?.split(" ")
      .some((id) => document.getElementById(id)?.textContent === "Password rejected"),
  ).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  await expect.poll(() => input.type).toBe("text");
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <PasswordForm hasAction={false} />
    </I18nextProvider>,
  );
  await expect
    .element(screen.getByRole("link", { name: "Forgot password?" }))
    .not.toBeInTheDocument();
  expect(screen.container.querySelector("input")).toBe(input);
  expect(input.type).toBe("text");
  expect(screen.container.querySelector("label")?.parentElement).toBe(fieldRoot);
});
