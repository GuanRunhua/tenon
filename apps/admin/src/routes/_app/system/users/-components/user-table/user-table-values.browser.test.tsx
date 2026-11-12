import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupUserTable, renderUserTable, PAGE } from "#test/user-table.tsx";
import { userSearchConfig } from "@tenon/contracts";
afterEach(cleanupUserTable);
it("uses shared created/status cells and highlights custom name/email without changing widths", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const { container, i18n, setKeyword } = await renderUserTable({
    ...PAGE,
    items: [{ ...item, status: "disabled" }],
  });
  await setKeyword("pErSoN");
  await expect
    .poll(() => Array.from(container.querySelectorAll("tbody mark"), (node) => node.textContent))
    .toStrictEqual(["Person", "person"]);
  const badge = container.querySelector('tbody [data-slot="badge"]');
  expect(badge?.textContent).toBe("Disabled");
  expect(badge?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(container.querySelector("tbody time")?.getAttribute("datetime")).toBe(
    "2026-10-07T00:00:00.000Z",
  );
  expect(page.getByRole("table").query()?.style.getPropertyValue("--col-4-size")).toBe("192px");
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => badge?.textContent).toBe("已禁用");
});

it("renders role summaries for user.read without granting assignment or role catalog reads", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const request = vi.spyOn(globalThis, "fetch");
  const { container, i18n } = await renderUserTable({
    ...PAGE,
    items: [
      {
        ...item,
        roles: [
          {
            id: "019a17e4-3c4b-7000-8000-000000000010",
            key: "reviewer",
            name: { en: "Reviewer", "zh-CN": "{{名字}} $t(other) <strong>审核</strong>" },
          },
        ],
      },
    ],
  });
  expect(
    page
      .getByRole("row")
      .first()
      .getByRole("cell")
      .elements()
      .map((header) => header.textContent),
  ).toStrictEqual([
    "Name",
    "Email",
    "Status",
    "2FA",
    "Created at",
    "Last sign-in",
    "Roles",
    "Actions",
  ]);
  const trigger = page.getByRole("row").last().getByRole("button");
  await userEvent.click(trigger);
  await expect.element(page.getByRole("menuitem", { name: "Rename", exact: true })).toBeVisible();
  expect(
    page
      .getByRole("menuitem")
      .elements()
      .map((menuItem) => menuItem.textContent),
  ).toStrictEqual(["Rename"]);
  expect(document.body.textContent).toContain("Reviewer");
  expect(document.body.textContent).not.toContain("Assign roles");
  expect(document.body.textContent).not.toContain("Resend welcome email");
  const roleBadge = page.getByTitle("Reviewer (reviewer)").query();
  expect(roleBadge?.textContent).toBe("Reviewer (reviewer)");
  await i18n.loadLanguages("zh-CN");
  await i18n.changeLanguage("zh-CN");
  await expect
    .poll(
      () =>
        page.getByTitle("{{名字}} $t(other) <strong>审核</strong> (reviewer)").query()?.textContent,
    )
    .toBe("{{名字}} $t(other) <strong>审核</strong> (reviewer)");
  expect(container.querySelector("strong")).toBeNull();
  // A read started by the language change reaches fetch only after the RPC link; one real input
  // round trip lets it arrive before the count.
  await userEvent.hover(document.body);
  expect(request).not.toHaveBeenCalled();
});

it("derives nullable last-sign-in column metadata and localized Never from the public search config", async () => {
  const { i18n } = await renderUserTable();
  expect(page.getByRole("row").last().getByRole("cell").nth(3).query()?.textContent).toBe("Off");
  expect(page.getByRole("row").first().query()?.textContent).toContain("Last sign-in");
  expect(page.getByRole("row").last().query()?.textContent).toContain("Never");
  expect(userSearchConfig.fields.lastSignInAt).toMatchObject({
    sort: true,
    search: true,
    valueType: "dateTime",
  });
  await i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("cell", { name: "未启用", exact: true })).toBeVisible();
  expect(page.getByRole("row").last().query()?.textContent).toContain("从未");
});

it("reads a recorded last sign-in relatively, keeping the full time on hover", async () => {
  vi.setSystemTime(new Date("2026-10-07T03:30:00Z"));
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected a user row");
  }
  const { container, i18n } = await renderUserTable({
    ...PAGE,
    items: [{ ...item, lastSignInAt: "2026-10-07T01:00:00Z" }],
  });
  // Only the relative column carries a full-time title; the created date stays absolute.
  const times = container.querySelectorAll("tbody time");
  const lastSignIn = container.querySelector("tbody time[title]");
  expect(times).toHaveLength(2);
  expect(lastSignIn?.textContent).toBe("2 hours ago");
  expect(lastSignIn?.getAttribute("datetime")).toBe("2026-10-07T01:00:00.000Z");
  expect(lastSignIn?.getAttribute("title")).toMatch(/^Oct 7, 2026, /);
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => lastSignIn?.textContent).toBe("2小时前");
});
