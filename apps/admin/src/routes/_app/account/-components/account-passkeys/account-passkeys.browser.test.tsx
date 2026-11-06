import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { message } from "#/lib/instances/message.instance.ts";
import {
  button,
  dialog,
  dialogTitle,
  footerLabels,
  renderPasskeys,
  resetPasskeys,
  SAFARI,
  setupPasskeys,
} from "#test/account-passkeys.tsx";

beforeEach(setupPasskeys);
afterEach(resetPasskeys);

it("lists passkeys by name and creation time with actions named after each passkey", async () => {
  await renderPasskeys();
  const list = page.getByRole("list", { name: "Passkeys", exact: true });
  expect(
    list
      .getByRole("listitem")
      .elements()
      .map(
        (item) =>
          page
            .elementLocator(item)
            .getByText(/^(Safari · iOS|Chrome · macOS)$/, { exact: true })
            .element().textContent,
      ),
  ).toStrictEqual(["Safari · iOS", "Chrome · macOS"]);
  await expect.element(list).toMatchTextContent("Added ");
  expect(button("Rename Safari · iOS").textContent).toBe("Rename");
  expect(button("Delete Chrome · macOS").textContent).toBe("Delete");
  expect(document.body.textContent).toContain("instead of your password.");
  expect(document.body.textContent).not.toContain("can't create passkeys");
});

it("mentions the skipped code when two-factor authentication is on", async () => {
  await renderPasskeys({ twoFactorEnabled: true });
  await expect
    .poll(() => document.body.textContent)
    .toContain("instead of your password and code.");
});

it("keeps passkeys manageable without WebAuthn and replaces Add passkey with a note", async () => {
  vi.stubGlobal("PublicKeyCredential", undefined);
  const first = await renderPasskeys();
  expect(document.body.textContent).toContain(
    "This browser can't create passkeys. You can still rename or delete your passkeys here.",
  );
  await expect
    .element(page.getByRole("button", { name: "Add passkey", exact: true }))
    .not.toBeInTheDocument();
  expect(button("Rename Safari · iOS")).toBeDefined();
  expect(button("Delete Safari · iOS")).toBeDefined();
  await first.screen.unmount();
  await renderPasskeys({ items: [] });
  expect(document.body.textContent).toContain(
    "Use a browser or device that supports passkeys to add one.",
  );
  expect(document.body.textContent).not.toContain("No passkeys yet.");
});

it("shows the empty state and keeps Add passkey when the list cannot load", async () => {
  let isOffline = true;
  await renderPasskeys({
    items: [],
    handle: ({ path }) => {
      if (path === "/api/rpc/account/listPasskeys" && isOffline) {
        throw new TypeError("offline");
      }
      return undefined;
    },
  });
  await expect.poll(() => document.body.textContent).toContain("Your passkeys couldn't be loaded.");
  expect(button("Add passkey")).toBeDefined();
  isOffline = false;
  await userEvent.click(button("Try again"));
  await expect.poll(() => document.body.textContent).toContain("No passkeys yet.");
  expect(document.body.textContent).not.toContain("Your passkeys couldn't be loaded.");
});

it("renames a passkey in its own dialog and announces the new name", async () => {
  const success = vi.spyOn(message, "success");
  const { requests } = await renderPasskeys({
    handle: ({ path }) =>
      path === "/api/rpc/account/renamePasskey"
        ? Response.json({ json: { passkeyId: SAFARI.id } })
        : undefined,
  });
  await userEvent.click(button("Rename Safari · iOS"));
  await expect.poll(() => dialogTitle()).toBe("Rename “Safari · iOS”");
  const input = page.getByRole("textbox", { name: "Name", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected saved name input");
  }
  expect(input?.value).toBe("Safari · iOS");
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "");
  await userEvent.click(button("Save"));
  await expect.poll(() => dialog().textContent).toContain("Enter a name.");
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "Safari · iPhone");
  await userEvent.click(button("Save"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/renamePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAFARI.id, name: "Safari · iPhone" } }]);
  expect(success).toHaveBeenCalledWith("Renamed to Safari · iPhone");
});

it("confirms deletion from Cancel and names the deleted passkey", async () => {
  const success = vi.spyOn(message, "success");
  const { requests } = await renderPasskeys({
    handle: ({ path }) =>
      path === "/api/rpc/account/removePasskey"
        ? Response.json({ json: { passkeyId: SAFARI.id } })
        : undefined,
  });
  await userEvent.click(button("Delete Safari · iOS"));
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete “Safari · iOS”?",
    exact: true,
  });
  await expect.element(confirmation).toBeVisible();
  await expect
    .element(confirmation.getByRole("heading"))
    .toHaveTextContent("Delete “Safari · iOS”?");
  await expect
    .element(confirmation)
    .toMatchTextContent("You can still sign in with your password.");
  await expect
    .element(confirmation.getByRole("button", { name: "Cancel", exact: true }))
    .toHaveFocus();
  await userEvent.click(confirmation.getByRole("button", { name: "Delete", exact: true }));
  await expect.poll(() => success).toHaveBeenCalledWith("Deleted Safari · iOS");
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/removePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAFARI.id } }]);
});

it("renders the section and the add dialog in Chinese", async () => {
  await renderPasskeys({ language: "zh-CN" });
  await expect.element(page.getByRole("heading", { name: "通行密钥", exact: true })).toBeVisible();
  expect(document.body.textContent).toContain("使用指纹、面容或屏幕锁登录，无需输入密码。");
  expect(button("重命名 Safari · iOS").textContent).toBe("重命名");
  expect(button("删除 Safari · iOS").textContent).toBe("删除");
  expect(document.body.textContent).toContain("添加于 ");
  await userEvent.click(button("添加通行密钥"));
  await expect.poll(() => dialogTitle()).toBe("确认是你本人");
  expect(dialog().textContent).toContain("输入当前密码，为你的账号添加通行密钥。");
  expect(footerLabels()).toStrictEqual(["取消", "继续"]);
});
