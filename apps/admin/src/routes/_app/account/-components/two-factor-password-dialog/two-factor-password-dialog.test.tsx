// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";

import { TwoFactorPasswordDialog } from "./two-factor-password-dialog.tsx";

const openPasswordDialog = createDialogOpener(TwoFactorPasswordDialog);
const CODES = ["Code0-Mixed", "Code1-Mixed"];
const STATUS_PATH = "/api/rpc/account/getTwoFactorStatus";
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does. Native two-factor writes reach the test's answer, and each is recorded.
async function mountPage(answerNative: () => Response) {
  const i18n = createI18n();
  await i18n.loadNamespaces(["account"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: "/account", component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/account"] }),
  });
  await router.load();
  const writes: { path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (path === STATUS_PATH) {
      return Response.json({
        json: { twoFactorEnabled: true, hasAuthenticator: true, backupCodesRemaining: 10 },
      });
    }
    writes.push({
      path,
      body: typeof options?.body === "string" ? JSON.parse(options.body) : undefined,
    });
    return answerNative();
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  return { writes };
}
function button(label: string) {
  const value = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
function passwordInput() {
  const input = document.querySelector<HTMLInputElement>('input[autocomplete="current-password"]');
  if (!input) {
    throw new Error("Expected the password input");
  }
  return input;
}
async function fillPassword(value: string) {
  const input = passwordInput();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
// Save waits for the status read, as eligibility is read before every stage.
async function waitForAction(label: string) {
  await vi.waitFor(() => expect(button(label).getAttribute("aria-disabled")).toBe("false"));
}

it("turns off through a pale red action, acknowledges the write and closes", async () => {
  const { writes } = await mountPage(() => Response.json({ status: true }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openPasswordDialog({ mode: "disable", onAcknowledged: acknowledged });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Turn off two-factor authentication?");
  await waitForAction("Turn off");
  expect(button("Turn off").className).toContain("bg-destructive/10");
  await fillPassword("secret-current-password");
  await act(async () => button("Turn off").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(writes).toStrictEqual([
    { path: "/api/auth/two-factor/disable", body: { password: "secret-current-password" } },
  ]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Two-factor authentication was turned off." }],
  ]);
});

it("hands over regenerated codes in place of the form, closing on Done without a prompt", async () => {
  const { writes } = await mountPage(() => Response.json({ status: true, backupCodes: CODES }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  let opening: ReturnType<typeof openPasswordDialog> | undefined;
  await act(async () => {
    opening = openPasswordDialog({ mode: "regenerate", onAcknowledged: acknowledged });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Replace your backup codes?");
  await waitForAction("Regenerate");
  expect(button("Regenerate").className).not.toContain("bg-destructive/10");
  await fillPassword("secret-current-password");
  await act(async () => button("Regenerate").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain(CODES[0]));
  expect(writes.map(({ path }) => path)).toStrictEqual([
    "/api/auth/two-factor/generate-backup-codes",
  ]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Your backup codes were replaced." }],
  ]);
  expect(document.querySelector("h2")?.textContent).toBe("Save your backup codes");
  expect(document.querySelector("input")).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Copy codes")));
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Done",
  ]);
  await act(async () => button("Done").click());
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("lands a wrong password on its field, then locks Save with reload recovery after a lost response", async () => {
  let isLost = false;
  const { writes } = await mountPage(() => {
    if (isLost) {
      throw new TypeError("offline");
    }
    return Response.json({ code: "INVALID_PASSWORD", message: "Private text" }, { status: 400 });
  });
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openPasswordDialog({ mode: "disable", onAcknowledged: acknowledged });
  });
  await waitForAction("Turn off");
  await fillPassword("wrong-password");
  await act(async () => button("Turn off").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("The current password is incorrect."),
  );
  expect(passwordInput().getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).not.toContain("Private text");
  await waitForAction("Turn off");

  isLost = true;
  await fillPassword("another-password");
  await act(async () => button("Turn off").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    ),
  );
  expect(button("Reload page")).toBeDefined();
  await vi.waitFor(() => expect(button("Turn off").getAttribute("aria-disabled")).toBe("true"));
  await act(async () => button("Turn off").click());
  expect(writes).toHaveLength(2);
  expect(acknowledged).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
});
