import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupUserTable, renderUserTable, OWNER } from "#test/user-table.tsx";

afterEach(cleanupUserTable);

// Reading an entry renews the cache's time of last use; compare the settings it keeps.
function parseSettingsWithoutSavedAt(entry: string | null) {
  const { savedAt: _savedAt, ...settings }: Record<string, unknown> = JSON.parse(entry ?? "{}");
  return settings;
}
it("gives wide leftover space to the first widest data column while retaining manual and base widths", async () => {
  const saved = JSON.stringify({
    version: 2,
    savedAt: Date.now(),
    sizes: {
      name: 372.5,
      email: 311.5,
      status: 202.5,
      createdAt: 196.5,
      lastSignInAt: 192,
      roles: 240,
      actions: 52,
    },
    hidden: ["twoFactorEnabled"],
    pinning: { start: [], end: [] },
  });
  localStorage.setItem(`tenon.table:${OWNER}:users`, saved);
  const write = vi.spyOn(Storage.prototype, "setItem");
  await renderUserTable(undefined, false, 1660);
  const table = page.getByRole("table").element();
  expect(table?.querySelectorAll("colgroup col")).toHaveLength(7);
  expect(page.getByRole("row").first().getByRole("cell").elements()).toHaveLength(7);
  expect(page.getByRole("row").last().getByRole("cell").elements()).toHaveLength(7);
  expect(
    [0, 1, 2, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["372.5px", "311.5px", "202.5px", "196.5px", "192px", "240px", "52px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1567px");
  await expect
    .poll(() =>
      page
        .getByRole("row")
        .last()
        .getByRole("cell")
        .elements()
        .map((cell) => Math.round(cell.getBoundingClientRect().width * 2) / 2),
    )
    .toStrictEqual([463.5, 311.5, 202.5, 196.5, 192, 240, 52]);

  expect(page.getByRole("separator", { name: "Resize Actions", exact: true }).query()).toBeNull();
  expect(
    parseSettingsWithoutSavedAt(localStorage.getItem(`tenon.table:${OWNER}:users`)),
  ).toStrictEqual(parseSettingsWithoutSavedAt(saved));
  // Only the mount's read renewed the entry.
  expect(write.mock.calls.filter(([key]) => key === `tenon.table:${OWNER}:users`)).toHaveLength(1);
});

it("declares the approved fixed widths and a default end-pinned 52px actions column without a header", async () => {
  await renderUserTable();
  const table = page.getByRole("table").element();
  expect(
    [0, 1, 2, 3, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["280px", "280px", "208px", "144px", "192px", "192px", "240px", "52px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1588px");
  await expect
    .poll(() =>
      page
        .getByRole("row")
        .last()
        .getByRole("cell")
        .elements()
        .map((cell) => Math.round(cell.getBoundingClientRect().width)),
    )
    .toStrictEqual([280, 280, 208, 144, 192, 192, 240, 52]);

  expect(page.getByRole("row").first().getByRole("cell").last().element()?.textContent).toBe("");
  expect(
    getComputedStyle(page.getByRole("row").last().getByRole("cell").last().element()).position,
  ).toBe("sticky");
  expect(page.getByRole("separator", { name: "Resize Actions", exact: true }).query()).toBeNull();
});

it("enables the shared view tools and fullscreen without replacing Users cells", async () => {
  const { i18n } = await renderUserTable();
  const group = page.getByRole("group", { name: "Table view tools" });
  expect(
    Array.from(group.getByRole("button").elements(), (button) => button.getAttribute("aria-label")),
  ).toStrictEqual(["Refresh", "Full screen", "Table settings"]);
  const name = page.getByRole("row").last().getByRole("cell").first().element();
  await userEvent.click(page.getByRole("button", { name: "Full screen", exact: true }));
  const exit = page.getByRole("button", { name: "Exit full screen", exact: true });
  await expect.element(exit).toBeVisible();
  expect(page.getByRole("row").last().getByRole("cell").first().element()).toBe(name);
  await i18n.changeLanguage("zh-CN");
  const exitZh = page.getByRole("button", { name: "退出全屏", exact: true });
  await expect.element(exitZh).toBeVisible();
  await userEvent.click(exitZh);
  await expect.element(exitZh).not.toBeInTheDocument();
});

it("uses account-scoped Users storage and keeps name/actions unhideable", async () => {
  await renderUserTable();
  await userEvent.click(page.getByRole("button", { name: "Table settings", exact: true }));
  await expect
    .element(page.getByRole("dialog", { name: "Table settings", exact: true }))
    .toBeVisible();
  expect(
    page
      .getByRole("checkbox", { name: "Name", exact: true })
      .query()
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  expect(
    page
      .getByRole("checkbox", { name: "Actions", exact: true })
      .query()
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  await userEvent.click(page.getByRole("checkbox", { name: "Email", exact: true }));
  await expect
    .element(page.getByRole("checkbox", { name: "Email", exact: true }))
    .not.toBeChecked();
  await expect
    .poll(() => localStorage.getItem(`tenon.table:${OWNER}:users`))
    .toContain('"hidden":["email"]');
});
