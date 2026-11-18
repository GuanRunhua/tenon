import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { CredentialSlip } from "./credential-slip.tsx";

const PASSWORD = "AbcD2345EfgH6789";
afterEach(() => vi.restoreAllMocks());

it("shows the password in groups of four with a local show/hide toggle in both languages", async () => {
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  await render(
    <I18nextProvider i18n={i18n}>
      <CredentialSlip email="new@example.test" password={PASSWORD} />
    </I18nextProvider>,
  );
  const password = page.getByRole("definition").last();
  await expect.element(password).toHaveTextContent("AbcD 2345 EfgH 6789");
  const toggle = page.getByRole("button", { name: "Hide password", exact: true });
  await expect.element(toggle).not.toHaveAttribute("aria-pressed");
  await userEvent.click(toggle);
  await expect.element(password).toHaveTextContent("•".repeat(16));
  await expect
    .element(page.getByRole("button", { name: "Show password", exact: true }))
    .toBeVisible();
  await i18n.changeLanguage("zh-CN");
  await userEvent.click(page.getByRole("button", { name: "显示密码", exact: true }));
  await expect.element(page.getByRole("button", { name: "隐藏密码", exact: true })).toBeVisible();
});

it("groups the password by grapheme, keeping joined emoji and flags whole", async () => {
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  await render(
    <I18nextProvider i18n={i18n}>
      <CredentialSlip email="new@example.test" password="ab👨‍👩‍👧🇦🇺cdefg" />
    </I18nextProvider>,
  );
  const password = page.getByRole("definition").last();
  await expect.poll(() => password.element().textContent).toBe("ab👨‍👩‍👧🇦🇺 cdef g");
});

it("focuses the labelled copy action and opens a selected manual copy above the actions when the clipboard fails", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  await render(
    <I18nextProvider i18n={i18n}>
      <CredentialSlip email="new@example.test" password={PASSWORD} />
    </I18nextProvider>,
  );
  const copy = page.getByRole("button", { name: "Copy sign-in details", exact: true });
  await expect.element(copy).toHaveFocus();
  // The reveal control and Copy are the only actions; closing belongs to the overlay.
  expect(page.getByRole("button").elements()).toHaveLength(2);
  await userEvent.click(copy);
  const text = [
    `Sign-in URL: ${new URL("/sign-in", window.location.origin).href}`,
    "Email: new@example.test",
    `Initial password: ${PASSWORD}`,
    i18n.t("common:credentials.setupNote"),
  ].join("\n");
  await expect.poll(() => writeText).toHaveBeenCalledExactlyOnceWith(text);
  const fallback = page.getByRole("textbox", { name: "Sign-in details", exact: true });
  await expect.element(fallback).toHaveValue(text);
  expect(fallback.element()).toHaveProperty("readOnly", true);
  await expect.element(fallback).toHaveFocus();
  expect(fallback.element()).toHaveProperty("selectionStart", 0);
  expect(fallback.element()).toHaveProperty("selectionEnd", text.length);
  expect(fallback.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    copy.element().getBoundingClientRect().top,
  );
});
