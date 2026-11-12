import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupUserTable, renderUserTable, OWNER } from "#test/user-table.tsx";

afterEach(cleanupUserTable);
it("includes wide trailing residual space in unpinned Actions while retaining manual and base widths", async () => {
  const saved = JSON.stringify({
    version: 1,
    savedAt: Date.now(),
    sizes: {
      name: 372.5,
      email: 311.5,
      status: 202.5,
      createdAt: 196.5,
      lastSignInAt: 192,
      roles: 240,
      actions: 96,
    },
    resized: ["name", "email", "status", "createdAt", "lastSignInAt", "roles"],
    hidden: ["twoFactorEnabled"],
    pinning: { start: [], end: [] },
  });
  localStorage.setItem(`tenon.table:${OWNER}:users`, saved);
  const write = vi.spyOn(Storage.prototype, "setItem");
  await renderUserTable(undefined, false, 1660);
  const table = page.getByRole("table").element();
  expect(table?.querySelectorAll("colgroup col")).toHaveLength(8);
  expect(page.getByRole("row").first().getByRole("cell").elements()).toHaveLength(7);
  expect(page.getByRole("row").last().getByRole("cell").elements()).toHaveLength(7);
  expect(
    page.getByRole("row").first().getByRole("cell").last().element()?.getAttribute("colspan"),
  ).toBe("2");
  expect(
    page.getByRole("row").last().getByRole("cell").last().element()?.getAttribute("colspan"),
  ).toBe("2");
  expect(table?.querySelector("[data-spacer]")).toBeNull();
  expect(
    [0, 1, 2, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["372.5px", "311.5px", "202.5px", "196.5px", "192px", "240px", "96px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1611px");
  await expect
    .poll(() =>
      page
        .getByRole("row")
        .last()
        .getByRole("cell")
        .elements()
        .map((cell) => Math.round(cell.getBoundingClientRect().width * 2) / 2),
    )
    .toStrictEqual([372.5, 311.5, 202.5, 196.5, 192, 240, 143]);

  expect(page.getByRole("separator", { name: "Resize Actions", exact: true }).query()).toBeNull();
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toBe(saved);
  expect(write).not.toHaveBeenCalled();
});

it("declares the approved fixed widths and visible localized default end-pinned actions", async () => {
  const { i18n } = await renderUserTable();
  const table = page.getByRole("table").element();
  expect(
    [0, 1, 2, 3, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["280px", "280px", "208px", "144px", "192px", "192px", "240px", "96px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1632px");
  await expect
    .poll(() =>
      page
        .getByRole("row")
        .last()
        .getByRole("cell")
        .elements()
        .map((cell) => Math.round(cell.getBoundingClientRect().width)),
    )
    .toStrictEqual([280, 280, 208, 144, 192, 192, 240, 96]);

  expect(page.getByRole("row").first().getByRole("cell").last().element()?.textContent).toBe(
    "Actions",
  );
  // A visually hidden label would leave a 1px box; the visible label spans its text.
  const headerLabel = (text: string) =>
    page.getByRole("row").first().getByRole("cell").last().getByText(text, { exact: true });
  expect(headerLabel("Actions").element().getBoundingClientRect().width).toBeGreaterThan(1);
  expect(
    getComputedStyle(page.getByRole("row").last().getByRole("cell").last().element()).position,
  ).toBe("sticky");
  expect(page.getByRole("separator", { name: "Resize Actions", exact: true }).query()).toBeNull();
  await i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("cell", { name: "操作", exact: true })).toBeVisible();
  expect(headerLabel("操作").element().getBoundingClientRect().width).toBeGreaterThan(1);
});

it("enables the shared view tools and fullscreen without replacing Users cells", async () => {
  const { i18n } = await renderUserTable();
  const group = page.getByRole("group", { name: "Table view tools" });
  expect(
    Array.from(group.getByRole("button").elements(), (button) => button.getAttribute("aria-label")),
  ).toStrictEqual(["Refresh", "Settings", "Full screen"]);
  const toggle = page.getByRole("button", { name: "Full screen", exact: true }).element();
  const name = page.getByRole("row").last().getByRole("cell").first().element();
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Expected the Users fullscreen control");
  }
  await userEvent.click(toggle);
  await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe("true");
  expect(page.getByRole("row").last().getByRole("cell").first().element()).toBe(name);
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => toggle.getAttribute("aria-label")).toBe("退出全屏");
  await userEvent.click(toggle);
  await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe("false");
});

it("uses account-scoped Users storage and keeps name/actions unhideable", async () => {
  await renderUserTable();
  await userEvent.click(page.getByRole("button", { name: "Settings", exact: true }));
  await expect.element(page.getByRole("dialog")).toBeVisible();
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
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));
  await expect
    .poll(() => localStorage.getItem(`tenon.table:${OWNER}:users`))
    .toContain('"hidden":["email"]');
});
