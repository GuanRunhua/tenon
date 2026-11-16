import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupUserTable, renderUserTable, PAGE } from "#test/user-table.tsx";

afterEach(cleanupUserTable);

it("presents enabled/off 2FA without sort and keeps boolean false through quick, Normal, builder and URL filters", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const fixture = await renderUserTable(
    { ...PAGE, items: [{ ...item, twoFactorEnabled: true }] },
    true,
  );
  await expect.element(page.getByRole("cell", { name: "Enabled", exact: true })).toBeVisible();
  expect(page.getByRole("button", { name: /^Sort 2FA/ }).query()).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Filter 2FA", exact: true }));
  await userEvent.click(page.getByRole("dialog").getByRole("combobox", { name: "2FA" }));
  await userEvent.click(page.getByRole("option", { name: "Off", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Apply", exact: true }));
  await expect.poll(() => fixture.router.state.location.search.twoFactorEnabled).toBe(false);
  expect(fixture.input()?.filter?.rules).toStrictEqual([
    { field: "twoFactorEnabled", operator: "=", value: false },
  ]);
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
  const normal = page.getByRole("tabpanel");
  await userEvent.click(normal.getByRole("combobox", { name: /^2FA/ }));
  await userEvent.click(page.getByRole("option", { name: "Enabled", exact: true }));
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("button", { name: "Search", exact: true }));
  await expect.poll(() => fixture.router.state.location.search.twoFactorEnabled).toBe(true);
  await userEvent.click(normal.getByRole("combobox", { name: /^2FA/ }));
  await userEvent.click(page.getByRole("option", { name: "Off", exact: true }));
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("tab", { name: "Condition builder", exact: true }));
  await expect.element(page.getByRole("button", { name: "Add rule", exact: true })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Apply", exact: true }));
  await expect.poll(() => fixture.router.state.location.search.filter).toBeDefined();
  expect(fixture.router.state.location.search).not.toHaveProperty("twoFactorEnabled");
  expect(fixture.input()?.filter?.rules).toStrictEqual([
    { field: "twoFactorEnabled", operator: "=", value: false },
  ]);
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("cell", { name: "已启用", exact: true })).toBeVisible();
  await expect.poll(() => fixture.container.textContent).toContain("未启用");
});

it("uses the generated last-sign-in header sort and preserves range/null conditions through the native User-list controller", async () => {
  const fixture = await renderUserTable();
  await userEvent.click(
    page.getByRole("button", { name: "Sort Last sign-in ascending", exact: true }),
  );
  await expect.poll(() => fixture.input()?.sort).toBe("lastSignInAt");
  await fixture.setFilter({
    combinator: "and",
    rules: [{ field: "lastSignInAt", operator: "between", value: ["2026-10-01", "2026-10-14"] }],
  });
  await expect
    .poll(() => fixture.input())
    .toMatchObject({
      sort: "lastSignInAt",
      filter: {
        combinator: "and",
        rules: [
          {
            field: "lastSignInAt",
            operator: "between",
            value: [new Date(2026, 9, 1).toISOString(), new Date(2026, 9, 15).toISOString()],
          },
        ],
      },
    });
  await fixture.setFilter({
    combinator: "and",
    rules: [{ field: "lastSignInAt", operator: "null" }],
  });
  await expect
    .poll(() => fixture.input()?.filter)
    .toMatchObject({ rules: [{ field: "lastSignInAt", operator: "null" }] });
  await fixture.setFilter({
    combinator: "and",
    rules: [{ field: "lastSignInAt", operator: "notNull" }],
  });
  await expect
    .poll(() => fixture.input()?.filter)
    .toMatchObject({ rules: [{ field: "lastSignInAt", operator: "notNull" }] });
});
