import { onlineManager } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { invalidateAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { message } from "#/lib/instances/message.instance.ts";
import {
  CURRENT_DEVICE,
  OTHER_DEVICE,
  renderAccount,
  resetAccount,
  getRequestPath,
} from "#test/account.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
afterEach(async () => {
  await resetAccount();
  onlineManager.setOnline(true);
});
function button(name: string) {
  const element = page.getByRole("button", { name, exact: true }).element();
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Expected ${name} button`);
  }
  return element;
}

it("protects the current device and acknowledges sign-out once even if the ensuing list read fails", async () => {
  await renderAccount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await expect.poll(() => document.body.textContent).toContain("This device");
  expect(document.querySelector('[data-current-device="true"] button')).toBeNull();
  let writes = 0;
  let canRead = false;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) === "/api/rpc/account/revokeOtherSessions") {
      writes++;
      return new Response(null);
    }
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      if (!canRead) {
        throw new TypeError("offline");
      }
      return Response.json({ json: { items: [CURRENT_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  await userEvent.click(button("Sign out other devices"), { force: true });
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Cancel"), { force: true });
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(writes).toBe(0);
  await userEvent.click(button("Sign out other devices"), { force: true });
  const success = vi.spyOn(message, "success");
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Sign out other devices", exact: true })
    .element();
  await userEvent.click(confirm);
  await expect
    .poll(() => document.body.textContent)
    .toContain("Sign-out completed. Refresh the devices");
  expect(success).toHaveBeenCalledWith("Signed out all other devices");
  expect(writes).toBe(1);
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(button("Sign out other devices").disabled).toBe(true);
  onlineManager.setOnline(false);
  await userEvent.click(button("Try again"), { force: true });
  await expect
    .element(
      page.getByText("You're offline. Loading will continue when you're back online.", {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .poll(() => document.body.textContent)
    .toContain("Sign-out completed. Refresh the devices");
  expect(writes).toBe(1);
  canRead = true;
  onlineManager.setOnline(true);
  await expect
    .poll(() => document.body.textContent)
    .not.toContain("Sign-out completed. Refresh the devices");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(button("Sign out other devices").disabled).toBe(true);
  expect(writes).toBe(1);
});

it("names the signed-out device in the shared success message", async () => {
  await renderAccount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await expect.poll(() => document.body.textContent).toContain("This device");
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) === "/api/rpc/account/revokeSession") {
      return new Response(null);
    }
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [CURRENT_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  const success = vi.spyOn(message, "success");
  await userEvent.click(button("Sign out"), { force: true });
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Sign out", exact: true })
    .element();
  await userEvent.click(confirm);
  await expect.poll(() => success).toHaveBeenCalledWith("Signed out Chrome · macOS");
  await expect.poll(() => document.querySelector('[data-current-device="false"]')).toBeNull();
});

it("keeps a device key for unconfirmed retries and retires it after rejection, close or another target", async () => {
  await renderAccount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await expect.poll(() => document.body.textContent).toContain("This device");
  const keys: (string | null)[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    const path = getRequestPath(url);
    if (
      path === "/api/rpc/account/revokeSession" ||
      path === "/api/rpc/account/revokeOtherSessions"
    ) {
      keys.push(new Headers(options?.headers).get("idempotency-key"));
      if (keys.length === 2) {
        return Response.json(
          {
            json: {
              defined: true,
              code: "FORBIDDEN",
              message: TENON_ERRORS.FORBIDDEN.message,
              data: { tenon: TENON_ERRORS.FORBIDDEN },
            },
          },
          { status: 403 },
        );
      }
      throw new TypeError("offline");
    }
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [CURRENT_DEVICE, OTHER_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  await userEvent.click(button("Sign out"), { force: true });
  expect(page.getByRole("alertdialog").element().textContent).toContain("Sign out Chrome · macOS?");
  expect(page.getByRole("alertdialog").element().textContent).toContain(
    "This device stays signed in.",
  );
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Sign out", exact: true });
  await userEvent.click(confirm, { force: true });
  await expect
    .poll(() => page.getByRole("alertdialog").query()?.textContent)
    .toContain("We could not confirm the result");
  await expect.element(confirm).toBeEnabled();
  const first = keys[0];
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(page.getByRole("button", { name: "Reload page", exact: true }).query()).toBeNull();

  await userEvent.click(confirm);
  await expect
    .poll(() => page.getByRole("alertdialog").query()?.textContent)
    .toContain("You do not have permission to do this.");
  expect(keys[1]).toBe(first);

  await userEvent.click(confirm);
  await expect
    .poll(() => page.getByRole("alertdialog").query()?.textContent)
    .toContain("We could not confirm the result");
  await expect.element(confirm).toBeEnabled();
  expect(keys[2]).not.toBe(first);
  await userEvent.click(button("Cancel"), { force: true });
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(keys).toHaveLength(3);
  expect(page.getByRole("button", { name: "Reload page", exact: true }).query()).toBeNull();
  expect(button("Sign out").disabled).toBe(false);
  expect(button("Sign out other devices").disabled).toBe(false);

  await userEvent.click(button("Sign out other devices"), { force: true });
  const otherConfirm = page.getByRole("alertdialog").getByRole("button", {
    name: "Sign out other devices",
    exact: true,
  });
  await userEvent.click(otherConfirm);
  await expect
    .poll(() => page.getByRole("alertdialog").query()?.textContent)
    .toContain("We could not confirm the result");
  expect(keys[3]).not.toBe(keys[2]);
  await userEvent.click(button("Cancel"), { force: true });
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await userEvent.click(button("Sign out other devices"), { force: true });
  await userEvent.click(otherConfirm);
  await expect
    .poll(() => page.getByRole("alertdialog").query()?.textContent)
    .toContain("We could not confirm the result");
  expect(keys[4]).not.toBe(keys[3]);
});

it("blocks an open device confirmation after a failed background read and restores controls through read-only recovery", async () => {
  const router = await renderAccount(900, "/account?section=devices", [
    CURRENT_DEVICE,
    OTHER_DEVICE,
  ]);
  await expect.poll(() => document.body.textContent).toContain("This device");
  let readsFail = true;
  let writes = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      if (readsFail) {
        throw new TypeError("offline");
      }
      return Response.json({ json: { items: [CURRENT_DEVICE, OTHER_DEVICE] } });
    }
    if (getRequestPath(url) === "/api/rpc/account/revokeOtherSessions") {
      writes++;
      return new Response(null);
    }
    throw new Error("Unexpected device request");
  });
  await userEvent.click(button("Sign out other devices"), { force: true });
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Sign out other devices", exact: true })
    .element();
  if (!confirm) {
    throw new Error("Expected actual device confirmation");
  }
  await invalidateAccountSessions(router.options.context.queryClient);
  await expect.poll(() => document.body.textContent).toContain("Devices could not be refreshed");
  const wasDisabled = confirm.matches(":disabled");
  await userEvent.click(confirm, { force: true });
  expect({ writes, wasDisabled }).toStrictEqual({ writes: 0, wasDisabled: true });
  await userEvent.click(button("Cancel"), { force: true });
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  readsFail = false;
  await userEvent.click(button("Try again"), { force: true });
  await expect.poll(() => button("Sign out other devices").disabled).toBe(false);
  expect(writes).toBe(0);
  expect(document.querySelector('[data-current-device="true"] button')).toBeNull();
});

it("offers Try again for a remote device read error and loads the list with it", async () => {
  const router = await renderAccount(900, "/account?section=profile", [CURRENT_DEVICE]);
  let readsFail = true;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) !== "/api/rpc/account/listSessions") {
      throw new Error("Unexpected device request");
    }
    if (readsFail) {
      return Response.json(
        {
          json: {
            defined: true,
            code: "NOT_FOUND",
            message: TENON_ERRORS.NOT_FOUND.message,
            data: { tenon: { ...TENON_ERRORS.NOT_FOUND, requestId: "req-devices" } },
          },
        },
        { status: 404 },
      );
    }
    return Response.json({ json: { items: [CURRENT_DEVICE, OTHER_DEVICE] } });
  });
  await router.navigate({ to: "/account", search: { section: "devices" } });
  const reference = page.getByText("Error 10003 · Request req-devices", { exact: true });
  await expect.element(reference).toBeVisible();
  readsFail = false;
  await userEvent.click(page.getByRole("button", { name: "Try again", exact: true }));
  await expect.element(page.getByText("This device", { exact: true })).toBeVisible();
  expect(document.querySelector('[data-current-device="false"]')).not.toBeNull();
  await expect.element(reference).not.toBeInTheDocument();
});
