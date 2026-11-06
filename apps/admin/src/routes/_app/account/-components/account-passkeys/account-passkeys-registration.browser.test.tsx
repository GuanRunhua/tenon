import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  createCredential,
  dialog,
  dialogTitle,
  footerLabels,
  registration,
  REGISTRATION_OPTIONS,
  renderPasskeys,
  resetPasskeys,
  SAVED_ID,
  setupPasskeys,
} from "#test/account-passkeys.tsx";

beforeEach(setupPasskeys);
afterEach(resetPasskeys);

it("adds a passkey in three steps with a numbered default name, keeping it when unchanged", async () => {
  const create = vi.spyOn(navigator.credentials, "create");
  const { requests, queryClient } = await renderPasskeys({ handle: registration() });
  await userEvent.click(button("Add passkey"));
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  const password = page.getByLabelText("Current password", { exact: true }).element();
  if (!(password instanceof HTMLInputElement) || !password.labels?.[0]) {
    throw new Error("Expected labelled password");
  }
  expect(password.labels[0].getBoundingClientRect().bottom).toBeLessThanOrEqual(
    password.getBoundingClientRect().top,
  );
  expect(footerLabels()).toStrictEqual(["Cancel", "Continue"]);
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  const native = requests.filter(({ path }) => path.startsWith("/api/auth/"));
  expect(native.map(({ path }) => path)).toStrictEqual([
    "/api/auth/tenon/passkey/confirm-password",
    "/api/auth/passkey/generate-register-options",
    "/api/auth/passkey/verify-registration",
  ]);
  expect(native[0]?.body).toStrictEqual({ password: "secret-current-password" });
  expect(native[1]?.query.get("name")).toBe("Chrome · macOS (2)");
  expect(native[1]?.query.has("authenticatorAttachment")).toBe(false);
  expect(native[2]?.body).toMatchObject({ name: "Chrome · macOS (2)" });
  expect(create).toHaveBeenCalledOnce();
  const input = page.getByRole("textbox", { name: "Name", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected saved name input");
  }
  expect(input?.value).toBe("Chrome · macOS (2)");
  await expect.poll(() => document.activeElement).toBe(input);
  expect([input?.selectionStart, input?.selectionEnd]).toStrictEqual([0, input?.value.length]);
  expect(dialog().textContent).toContain("You can rename it later.");
  expect(footerLabels()).toStrictEqual(["Done"]);
  const state = JSON.stringify(
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
  expect(state).not.toMatch(/secret-current-password|public/);
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
  const paths = requests.map(({ path }) => path);
  expect(paths.lastIndexOf("/api/rpc/account/listPasskeys")).toBeGreaterThan(
    paths.indexOf("/api/auth/passkey/verify-registration"),
  );
});

it("renames the saved passkey when Done follows a changed name", async () => {
  const { requests } = await renderPasskeys({ items: [], handle: registration() });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "   ");
  await userEvent.click(button("Done"));
  await expect.poll(() => dialog().textContent).toContain("Enter a name.");
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "  Work laptop ");
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/renamePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAVED_ID, name: "Work laptop" } }]);
});

it("keeps the browser step after a cancelled prompt and retries without the password", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const create = vi.spyOn(navigator.credentials, "create").mockReturnValueOnce(prompt.promise);
  const { requests } = await renderPasskeys({ handle: registration() });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialog().textContent).toContain("Waiting for your browser…");
  expect(dialogTitle()).toBe("Follow your browser's prompt");
  expect(footerLabels()).toStrictEqual(["Cancel"]);
  await expect.poll(() => document.activeElement?.textContent).toBe("Follow your browser's prompt");
  await expect.poll(() => create).toHaveBeenCalledOnce();
  prompt.reject(new DOMException("The operation timed out.", "NotAllowedError"));
  await expect
    .poll(() => dialog().textContent)
    .toContain("The browser prompt was cancelled or timed out.");
  expect(
    [...dialog().querySelectorAll('[aria-live="polite"]')].some((region) =>
      region.textContent?.includes("cancelled or timed out"),
    ),
  ).toBe(true);
  expect(footerLabels()).toStrictEqual(["Cancel", "Try again"]);
  await userEvent.click(button("Try again"));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  expect(
    requests.filter(({ path }) => path === "/api/auth/tenon/passkey/confirm-password"),
  ).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(2);
});

