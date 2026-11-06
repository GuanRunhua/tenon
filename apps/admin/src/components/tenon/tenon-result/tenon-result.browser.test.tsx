import { RiMailSendLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonResult } from "./tenon-result.tsx";

async function mount(children: ReactNode, language = "en") {
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  return render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>);
}

const STATUSES = ["success", "error", "info", "warning", "403", "404"] as const;

it.each([
  [
    "en",
    [
      "Success",
      "Something went wrong",
      "Notice",
      "Warning",
      "You don't have access",
      "Page not found",
    ],
  ],
  ["zh-CN", ["操作成功", "出错了", "提示", "警告", "无权访问", "找不到页面"]],
] as const)("gives every status an icon and a default %s title", async (language, titles) => {
  expect(STATUSES).toHaveLength(6);
  const screen = await mount(
    STATUSES.map((status) => <TenonResult key={status} status={status} headingLevel={2} />),
    language,
  );
  expect(
    screen
      .getByRole("heading", { level: 2 })
      .elements()
      .map((h) => h.textContent),
  ).toStrictEqual([...titles]);
  // The status marker and the decorative icon have no role or name.
  const results = Array.from(screen.container.querySelectorAll<HTMLElement>('[data-slot="empty"]'));
  expect(results.map((result) => result.dataset.status)).toStrictEqual([...STATUSES]);
  expect(
    results.map(
      (result) => result.querySelector('[data-slot="empty-icon"] svg[aria-hidden="true"]') !== null,
    ),
  ).toStrictEqual(STATUSES.map(() => true));
});

it("renders a full page's outcome as a focusable h1 with overridden title, description and actions", async () => {
  const screen = await mount(
    <TenonResult
      status="403"
      title="Roles are restricted"
      description={
        <>
          Ask an administrator.<span>Error 40300</span>
        </>
      }
      actions={
        <>
          <a href="/">Go to Home</a>
          <button type="button">Retry</button>
        </>
      }
    />,
  );
  const heading = screen.getByRole("heading", { level: 1 });
  await expect.element(heading).toHaveTextContent("Roles are restricted");
  // Navigation focuses the h1 by script; it stays out of the Tab order.
  heading.element().focus();
  await expect.element(heading).toHaveFocus();
  await userEvent.tab();
  await expect.element(screen.getByRole("link", { name: "Go to Home" })).toHaveFocus();
  await userEvent.tab({ shift: true });
  await expect.element(heading).not.toHaveFocus();
  expect(screen.container.querySelector('[data-slot="empty-description"]')?.textContent).toBe(
    "Ask an administrator.Error 40300",
  );
  const actions = screen.container.querySelector('[data-slot="empty-content"]');
  expect(Array.from(actions?.children ?? [], (child) => child.textContent)).toStrictEqual([
    "Go to Home",
    "Retry",
  ]);
});

it("replaces a preset's icon", async () => {
  const screen = await mount(
    <>
      <TenonResult status="success" icon={RiMailSendLine} headingLevel={2} />
      <RiMailSendLine data-reference="" />
    </>,
  );
  const media = screen.container.querySelector('[data-slot="empty-icon"]');
  expect(media?.querySelector('svg[aria-hidden="true"] path')?.getAttribute("d")).toBe(
    screen.container.querySelector("svg[data-reference] path")?.getAttribute("d"),
  );
});

it("omits the description and actions it was not given and leaves lower headings unfocusable", async () => {
  const screen = await mount(<TenonResult status="success" headingLevel={3} />);
  const heading = screen.getByRole("heading", { level: 3 });
  heading.element().focus();
  await expect.element(heading).not.toHaveFocus();
  expect(screen.container.querySelector('[data-slot="empty-description"]')).toBeNull();
  expect(screen.container.querySelector('[data-slot="empty-content"]')).toBeNull();
});
