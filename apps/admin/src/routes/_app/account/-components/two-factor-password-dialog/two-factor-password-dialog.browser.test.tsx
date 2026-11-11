import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";

import { TwoFactorPasswordDialog } from "./two-factor-password-dialog.tsx";

const openPasswordDialog = createDialogOpener(TwoFactorPasswordDialog);
const CODES = ["Code0-Mixed", "Code1-Mixed"];
const passwordInput = page.getByLabelText("Current password", { exact: true });
const STATUS_PATH = "/api/rpc/account/getTwoFactorStatus";
let screen: Awaited<ReturnType<typeof render>> | undefined;

afterEach(async () => {
  vi.useRealTimers();
  await screen?.unmount();
  screen = undefined;
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does. Native two-factor writes reach the test's answer, and each is recorded.
async function renderPage(answerNative: () => Response) {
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
  vi.spyOn(window, "fetch").mockImplementation(async (url, options) => {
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
  const queryClient = new QueryClient();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { writes, queryClient };
}
function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}

// Save waits for the status read, as eligibility is read before every stage, so each test waits
// for its action to become available before pressing it.
it("turns off, acknowledges the write and closes", async () => {
  const { writes } = await renderPage(() => Response.json({ status: true }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openPasswordDialog({ mode: "disable", onAcknowledged: acknowledged });
  await expect
    .element(
      page.getByRole("heading", { name: "Turn off two-factor authentication?", exact: true }),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Turn off", exact: true }))
    .toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(passwordInput, "secret-current-password");
  await userEvent.click(button("Turn off"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(writes).toStrictEqual([
    { path: "/api/auth/two-factor/disable", body: { password: "secret-current-password" } },
  ]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Two-factor authentication was turned off." }],
  ]);
});

it("hands over regenerated codes in place of the form, closing on Done without a prompt", async () => {
  const { writes } = await renderPage(() => Response.json({ status: true, backupCodes: CODES }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  const opening = openPasswordDialog({ mode: "regenerate", onAcknowledged: acknowledged });
  await expect
    .element(page.getByRole("heading", { name: "Replace your backup codes?", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Regenerate", exact: true }))
    .toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(passwordInput, "secret-current-password");
  await userEvent.click(button("Regenerate"));
  await expect.poll(() => document.body.textContent).toContain(CODES[0]);
  expect(writes.map(({ path }) => path)).toStrictEqual([
    "/api/auth/two-factor/generate-backup-codes",
  ]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Your backup codes were replaced." }],
  ]);
  await expect
    .element(page.getByRole("heading", { name: "Save your backup codes", exact: true }))
    .toBeVisible();
  await expect.element(passwordInput).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(button("Copy codes"));
  // Footer has no role; scope its buttons after finding its slot.
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  if (!footer) {
    throw new Error("Expected dialog footer");
  }
  expect(
    page
      .elementLocator(footer)
      .getByRole("button")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Done"]);
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("lands a wrong password on its field, then locks Save with reload recovery after a lost response", async () => {
  let isLost = false;
  const { writes } = await renderPage(() => {
    if (isLost) {
      throw new TypeError("offline");
    }
    return Response.json({ code: "INVALID_PASSWORD", message: "Private text" }, { status: 400 });
  });
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openPasswordDialog({ mode: "disable", onAcknowledged: acknowledged });
  await expect
    .element(page.getByRole("button", { name: "Turn off", exact: true }))
    .toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(passwordInput, "wrong-password");
  await userEvent.click(button("Turn off"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("The current password is incorrect.");
  expect(passwordInput.element().getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).not.toContain("Private text");
  await expect
    .element(page.getByRole("button", { name: "Turn off", exact: true }))
    .toHaveAttribute("aria-disabled", "false");

  isLost = true;
  await userEvent.fill(passwordInput, "another-password");
  await userEvent.click(button("Turn off"));
  await expect
    .poll(() => document.body.textContent)
    .toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    );
  expect(button("Reload page")).toBeDefined();
  await expect.poll(() => button("Turn off").getAttribute("aria-disabled")).toBe("true");
  await userEvent.click(button("Turn off"), { force: true });
  expect(writes).toHaveLength(2);
  expect(acknowledged).not.toHaveBeenCalled();
  await expect.element(page.getByRole("dialog")).toBeVisible();
});

it("refuses a submit that lands after a status read starts but before Save shows it, then turns off once the read settles", async () => {
  const { writes, queryClient } = await renderPage(() => Response.json({ status: true }));
  void openPasswordDialog({ mode: "disable" });
  const turnOff = page.getByRole("button", { name: "Turn off", exact: true });
  await expect.element(turnOff).toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(passwordInput, "secret-current-password");
  const fetch = vi.mocked(window.fetch);
  const answer = fetch.getMockImplementation();
  if (!answer) {
    throw new Error("Expected the HTTP boundary");
  }
  const statusRead = Promise.withResolvers<void>();
  fetch.mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (path === STATUS_PATH) {
      await statusRead.promise;
    }
    return answer(url, options);
  });
  // Query renders a started read from a zero-delay timer; holding that timer keeps Save showing
  // the settled status while the read is already running, as when a refetch starts just before
  // a press lands.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  void queryClient.refetchQueries({ type: "active" });
  expect(queryClient.isFetching()).toBe(1);
  expect(turnOff.element().getAttribute("aria-disabled")).toBe("false");
  await userEvent.click(turnOff);
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  await expect.element(turnOff).toHaveAttribute("aria-disabled", "true");
  expect(writes).toStrictEqual([]);
  await expect.element(page.getByRole("dialog")).toBeVisible();

  statusRead.resolve();
  await expect.element(turnOff).toHaveAttribute("aria-disabled", "false");
  await userEvent.click(turnOff);
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(writes).toStrictEqual([
    { path: "/api/auth/two-factor/disable", body: { password: "secret-current-password" } },
  ]);
});

// Presentation must not alter the password or native cached-status eligibility.
it("shows paused status without a false status-changed conclusion or losing password eligibility", async () => {
  const { queryClient, writes } = await renderPage(() => Response.json({ status: true }));
  onlineManager.setOnline(false);
  void openPasswordDialog({ mode: "disable" });
  const waiting = page.getByText("You're offline. Loading will continue when you're back online.", {
    exact: true,
  });
  await expect.element(waiting).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Your security settings changed. Close this dialog and reopen it to continue.",
        { exact: true },
      ),
    )
    .not.toBeInTheDocument();
  const submit = page.getByRole("button", { name: "Turn off", exact: true });
  await expect.element(submit).toHaveAttribute("aria-disabled", "true");
  await userEvent.fill(passwordInput, "retained-password");
  queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
    twoFactorEnabled: true,
    hasAuthenticator: true,
    backupCodesRemaining: 10,
  });
  await expect.element(submit).toHaveAttribute("aria-disabled", "false");
  await expect.element(waiting).toBeVisible();
  await expect.element(passwordInput).toHaveValue("retained-password");
  expect(writes).toHaveLength(0);
});
