import { createRef, useState } from "react";
import type { ComponentProps } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { PasswordInput } from "./password-input.tsx";

// The input's owner keeps its text, as a form field does.
function Owner(props: ComponentProps<typeof PasswordInput>) {
  const [value, setValue] = useState("secret");
  return (
    <I18nextProvider i18n={createI18n()}>
      <PasswordInput
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label="Password"
        {...props}
      />
    </I18nextProvider>
  );
}

it("reveals and hides its own value without replacing the input or its text", async () => {
  const screen = await render(<Owner />);
  const input = screen.getByLabelText("Password").element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected the password input");
  }
  const show = screen.getByRole("button", { name: "Show password" });
  await expect.element(show).toHaveAttribute("type", "button");
  await expect.element(show).toHaveAttribute("aria-pressed", "false");
  expect(input.type).toBe("password");
  await userEvent.click(show);
  const hide = screen.getByRole("button", { name: "Hide password" });
  await expect.element(hide).toHaveAttribute("aria-pressed", "true");
  expect(input.type).toBe("text");
  expect(input.value).toBe("secret");
  expect(input.isConnected).toBe(true);
  await userEvent.click(hide);
  await expect.element(screen.getByRole("button", { name: "Show password" })).toBeVisible();
  expect(input.type).toBe("password");
  expect(screen.getByLabelText("Password").element()).toBe(input);
});

it("follows controlled visibility and reports each toggle", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  const screen = await render(<Owner isVisible onVisibilityChange={change} />);
  const input = screen.getByLabelText("Password").element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected the password input");
  }
  expect(input.type).toBe("text");
  await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  // The owner decides, so the value stays revealed until it changes the prop.
  await expect.element(screen.getByRole("button", { name: "Hide password" })).toBeVisible();
  expect(input.type).toBe("text");
});

it("still reveals when a caller only listens to the change", async () => {
  const change = vi.fn<(isVisible: boolean) => void>();
  const screen = await render(<Owner onVisibilityChange={change} />);
  const input = screen.getByLabelText("Password").element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected the password input");
  }
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  await expect.element(screen.getByRole("button", { name: "Hide password" })).toBeVisible();
  expect(input.type).toBe("text");
});

it("passes input attributes through and disables both controls together", async () => {
  const ref = createRef<HTMLInputElement>();
  const screen = await render(
    <Owner
      ref={ref}
      autoComplete="new-password"
      enterKeyHint="go"
      className="caller-class"
      disabled
    />,
  );
  const input = screen.getByLabelText("Password").element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected the password input");
  }
  expect(ref.current).toBe(input);
  expect(input.autocomplete).toBe("new-password");
  expect(input.getAttribute("enterkeyhint")).toBe("go");
  expect(input.classList.contains("caller-class")).toBe(true);
  // A password is exact text: browsers must not rewrite or spell-check it.
  expect(input.getAttribute("autocapitalize")).toBe("none");
  expect(input.getAttribute("autocorrect")).toBe("off");
  expect(input.getAttribute("spellcheck")).toBe("false");
  await expect.element(screen.getByLabelText("Password")).toBeDisabled();
  await expect.element(screen.getByRole("button", { name: "Show password" })).toBeDisabled();
});
