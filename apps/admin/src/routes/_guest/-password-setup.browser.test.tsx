import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";
import type { TenonErrorCode } from "@tenon/exceptions";

// Spies keep the real feedback behavior and expose the page's native form to the tests.
vi.mock("#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts", { spy: true });
// A session end loads sign-in as a new page; the test observes the requested load instead.
vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));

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
  vi.mocked(startPageLoad).mockReset();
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

// The actual router on an eligible pending account. Each setup write is answered by `respond`,
// and each native sign-out by `signOut`; the page's navigation is observed at the router, so a
// test can fail it.
async function renderPage(
  respond: (attempt: number) => Response | Promise<Response>,
  signOut?: (attempt: number) => Response | Promise<Response>,
) {
  const writes: unknown[] = [];
  let signOuts = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (signOut && path === "/api/auth/sign-out") {
      return signOut(++signOuts);
    }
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
  return { router, writes, navigate, getSignOuts: () => signOuts };
}
const passwordInput = page.getByLabelText(/^New password/);
const confirmation = page.getByLabelText(/^Confirm new password/);
const button = (name: string) => page.getByRole("button", { name, exact: true });
const getExactText = (content: string) => page.getByText(content, { exact: true });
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
  await expect.element(page.getByRole("heading", { level: 1, name: "Password set" })).toBeVisible();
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

it("keeps an accepted password while the page opens and when navigation fails, and retries only the navigation", async () => {
  const { router, writes, navigate } = await renderPage(() => new Response(null));
  // The page's own native form, read when the acknowledged setup starts opening the next page.
  const form = vi.mocked(useTenonFormFeedback).mock.lastCall?.[0];
  let acknowledgedValues: unknown;
  const opening = Promise.withResolvers<void>();
  // The next page starts preloading as soon as the setup is acknowledged.
  vi.spyOn(router, "preloadRoute").mockImplementation(async () => {
    acknowledgedValues ??= form?.store.get().values;
    return undefined;
  });
  navigate.mockImplementationOnce(async () => {
    await opening.promise;
    throw new Error("navigation failed");
  });
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  // The result replaces the heading and the form, and offers no button while the page opens.
  await expect.element(getExactText("Opening your page…")).toBeVisible();
  expect(
    page
      .getByRole("heading", { level: 1 })
      .elements()
      .map((heading) => heading.textContent),
  ).toStrictEqual(["Password set"]);
  // The finished steps lead to the one still running.
  expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["New password saved", "Opening your page…"]);
  expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
  opening.resolve();
  await expect
    .element(getExactText("The next page didn't open. You're still signed in."))
    .toBeVisible();
  await expect.element(button("Continue")).toHaveFocus();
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

it("signs out from setup and loads sign-in as a new page", async () => {
  const { router, writes, getSignOuts } = await renderPage(
    () => {
      throw new Error("Unexpected setup write");
    },
    () => Response.json({ success: true }),
  );
  await userEvent.click(button("Sign out"));
  await expect.poll(() => startPageLoad).toHaveBeenCalled();
  expect(vi.mocked(startPageLoad).mock.calls).toStrictEqual([["/sign-in"]]);
  expect(getSignOuts()).toBe(1);
  expect(writes).toHaveLength(0);
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
});

it("keeps the form after a failed sign-out, and blocks setup once a sign-out is unconfirmed", async () => {
  const { router, writes, getSignOuts } = await renderPage(
    () => new Response(null),
    (attempt) => {
      if (attempt === 1) {
        return new Response(null, { status: 500 });
      }
      throw new TypeError("Failed to fetch");
    },
  );
  // Valid matching passwords, so only the sign-out can stop the setup write.
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);

  await userEvent.click(button("Sign out"));
  await expect.element(getExactText("Something went wrong. Please try again.")).toBeVisible();
  await expect.element(getExactText("Error 10007")).toBeVisible();
  await expect.element(button("Sign out")).not.toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Set password")).not.toHaveAttribute("aria-disabled", "true");
  await expect.element(passwordInput).toHaveValue(PASSWORD);
  expect(button("Reload page").query()).toBeNull();
  expect(formMessage()).toBe("");

  await userEvent.click(button("Sign out"));
  await expect.element(button("Reload page")).toBeVisible();
  await expect.element(getExactText("We could not confirm the result.")).toBeVisible();
  await expect.element(button("Sign out")).toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Set password")).toHaveAttribute("aria-disabled", "true");
  // A programmatic submit bypasses the disabled button.
  const input = passwordInput.element();
  if (!(input instanceof HTMLInputElement) || !input.form) {
    throw new Error("Expected password form");
  }
  input.form.requestSubmit();
  // One real input round trip lets a started setup reach the transport before counting.
  await userEvent.hover(document.body);
  expect(writes).toHaveLength(0);
  expect(getSignOuts()).toBe(2);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(PENDING);
});

