// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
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
let root: ReturnType<typeof createRoot> | undefined;
const routers: ReturnType<typeof getRouter>[] = [];
const cleanups: (() => void)[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  document.body.replaceChildren();
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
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
async function mount(respond: (attempt: number) => Response | Promise<Response>) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  for (const name of ["scrollBy", "scrollTo"]) {
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value() {} });
    cleanups.push(() => {
      if (previous) {
        Object.defineProperty(HTMLElement.prototype, name, previous);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, name);
      }
    });
  }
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
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/password-setup?redirect=%2Faccount"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, PENDING);
  await router.load();
  root = createRoot(document);
  await act(async () =>
    root?.render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    ),
  );
  await vi.waitFor(() => expect(passwordInput(1)).toBeDefined());
  const navigate = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
  return { router, writes, navigate };
}
function passwordInput(index: 0 | 1) {
  const input = document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]')[
    index
  ];
  if (!input) {
    throw new Error(`Missing password input ${index}`);
  }
  return input;
}
async function fill(index: 0 | 1, value: string) {
  const input = passwordInput(index);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function button(label: string) {
  const control = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!control) {
    throw new Error(`Missing button ${label}`);
  }
  return control;
}
async function submit() {
  await act(async () => button("Set password").click());
}
// The page's form-level region above the fields.
function formMessage() {
  return document.querySelector("[aria-live]")?.textContent ?? "";
}

it("checks the confirmation locally, keeps a reused password on its field until edited, then sets only the new password", async () => {
  const { router, writes, navigate } = await mount((attempt) =>
    attempt === 1 ? rejectRpc("PASSWORD_REUSED", 400) : new Response(null),
  );
  await fill(0, PASSWORD);
  await fill(1, OTHER_PASSWORD);
  await submit();
  await vi.waitFor(() => expect(document.body.textContent).toContain("The passwords don't match."));
  expect(writes).toHaveLength(0);
  await fill(1, PASSWORD);
  await submit();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "Choose a password different from your current one.",
    ),
  );
  expect(passwordInput(0).getAttribute("aria-invalid")).toBe("true");
  expect(passwordInput(1).getAttribute("aria-invalid")).not.toBe("true");
  expect(formMessage()).toBe("");
  // Editing the reused password permanently retires its feedback, even when the edit is reverted.
  await fill(0, OTHER_PASSWORD);
  await fill(0, PASSWORD);
  expect(document.body.textContent).not.toContain(
    "Choose a password different from your current one.",
  );
  await fill(0, OTHER_PASSWORD);
  await fill(1, OTHER_PASSWORD);
  await submit();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ href: "/account" }));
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
  const { writes, navigate } = await mount((attempt) =>
    attempt === 1 ? rejectRpc("BAD_REQUEST", 400, { issues: [unknown] }) : new Response(null),
  );
  await fill(0, PASSWORD);
  await fill(1, PASSWORD);
  await submit();
  await vi.waitFor(() => expect(formMessage()).not.toBe(""));
  const failure = formMessage();
  expect(passwordInput(0).getAttribute("aria-invalid")).not.toBe("true");
  await fill(1, OTHER_PASSWORD);
  expect(formMessage()).toBe(failure);
  // The retry clears the earlier failure before its local validation stops it.
  await submit();
  await vi.waitFor(() => expect(document.body.textContent).toContain("The passwords don't match."));
  expect(formMessage()).toBe("");
  expect(writes).toHaveLength(1);
  await fill(1, PASSWORD);
  await submit();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  expect(writes).toHaveLength(2);
});

it("locks an unconfirmed password write with reload recovery and never sends it again", async () => {
  const { writes } = await mount(() => {
    throw new TypeError("offline");
  });
  await fill(0, PASSWORD);
  await fill(1, PASSWORD);
  await submit();
  await vi.waitFor(() => expect(formMessage()).toContain("We could not confirm the result"));
  expect(button("Reload page")).toBeDefined();
  // The submit button stays focusable while disabled, so the lock is its aria-disabled state.
  await vi.waitFor(() => expect(button("Set password").getAttribute("aria-disabled")).toBe("true"));
  await fill(0, OTHER_PASSWORD);
  expect(formMessage()).toContain("We could not confirm the result");
  // An implicit submission through the form keeps the lock and its feedback.
  const form = passwordInput(0).form;
  await act(async () => form?.requestSubmit());
  expect(formMessage()).toContain("We could not confirm the result");
  expect(writes).toHaveLength(1);
});

it("keeps an accepted password when navigation fails and retries only the navigation", async () => {
  const { router, writes, navigate } = await mount(() => new Response(null));
  // The page's own native form, read when the acknowledged setup starts navigating.
  const form = vi.mocked(useTenonFormFeedback).mock.lastCall?.[0];
  let acknowledgedValues: unknown;
  navigate.mockImplementationOnce(async () => {
    acknowledgedValues = form?.store.get().values;
    throw new Error("navigation failed");
  });
  await fill(0, PASSWORD);
  await fill(1, PASSWORD);
  await submit();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "Your change succeeded, but the page could not finish updating.",
    ),
  );
  expect(document.querySelector('input[autocomplete="new-password"]')).toBeNull();
  // Retiring the attempt at acknowledgement keeps the entered password until the success view
  // replaces the form, so a password manager can still offer to save it.
  expect(acknowledgedValues).toStrictEqual({ newPassword: PASSWORD, confirmPassword: PASSWORD });
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  await act(async () => button("Continue").click());
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(2));
  expect(navigate).toHaveBeenLastCalledWith({ href: "/account" });
  expect(writes).toHaveLength(1);
});
