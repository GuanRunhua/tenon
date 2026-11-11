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
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { PasskeyRenameDialog } from "./passkey-rename-dialog.tsx";

const openRenameDialog = createDialogOpener(PasskeyRenameDialog);
const PASSKEY = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  name: "Safari · iOS",
  label: "Safari · iOS",
};
const nameInput = page.getByRole("textbox", { name: "Name", exact: true });
const RENAME_PATH = "/api/rpc/account/renamePasskey";
let screen: Awaited<ReturnType<typeof render>> | undefined;

afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does.
async function renderPage(answerRename: () => Response) {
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
  const request = vi.spyOn(window, "fetch").mockImplementation(async () => answerRename());
  screen = await render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { request };
}
function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}

function renameCalls(request: { mock: { calls: Parameters<typeof fetch>[] } }) {
  return request.mock.calls.filter(([url]) => url === RENAME_PATH);
}

it("saves the trimmed name and acknowledges it by name", async () => {
  const { request } = await renderPage(() => Response.json({ json: { passkeyId: PASSKEY.id } }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openRenameDialog({ passkey: PASSKEY, onAcknowledged: acknowledged });
  await expect
    .element(page.getByRole("heading", { name: "Rename “Safari · iOS”", exact: true }))
    .toBeVisible();
  await expect.element(nameInput).toHaveValue("Safari · iOS");
  await userEvent.fill(nameInput, "  Safari · iPhone ");
  await userEvent.click(button("Save"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(acknowledged.mock.calls).toStrictEqual([[{ message: "Renamed to Safari · iPhone" }]]);
  const body = renameCalls(request)[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized rename input");
  }
  expect(JSON.parse(body).json).toStrictEqual({ passkeyId: PASSKEY.id, name: "Safari · iPhone" });
});

it("asks for a blank name by name and holds the contract's length limit, without writing", async () => {
  const { request } = await renderPage(() => Response.json({ json: { passkeyId: PASSKEY.id } }));
  void openRenameDialog({ passkey: PASSKEY });
  await userEvent.fill(nameInput, "   ");
  await userEvent.click(button("Save"));
  await expect.poll(() => document.body.textContent).toContain("Enter a name.");
  expect(nameInput.element().getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(nameInput.element());
  await userEvent.fill(nameInput, "x".repeat(65));
  await expect.poll(() => document.body.textContent).toContain("Use no more than 64 characters.");
  expect(document.body.textContent).not.toContain("Enter a name.");
  await userEvent.click(button("Save"));
  // The press focuses Save; the rejected submit returns focus to the field once validation ends.
  await expect.poll(() => document.activeElement).toBe(nameInput.element());
  expect(renameCalls(request)).toHaveLength(0);
  await expect.element(page.getByRole("dialog")).toBeVisible();
});

it("lands a rejected name on its field and keeps the draft", async () => {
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
  void openRenameDialog({ passkey: PASSKEY, onAcknowledged: acknowledged });
  await userEvent.fill(nameInput, "Safari · iPhone");
  await userEvent.click(button("Save"));
  await expect.poll(() => document.body.textContent).toContain("Check this field.");
  expect(nameInput.element().getAttribute("aria-invalid")).toBe("true");
  await expect.element(nameInput).toHaveValue("Safari · iPhone");
  await expect.poll(() => document.activeElement).toBe(nameInput.element());
  expect(acknowledged).not.toHaveBeenCalled();
});
