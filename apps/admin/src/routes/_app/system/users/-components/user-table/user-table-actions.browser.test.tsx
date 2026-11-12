import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupUserTable, renderUsersPage, LOG_ROWS } from "#test/user-table.tsx";

afterEach(cleanupUserTable);
it("opens the operation log filtered to any listed user only for log readers", async () => {
  const hidden = await renderUsersPage(["user.read"]);
  expect(page.getByRole("button", { name: /^Actions/ }).query()).toBeNull();
  await hidden.screen.unmount();
  expect(LOG_ROWS.items).toHaveLength(3);
  for (const user of LOG_ROWS.items) {
    const fixture = await renderUsersPage(["user.read", "auditLog.read"]);
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: user.email, exact: true }) });
    await userEvent.click(row.getByRole("button"));
    await expect
      .element(page.getByRole("menuitem", { name: "Operation log", exact: true }))
      .toBeVisible();
    expect(
      page
        .getByRole("menuitem")
        .elements()
        .map((item) => item.textContent),
    ).toStrictEqual(["Operation log"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Operation log", exact: true }));
    await expect.poll(() => fixture.router.state.location.pathname).toBe("/system/logs/audit");
    expect({ ...fixture.router.state.location.search }).toStrictEqual({
      targetType: "user",
      targetId: user.id,
    });
    await fixture.screen.unmount();
  }
});
