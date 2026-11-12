import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import type { User } from "@tenon/contracts";
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { RenameUserDialog } from "./rename-user-dialog.tsx";

const openRenameDialog = createDialogOpener(RenameUserDialog);
const USER: User = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  name: "Alex",
  email: "alex@example.test",
  status: "active",
  isSuperAdmin: false,
  twoFactorEnabled: false,
  roles: [],
  lastSignInAt: null,
  createdAt: "2026-10-07T00:00:00Z",
  version: 5,
};
const UPDATE_PATH = "/api/rpc/user/update";
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;

afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does.
async function renderPage(answerUpdate: () => Response) {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces(["user"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/system/users",
        component: () => null,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
  });
  await router.load();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => answerUpdate());
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  screen = await render(
    <QueryClientProvider client={cache}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { request };
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
const nameInput = page.getByRole("textbox", { name: "Name", exact: true });
function updateCalls(request: { mock: { calls: Parameters<typeof fetch>[] } }) {
  return request.mock.calls.filter(([url]) => url === UPDATE_PATH);
}

it("saves the new name, acknowledges its row and returns focus to the row's menu button", async () => {
  const { request } = await renderPage(() => Response.json({ json: { userId: USER.id } }));
  const triggerScreen = await render(<button type="button">Row menu</button>);
  const trigger = page.getByRole("button", { name: "Row menu" }).element();
  if (!(trigger instanceof HTMLElement)) {
    throw new Error("Expected row menu button");
  }
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openRenameDialog({ user: USER, onAcknowledged: acknowledged, returnFocus: () => trigger });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe("Rename user");
  expect(page.getByRole("dialog").query()?.textContent).toContain(USER.email);
  await expect.element(nameInput).toHaveValue("Alex");
  await userEvent.fill(nameInput, "Alexandra");
  await userEvent.click(button("Save"));
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  expect(acknowledged).toHaveBeenCalledOnce();
  expect(acknowledged.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(acknowledged.mock.calls[0]?.[0].message).toBeDefined();
  const body = updateCalls(request)[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized update input");
  }
  expect(JSON.parse(body).json).toStrictEqual({ userId: USER.id, name: "Alexandra", version: 5 });
  await expect.poll(() => document.activeElement).toBe(trigger);
  await triggerScreen.unmount();
});

it("lands a rejected name on its field, keeps the draft and retires the issue on edit", async () => {
  await renderPage(() =>
    Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: TENON_ERRORS.BAD_REQUEST.message,
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: { issues: [{ path: ["name"], code: VALIDATION_RULES.INVALID_VALUE.code }] },
            },
          },
        },
      },
      { status: 400 },
    ),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openRenameDialog({ user: USER, onAcknowledged: acknowledged });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "Alexandra");
  await userEvent.click(button("Save"));
  await expect.poll(() => document.body.textContent).toContain("Check this field.");
  expect(nameInput.element().getAttribute("aria-invalid")).toBe("true");
  await expect.element(nameInput).toHaveValue("Alexandra");
  await expect.poll(() => document.activeElement).toBe(nameInput.element());
  expect(acknowledged).not.toHaveBeenCalled();
  await userEvent.fill(nameInput, "Alexandra M");
  await expect.poll(() => document.body.textContent).not.toContain("Check this field.");
  expect(nameInput.element().getAttribute("aria-invalid")).toBe("false");
});

it("explains an edit conflict in the dialog and keeps the draft", async () => {
  await renderPage(() =>
    Response.json(
      {
        json: {
          defined: true,
          code: TENON_ERRORS.EDIT_CONFLICT.code,
          message: TENON_ERRORS.EDIT_CONFLICT.message,
          data: { tenon: TENON_ERRORS.EDIT_CONFLICT },
        },
      },
      { status: 409 },
    ),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openRenameDialog({ user: USER, onAcknowledged: acknowledged });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "Alexandra");
  await userEvent.click(button("Save"));
  await expect
    .poll(() => page.getByRole("dialog").query()?.textContent)
    .toContain(
      "This record was changed by someone else, so nothing was saved. Close this dialog, open it again and try on the latest version.",
    );
  await expect.element(nameInput).toHaveValue("Alexandra");
  expect(acknowledged).not.toHaveBeenCalled();
});

it("keeps an unchanged name unavailable and validates a blank one without writing", async () => {
  const { request } = await renderPage(() => Response.json({ json: { userId: USER.id } }));
  void openRenameDialog({ user: USER });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  // Surrounding spaces do not make a new name.
  await userEvent.fill(nameInput, " Alex ");
  await expect.element(button("Save")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Save"), { force: true });
  // A refused press changes nothing to wait for; a real input round trip lets a write that it
  // started reach fetch through the RPC link before the count.
  await userEvent.hover(nameInput);
  expect(updateCalls(request)).toHaveLength(0);
  await expect.element(nameInput).toHaveValue(" Alex ");
  // A blank name stays submittable, so pressing Save explains what is wrong.
  await userEvent.fill(nameInput, "   ");
  await expect.element(button("Save")).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Save"));
  await expect.poll(() => nameInput.element().getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(nameInput.element());
  expect(updateCalls(request)).toHaveLength(0);
  expect(page.getByRole("dialog").query()).not.toBeNull();
});
