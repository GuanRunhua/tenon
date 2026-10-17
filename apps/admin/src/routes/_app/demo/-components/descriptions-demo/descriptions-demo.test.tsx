// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { DescriptionsDemo } from "./descriptions-demo.tsx";

const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("shows the synthetic record through every TenonDescriptions example in both languages", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.loadNamespaces("demo");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <DescriptionsDemo />
      </I18nextProvider>,
    ),
  );
  // Sheet (two sections), detail page, map, both layouts, both label modes and two width frames.
  expect(container.querySelectorAll("dl")).toHaveLength(10);
  const text = container.textContent ?? "";
  for (const value of ["2 hours ago", "Verified", "Not recorded", "Chrome · macOS", "Operations"]) {
    expect(text).toContain(value);
  }
  expect(container.querySelectorAll('button[aria-label="Copy Request ID"]')).toHaveLength(1);
  // The long note stacks as a vertical item.
  const verticalValues = [...container.querySelectorAll('[data-layout="vertical"] dd')];
  expect(verticalValues.some((value) => value.textContent?.includes("quarterly"))).toBe(true);
  // Only the one-line block truncates its labels instead of wrapping them.
  const labelBlocks = [...container.querySelectorAll("dl")].filter((list) =>
    list.textContent?.includes("Sessions signed out on other devices"),
  );
  expect(
    labelBlocks.map((list) => list.querySelector("dt")?.classList.contains("truncate")),
  ).toEqual([false, true]);
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(container.textContent).toContain("2小时前");
  expect(container.textContent).toContain("已验证");
});
