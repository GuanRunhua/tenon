import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { ListEmpty } from "./list-empty.tsx";

const i18n = createI18n();

function renderListEmpty(hasFilters: boolean, onClear = () => {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <ListEmpty hasFilters={hasFilters} emptyTitle="No users yet" onClear={onClear} />
    </I18nextProvider>,
  );
}

it("distinguishes missing data from a filtered result and offers clearing only for the latter", async () => {
  const empty = await renderListEmpty(false);
  await expect.element(page.getByText("No users yet")).toBeVisible();
  await expect.element(page.getByText("No matching results")).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  await empty.unmount();

  const onClear = vi.fn<() => void>();
  await renderListEmpty(true, onClear);
  await expect.element(page.getByText("No matching results")).toBeVisible();
  await expect.element(page.getByText("No users yet")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Clear filters" }));
  expect(onClear).toHaveBeenCalledOnce();
});

it("renders on the shared Empty with an icon box", async () => {
  await renderListEmpty(true);
  await expect.element(page.getByText("No matching results")).toBeVisible();
  // The decorative icon box has no role or name, so only its slot reaches it.
  const box = document.querySelector<HTMLElement>('[data-slot="empty"] [data-slot="empty-icon"]');
  const icon = box?.querySelector("svg");
  if (!box || !icon) {
    throw new Error("The empty state has no icon box");
  }
  const boxRect = box.getBoundingClientRect();
  const iconRect = icon.getBoundingClientRect();
  // The icon variant draws a filled square around a smaller, centred glyph.
  expect(getComputedStyle(box).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(boxRect.width).toBe(boxRect.height);
  expect(iconRect.width).toBeLessThan(boxRect.width);
  expect(iconRect.left - boxRect.left).toBeCloseTo(boxRect.right - iconRect.right, 0);
});