it("shows only the latest action's failure: Sign out dismisses setup's, and setup dismisses sign-out's", async () => {
  const unmappedFieldIssue = { path: ["unknown"], code: "INVALID_VALUE" };
  const { writes, getSignOuts } = await renderPage(
    (attempt) =>
      attempt === 1
        ? rejectRpc("BAD_REQUEST", 400, { issues: [unmappedFieldIssue] })
        : rejectRpc("INTERNAL_SERVER_ERROR", 500),
    () => new Response(null, { status: 429 }),
  );
  const firstSetupFailure = getExactText("Check your input and try again.");
  const secondSetupFailure = getExactText("Something went wrong. Please try again.");
  const signOutFailure = getExactText("Too many attempts. Try again later.");
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  await userEvent.click(button("Set password"));
  await expect.element(firstSetupFailure).toBeVisible();

  await userEvent.click(button("Sign out"));
  await expect.element(signOutFailure).toBeVisible();
  expect(firstSetupFailure.query()).toBeNull();
  await expect.element(passwordInput).toHaveValue(PASSWORD);
  await expect.element(confirmation).toHaveValue(PASSWORD);

  await userEvent.click(button("Set password"));
  await expect.element(secondSetupFailure).toBeVisible();
  expect(firstSetupFailure.query()).toBeNull();
  expect(signOutFailure.query()).toBeNull();
  expect(writes).toHaveLength(2);
  expect(getSignOuts()).toBe(1);
});

it("keeps a sign-out started just before a setup submit observed: its unconfirmed outcome shows Reload, blocks setup and hides setup's failure", async () => {
  const unmappedFieldIssue = { path: ["unknown"], code: "INVALID_VALUE" };
  const signOutReply = Promise.withResolvers<Response>();
  // A failed assertion must not leave the sign-out pending into later tests.
  onTestFinished(() => signOutReply.resolve(new Response(null, { status: 500 })));
  const { getSignOuts } = await renderPage(
    () => rejectRpc("BAD_REQUEST", 400, { issues: [unmappedFieldIssue] }),
    () => signOutReply.promise,
  );
  await userEvent.fill(passwordInput, PASSWORD);
  await userEvent.fill(confirmation, PASSWORD);
  const input = passwordInput.element();
  const signOutButton = button("Sign out").element();
  if (
    !(input instanceof HTMLInputElement) ||
    !input.form ||
    !(signOutButton instanceof HTMLElement)
  ) {
    throw new Error("Expected password form and Sign out button");
  }
  // Both in one task, before the page renders the started sign-out.
  signOutButton.click();
  input.form.requestSubmit();
  await expect.poll(getSignOuts).toBe(1);

  signOutReply.reject(new TypeError("Failed to fetch"));

  await expect.element(button("Reload page")).toBeVisible();
  await expect.element(getExactText("We could not confirm the result.")).toBeVisible();
  await expect.element(button("Set password")).toHaveAttribute("aria-disabled", "true");
  // One real input round trip lets a setup reply that raced ahead render before checking.
  await userEvent.hover(document.body);
  expect(getExactText("Check your input and try again.").query()).toBeNull();
  expect(formMessage()).toBe("");
});
