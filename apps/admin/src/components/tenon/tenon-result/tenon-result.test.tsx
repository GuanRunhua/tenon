// @vitest-environment jsdom
import { RiMailSendLine } from "@remixicon/react";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonResult } from "./tenon-result.tsx";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(children: ReactNode, language = "en") {
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>));
  return container;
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
] as const)(
  "gives every status an icon in its role colour and a default %s title",
  async (language, titles) => {
    expect(STATUSES).toHaveLength(6);
    const container = await mount(
      STATUSES.map((status) => <TenonResult key={status} status={status} headingLevel={2} />),
      language,
    );
    const results = Array.from(container.querySelectorAll<HTMLElement>('[data-slot="empty"]'));
    expect(results.map((result) => result.dataset.status)).toStrictEqual([...STATUSES]);
    expect(results.map((result) => result.querySelector("h2")?.textContent)).toStrictEqual([
      ...titles,
    ]);
    const media = results.map((result) => result.querySelector('[data-slot="empty-icon"]'));
    expect(
      media.map((node) => node?.querySelector('svg[aria-hidden="true"]') !== null),
    ).toStrictEqual(STATUSES.map(() => true));
    const tones = [
      "text-success",
      "text-destructive",
      "text-info",
      "text-warning",
      "text-muted-foreground",
      "text-muted-foreground",
    ];
    expect(media.map((node, index) => node?.classList.contains(tones[index] ?? ""))).toStrictEqual(
      STATUSES.map(() => true),
    );
    expect(media.every((node) => !node?.classList.contains("text-foreground"))).toBe(true);
    // Chinese titles use neutral tracking.
    expect(
      results.every(
        (result) =>
          result
            .querySelector('[data-slot="empty-title"]')
            ?.classList.contains("tracking-normal") ===
          (language === "zh-CN"),
      ),
    ).toBe(true);
  },
);

it("renders a full page's outcome as a focusable h1 with overridden title, description and actions", async () => {
  const container = await mount(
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
  const heading = container.querySelector("h1");
  expect(heading?.textContent).toBe("Roles are restricted");
  expect(heading?.getAttribute("tabindex")).toBe("-1");
  expect(container.querySelector('[data-slot="empty-description"]')?.textContent).toBe(
    "Ask an administrator.Error 40300",
  );
  const actions = container.querySelector('[data-slot="empty-content"]');
  expect(Array.from(actions?.children ?? [], (child) => child.textContent)).toStrictEqual([
    "Go to Home",
    "Retry",
  ]);
  expect(actions?.classList.contains("flex-row")).toBe(true);
});

it("replaces a preset's icon while keeping its role colour", async () => {
  const container = await mount(
    <>
      <TenonResult status="success" icon={RiMailSendLine} headingLevel={2} />
      <RiMailSendLine data-reference="" />
    </>,
  );
  const media = container.querySelector('[data-slot="empty-icon"]');
  expect(media?.classList.contains("text-success")).toBe(true);
  expect(media?.querySelector('svg[aria-hidden="true"] path')?.getAttribute("d")).toBe(
    container.querySelector("svg[data-reference] path")?.getAttribute("d"),
  );
});

it("omits the description and actions it was not given and leaves lower headings unfocusable", async () => {
  const container = await mount(<TenonResult status="success" headingLevel={3} />);
  expect(container.querySelector("h3")?.hasAttribute("tabindex")).toBe(false);
  expect(container.querySelector('[data-slot="empty-description"]')).toBeNull();
  expect(container.querySelector('[data-slot="empty-content"]')).toBeNull();
});