it("still rereads the list after Cancel closes the dialog while the browser prompt finishes", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const create = vi.spyOn(navigator.credentials, "create").mockReturnValueOnce(prompt.promise);
  const { requests } = await renderPasskeys({ handle: registration() });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => footerLabels()).toStrictEqual(["Cancel"]);
  await expect.poll(() => create).toHaveBeenCalledOnce();
  await userEvent.click(button("Cancel"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  prompt.resolve(await createCredential());
  await expect
    .poll(() => requests.find(({ path }) => path === "/api/auth/passkey/verify-registration")?.body)
    .toMatchObject({ name: "Chrome · macOS (2)" });
  await expect
    .poll(() => {
      const paths = requests.map(({ path }) => path);
      return (
        paths.lastIndexOf("/api/rpc/account/listPasskeys") -
        paths.indexOf("/api/auth/passkey/verify-registration")
      );
    })
    .toBeGreaterThan(0);
  expect(
    requests.find(({ path }) => path === "/api/auth/passkey/verify-registration")?.body,
  ).toMatchObject({ name: "Chrome · macOS (2)" });
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
});

it("offers another device or key when this authenticator already holds the account's passkey", async () => {
  // The virtual authenticator refuses a ceremony that excludes a credential it already holds.
  const existing = await createCredential();
  if (!existing) {
    throw new Error("Expected an existing credential");
  }
  const create = vi.spyOn(navigator.credentials, "create");
  const { requests } = await renderPasskeys({
    handle: registration({
      "/api/auth/passkey/generate-register-options": () =>
        Response.json({
          ...REGISTRATION_OPTIONS,
          excludeCredentials: [{ id: existing.id, type: "public-key", transports: ["internal"] }],
        }),
    }),
  });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect
    .poll(() => dialog().textContent)
    .toContain(
      "Your account already has a passkey in this password manager or on this security key.",
    );
  expect(footerLabels()).toStrictEqual(["Cancel", "Use another device or key", "Done"]);
  await userEvent.click(button("Use another device or key"));
  await expect.poll(() => create).toHaveBeenCalledTimes(2);
  const options = requests.filter(
    ({ path }) => path === "/api/auth/passkey/generate-register-options",
  );
  expect(options.map(({ query }) => query.get("authenticatorAttachment"))).toStrictEqual([
    null,
    "cross-platform",
  ]);
  await expect.poll(() => footerLabels()).toContain("Done");
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

it("locks retry with reload recovery when a saved passkey cannot be confirmed", async () => {
  await renderPasskeys({
    handle: registration({
      "/api/auth/passkey/verify-registration": () => {
        throw new TypeError("connection lost");
      },
    }),
  });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialog().textContent).toContain("We could not confirm the result.");
  expect(dialogTitle()).toBe("Follow your browser's prompt");
  expect(footerLabels()).toStrictEqual(["Cancel"]);
  expect(button("Reload page")).toBeDefined();
});

it("returns to password confirmation with the expiry message when the grant has lapsed", async () => {
  const create = vi.spyOn(navigator.credentials, "create");
  await renderPasskeys({
    handle: registration({
      "/api/auth/passkey/generate-register-options": () =>
        Response.json(
          { code: "PASSKEY_CONFIRMATION_REQUIRED", message: "private" },
          { status: 403 },
        ),
    }),
  });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect
    .poll(() => dialog().textContent)
    .toContain("Your password confirmation has expired.");
  expect(dialogTitle()).toBe("Confirm it's you");
  await expect.element(page.getByLabelText("Current password", { exact: true })).toHaveValue("");
  await expect.poll(() => document.activeElement?.textContent).toBe("Confirm it's you");
  expect(create).not.toHaveBeenCalled();
  expect(dialog().textContent).not.toContain("private");
});

it("keeps a wrong confirmation password on its field", async () => {
  await renderPasskeys({
    handle: registration({
      "/api/auth/tenon/passkey/confirm-password": () =>
        Response.json({ code: "INVALID_PASSWORD" }, { status: 400 }),
    }),
  });
  await userEvent.click(page.getByRole("button", { name: "Add passkey", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialog().textContent).toContain("The current password is incorrect.");
  const input = page.getByLabelText("Current password", { exact: true }).element();
  expect(input?.getAttribute("aria-invalid")).toBe("true");
  const describedBy = input?.getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(
    describedBy.some((id) => document.getElementById(id)?.textContent?.includes("incorrect")),
  ).toBe(true);
  expect(dialogTitle()).toBe("Confirm it's you");
});
