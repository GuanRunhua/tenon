import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { AlertDemo } from "./alert-demo.tsx";

it("demonstrates the four statuses and caller-owned actions, dismissal and translated content", async () => {
  const i18n = createI18n();
  await i18n.loadNamespaces("demo");
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <AlertDemo />
    </I18nextProvider>,
  );
  expect(
    Array.from(screen.container.querySelectorAll<HTMLElement>('[data-slot="alert"]'))
      .slice(0, 4)
      .map((alert) => alert.dataset.status),
  ).toStrictEqual(["success", "info", "warning", "error"]);
  await userEvent.click(screen.getByRole("button", { name: "Try sample action", exact: true }));
  await expect.element(screen.getByText("Sample actions: 1")).toBeVisible();
  const restore = screen.getByRole("button", { name: "Show again", exact: true });
  restore.element().focus();
  await userEvent.tab();
  await userEvent.tab();
  await expect.element(screen.getByRole("button", { name: "Close", exact: true })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(restore).toHaveFocus();
  expect(screen.container.querySelectorAll('[data-slot="alert"]')).toHaveLength(7);
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByText("This sample notice can be closed")).toBeVisible();
  await i18n.changeLanguage("zh-CN");
  await expect.element(screen.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
  await expect.element(screen.getByText("示例修改已保存")).toBeVisible();
  expect(screen.container.querySelector('[role="alert"], [aria-live]')).toBeNull();
});
