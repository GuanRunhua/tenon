import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";
import type { TenonErrorCode } from "@tenon/exceptions";

// Spies keep the real feedback behavior and expose the page's native form to the tests.
vi.mock("#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts", { spy: true });

const PENDING = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: true,
  isSuperAdmin: false,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const PASSWORD = "Valid-password-123!";
const OTHER_PASSWORD = "Other-password-456!";
const SETUP_PATH = "/api/rpc/account/completePasswordSetup";
let screen: Awaited<ReturnType<typeof render>> | undefined;
const routers: ReturnType<typeof getRouter>[] = [];
const rootAttributes = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
Reflect.deleteProperty(routeTree.options, "shellComponent");
beforeEach(async () => {
  await page.viewport(900, 800);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
});
afterEach(async () => {
  await screen?.unmount();
  for (const router of routers.splice(0)) {
    router.history.destroy();
    router.options.context.queryClient.clear();
  }
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  localStorage.clear();
  sessionStorage.clear();
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const attribute of rootAttributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  vi.mocked(useTenonFormFeedback).mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function rejectRpc(code: TenonErrorCode, status: number, data?: unknown) {
  return Response.json(
    {
      json: {
        defined: true,
        code,
        message: TENON_ERRORS[code].message,
        data: { tenon: { ...TENON_ERRORS[code], data } },
      },
    },
    { status },
  );
}

// The actual router on an eligible pending account. Each setup write is answered by `respond`;
// the page's navigation is observed at the router, so a test can fail it.
async function renderPage(respond: (attempt: number) => Response | Promise<Response>) {
  const writes: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (url !== SETUP_PATH || typeof options?.body !== "string") {
      throw new Error("Unexpected request");
    }
    writes.push(JSON.parse(options.body));
    return respond(writes.length);
  });
  const router = getRouter();
  routers.push(router);
  router.history.destroy();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/password-setup?redirect=%2Faccount"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, PENDING);
  await router.load();
  screen = await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await expect.element(confirmation).toBeVisible();
  const navigate = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
  return { router, writes, navigate };
}
const passwordInput = page.getByLabelText(/^New password/);
const confirmation = page.getByLabelText(/^Confirm new password/);
const button = (name: string) => page.getByRole("button", { name, exact: true });
// The page's form-level region above the fields.
function formMessage() {
  return document.querySelector("[aria-live]")?.textContent ?? "";
}

it("checks the confirmation locally, keeps a reused password on its field until edited, then sets only the new password", async () => {
  const { router, writes, navigate } = await renderPage((attempt) =>
    attempt === 1 ? rejectRpc("PASSWORD_REUSED", 400) : new Response(null),
  );
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, OTHER_PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => document.body.textContent).toContain("The passwords don't match.");
  expect(writes).toHaveLength(0);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("Choose a password different from your current one.");
  expect(passwordInput.element().getAttribute("aria-invalid")).toBe("true");
  expect(confirmation.element().getAttribute("aria-invalid")).not.toBe("true");
  expect(formMessage()).toBe("");
  // Editing the reused password permanently retires its feedback, even when the edit is reverted.
  await userEvent.fill(passwordInput, OTHER_PASSWORD);
  await userEvent.fill(passwordInput, PASSWORD);
  await expect
    .poll(() => document.body.textContent)
    .not.toContain("Choose a password different from your current one.");
  await userEvent.fill(passwordInput, OTHER_PASSWORD);
  await userEvent.fill(confirmation, OTHER_PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => navigate).toHaveBeenCalledWith({ href: "/account" });
  expect(writes).toStrictEqual([
    { json: { newPassword: PASSWORD } },
    { json: { newPassword: OTHER_PASSWORD } },
  ]);
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(document.body.textContent).toContain(
    "The operation succeeded. Continue to the next page.",
  );
});

it("shows an unbound rejection at form level, keeps it through edits and clears it for the retry", async () => {
  const unknown = { path: ["unknown"], code: "INVALID_VALUE" };
  const { writes, navigate } = await renderPage((attempt) =>
    attempt === 1 ? rejectRpc("BAD_REQUEST", 400, { issues: [unknown] }) : new Response(null),
  );
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => formMessage()).not.toBe("");
  const failure = formMessage();
  expect(passwordInput.element().getAttribute("aria-invalid")).not.toBe("true");
  await userEvent.fill(confirmation, OTHER_PASSWORD);
  expect(formMessage()).toBe(failure);
  // The retry clears the earlier failure before its local validation stops it.
  await userEvent.click(button("Set password"));
  await expect.poll(() => document.body.textContent).toContain("The passwords don't match.");
  expect(formMessage()).toBe("");
  expect(writes).toHaveLength(1);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => navigate).toHaveBeenCalledOnce();
  expect(writes).toHaveLength(2);
});

it("retries an unconfirmed initial password with its key and retires the key after editing", async () => {
  const { writes, navigate } = await renderPage((attempt) => {
    if (attempt < 3) {
      throw new TypeError("offline");
    }
    return new Response(null);
  });
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => formMessage()).toContain("We could not confirm the result");
  await expect
    .poll(() => button("Set password").element().getAttribute("aria-disabled"))
    .not.toBe("true");
  expect(button("Reload page").query()).toBeNull();
  const input = passwordInput.element();
  if (!(input instanceof HTMLInputElement) || !input.form) {
    throw new Error("Expected password form");
  }
  input.form.requestSubmit();
  await expect.poll(() => writes.length).toBe(2);
  await expect
    .poll(() => button("Set password").element().getAttribute("aria-disabled"))
    .not.toBe("true");
  await userEvent.fill(passwordInput, OTHER_PASSWORD);
  await userEvent.fill(confirmation, OTHER_PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.poll(() => navigate).toHaveBeenCalledOnce();
  expect(writes).toStrictEqual([
    { json: { newPassword: PASSWORD } },
    { json: { newPassword: PASSWORD } },
    { json: { newPassword: OTHER_PASSWORD } },
  ]);
  const keys = vi
    .mocked(fetch)
    .mock.calls.map(([, options]) => new Headers(options?.headers).get("idempotency-key"));
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[1]);
});

it("keeps an accepted password when navigation fails and retries only the navigation", async () => {
  const { router, writes, navigate } = await renderPage(() => new Response(null));
  // The page's own native form, read when the acknowledged setup starts navigating.
  const form = vi.mocked(useTenonFormFeedback).mock.lastCall?.[0];
  let acknowledgedValues: unknown;
  navigate.mockImplementationOnce(async () => {
    acknowledgedValues = form?.store.get().values;
    throw new Error("navigation failed");
  });
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("Your change succeeded, but the page could not finish updating.");
  expect(passwordInput.query()).toBeNull();
  expect(confirmation.query()).toBeNull();
  // Retiring the attempt at acknowledgement keeps the entered password until the success view
  // replaces the form, so a password manager can still offer to save it.
  expect(acknowledgedValues).toStrictEqual({ newPassword: PASSWORD, confirmPassword: PASSWORD });
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  await userEvent.click(button("Continue"));
  await expect.poll(() => navigate).toHaveBeenCalledTimes(2);
  expect(navigate).toHaveBeenLastCalledWith({ href: "/account" });
  expect(writes).toHaveLength(1);
});
