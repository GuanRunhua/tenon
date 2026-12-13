import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  button,
  dialogTitle,
  openAddDialog,
  renderPage,
  resetAddDialog,
  SAVED_ID,
  savedNames,
  setupAddDialog,
} from "#test/passkey-add-dialog.tsx";

const DEFAULT_NAME = "Chrome · macOS (2)";

beforeEach(setupAddDialog);
afterEach(resetAddDialog);

// Keep the native method so a pending-ceremony spy can later resolve with a genuine credential.
const nativeCreate = navigator.credentials.create.bind(navigator.credentials);
function createCredential() {
  return nativeCreate({
    publicKey: {
      challenge: new Uint8Array([1, 2, 3]),
      rp: { name: "Tenon", id: "localhost" },
      user: { id: new Uint8Array([1]), name: "profile@example.test", displayName: "Profile" },
      pubKeyCredParams: [{ alg: -7, type: "public-key" }],
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
    },
  });
}
function footerLabels() {
  // Only the footer slot distinguishes these actions from the corner close button.
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  if (!footer) {
    throw new Error("Expected dialog footer");
  }
  return page
    .elementLocator(footer)
    .getByRole("button")
    .elements()
    .map((control) => control.textContent);
}
function fieldLayout() {
  const input = page
    .getByRole("dialog")
    .getByLabelText(/^(Current password|Name)$/)
    .element();
  if (!(input instanceof HTMLInputElement) || !input.labels?.[0]) {
    throw new Error("Expected labelled input");
  }
  return input.labels[0].getBoundingClientRect().bottom <= input.getBoundingClientRect().top
    ? "vertical"
    : "horizontal";
}
function requestPaths(requests: { path: string; body: unknown }[], path: string) {
  return requests.filter((request) => request.path === path);
}

it("shows native reload recovery after an unconfirmed password confirmation without starting the prompt", async () => {
  await renderPage();
  const respond = vi.mocked(window.fetch).getMockImplementation();
  if (!respond) {
    throw new Error("Expected the passkey request handler");
  }
  const create = vi.spyOn(navigator.credentials, "create");
  let confirmations = 0;
  vi.mocked(window.fetch).mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : String(url), "http://localhost")
      .pathname;
    if (path === "/api/auth/tenon/passkey/confirm-password") {
      confirmations++;
      throw new TypeError("Confirmation response was lost");
    }
    return respond(url, options);
  });
  void openAddDialog({});
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => document.querySelector('[data-slot="overlay-form-message"]')?.textContent)
    .toBe(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.Reload page",
    );
  await expect
    .element(page.getByRole("button", { name: "Reload page", exact: true }))
    .toBeVisible();
  await expect
    .poll(() => document.activeElement)
    .toBe(document.querySelector('[data-slot="overlay-form-message"] [data-slot="alert"]'));
  expect(dialogTitle()).toBe("Confirm it's you");
  expect(footerLabels()).toStrictEqual(["Cancel", "Continue"]);
  expect(confirmations).toBe(1);
  expect(create).not.toHaveBeenCalled();
});

it("closes an unchanged default name without a prompt, and asks once the name is edited", async () => {
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  await expect.poll(() => savedNames()).toContain(DEFAULT_NAME);
  await userEvent.click(button("Close"));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "Work laptop");
  await userEvent.click(button("Close"));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("keeps Cancel live during the prompt, so closing asks nothing and a late success still lists", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const create = vi.spyOn(navigator.credentials, "create").mockReturnValueOnce(prompt.promise);
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => footerLabels()).toStrictEqual(["Cancel"]);
  await expect.element(page.getByRole("dialog")).toMatchTextContent("Waiting for your browser…");
  await expect
    .element(page.getByLabelText("Current password", { exact: true }))
    .not.toBeInTheDocument();
  await expect.poll(() => document.activeElement?.textContent).toBe("Follow your browser's prompt");
  await expect.element(page.getByRole("button", { name: "Cancel", exact: true })).toBeEnabled();
  // Close while the browser prompt is running, not before it starts.
  await expect.poll(() => create).toHaveBeenCalledOnce();
  await userEvent.click(button("Cancel"));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  prompt.resolve(await createCredential());
  await expect.poll(() => savedNames()).toContain(DEFAULT_NAME);
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("retries a cancelled prompt without the password, then saves a changed name", async () => {
  const create = vi
    .spyOn(navigator.credentials, "create")
    .mockRejectedValueOnce(new DOMException("The operation timed out.", "NotAllowedError"));
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  expect(fieldLayout()).toBe("vertical");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("The browser prompt was cancelled or timed out.");
  expect(footerLabels()).toStrictEqual(["Cancel", "Try again"]);
  await userEvent.click(button("Try again"));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  expect(requestPaths(requests, "/api/auth/tenon/passkey/confirm-password")).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(2);
  expect(fieldLayout()).toBe("vertical");
  const input = page.getByRole("textbox", { name: "Name", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected saved name input");
  }
  expect(input?.value).toBe(DEFAULT_NAME);
  await expect.poll(() => document.activeElement).toBe(input);
  expect([input?.selectionStart, input?.selectionEnd]).toStrictEqual([0, input?.value.length]);
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "  Work laptop ");
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(
    requestPaths(requests, "/api/rpc/account/renamePasskey").map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAVED_ID, name: "Work laptop" } }]);
});
