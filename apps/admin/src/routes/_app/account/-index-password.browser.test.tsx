import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { message } from "#/lib/instances/message.instance.ts";
import { getInput, ACCOUNT, renderAccount, resetAccount, getRequestPath } from "#test/account.tsx";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(resetAccount);
function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Expected ${name} button`);
  }
  return element;
}

it("maps a native current-password rejection to its field, translates it, and locks uncertain retry in the real dialog", async () => {
  const router = await renderAccount();
  await router.navigate({ to: "/account", search: { section: "security" } });
  await userEvent.click(button("Change password"), { force: true });
  await expect
    .poll(() => page.getByLabelText("Current password", { exact: true }).query())
    .not.toBeNull();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "wrong-current-password",
  );
  await userEvent.fill(page.getByLabelText("New password", { exact: true }), "new-valid-password");
  await userEvent.fill(
    page.getByLabelText("Confirm new password", { exact: true }),
    "new-valid-password",
  );
  let attempts = 0;
  let uncertain = false;
  vi.mocked(fetch).mockImplementation(async () => {
    attempts++;
    if (uncertain) {
      throw new TypeError("offline");
    }
    return Response.json(
      { code: "INVALID_PASSWORD", message: "Private native text" },
      { status: 400 },
    );
  });
  const submit = page
    .getByRole("dialog")
    .getByRole("button", { name: "Change password", exact: true })
    .element();
  await userEvent.click(submit, { force: true });
  await expect
    .poll(() => document.body.textContent)
    .toContain("The current password is incorrect.");
  expect(document.body.textContent).not.toContain("Private native text");
  const currentPassword = page.getByLabelText("Current password", { exact: true }).query();
  expect(currentPassword?.getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(currentPassword);
  await router.options.context.i18n.changeLanguage("zh-CN");
  expect(document.body.textContent).toContain("当前密码不正确");
  await router.options.context.i18n.changeLanguage("en");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "different-current-password",
  );
  uncertain = true;
  await expect
    .poll(() => document.body.textContent)
    .not.toContain("The current password is incorrect.");
  await userEvent.click(submit, { force: true });
  await expect.poll(() => attempts).toBe(2);
  await expect
    .poll(() => document.body.textContent)
    .toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    );
  await expect.poll(() => submit.getAttribute("aria-busy")).toBe("false");
  // The kept element is still the dialog's named submit, now locked.
  expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Change password", exact: true })
      .element(),
  ).toBe(submit);
  expect(submit.getAttribute("aria-disabled")).toBe("true");
  expect(attempts).toBe(2);
  expect(button("Reload page")).toBeDefined();
  // The warning takes focus ahead of any field, in the dialog's warning box.
  const warning = document.querySelector('[data-slot="overlay-form-message"] [data-slot="alert"]');
  await expect.poll(() => document.activeElement).toBe(warning);
  await userEvent.click(submit, { force: true });
  expect(attempts).toBe(2);
  await router.options.context.i18n.changeLanguage("zh-CN");
  expect(warning?.textContent).toContain(
    "未能确认操作结果。请重新加载页面，再到「最近活动」核实后再提交。",
  );
  expect(button("重新加载页面")).toBeDefined();
  await router.options.context.i18n.changeLanguage("en");
});

it("reveals each password field on its own with a show and hide button", async () => {
  const router = await renderAccount();
  await router.navigate({ to: "/account", search: { section: "security" } });
  await userEvent.click(button("Change password"), { force: true });
  await expect
    .poll(() => page.getByLabelText("Current password", { exact: true }).query())
    .not.toBeNull();
  const current = getInput("Current password");
  const created = getInput("New password");
  expect(current?.type).toBe("password");
  await userEvent.click(page.getByRole("button", { name: "Show password", exact: true }).first());
  expect(current?.type).toBe("text");
  expect(created?.type).toBe("password");
  await userEvent.fill(page.getByLabelText("Current password", { exact: true }), "still-editable");
  expect(current?.value).toBe("still-editable");
});

it("announces a confirmed password change through the shared success message", async () => {
  const router = await renderAccount();
  await router.navigate({ to: "/account", search: { section: "security" } });
  await userEvent.click(button("Change password"), { force: true });
  await expect
    .poll(() => page.getByLabelText("Current password", { exact: true }).query())
    .not.toBeNull();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "current-password-value",
  );
  await userEvent.fill(page.getByLabelText("New password", { exact: true }), "new-valid-password");
  await userEvent.fill(
    page.getByLabelText("Confirm new password", { exact: true }),
    "new-valid-password",
  );
  const success = vi.spyOn(message, "success");
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = url instanceof Request ? url.url : String(url);
    if (path.endsWith("/change-password")) {
      return Response.json({ token: "rotated", user: { id: ACCOUNT.id } });
    }
    if (getRequestPath(url) === "/api/rpc/account/me") {
      return Response.json({ json: ACCOUNT });
    }
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [] } });
    }
    throw new Error("Unexpected request");
  });
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", { name: "Change password", exact: true }),
  );
  await expect.poll(() => success).toHaveBeenCalledWith("Your password was changed.");
});
