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
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { PasskeyRenameDialog } from "./passkey-rename-dialog.tsx";

const openRenameDialog = createDialogOpener(PasskeyRenameDialog);
const PASSKEY = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  name: "Safari · iOS",
  label: "Safari · iOS",
};
const RENAME_PATH = "/api/rpc/account/renamePasskey";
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
// does.
async function mountPage(answerRename: () => Response) {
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
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => answerRename());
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
  return { request };
}
function button(label: string) {
  const value = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
function nameInput() {
  const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[name="name"]');
  if (!input) {
    throw new Error("Expected the name input");
  }
  return input;
}
async function fillName(value: string) {
  const input = nameInput();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function renameCalls(request: { mock: { calls: Parameters<typeof fetch>[] } }) {
  return request.mock.calls.filter(([url]) => url === RENAME_PATH);
}

it("saves the trimmed name and acknowledges it by name", async () => {
  const { request } = await mountPage(() => Response.json({ json: { passkeyId: PASSKEY.id } }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openRenameDialog({ passkey: PASSKEY, onAcknowledged: acknowledged });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Rename “Safari · iOS”");
  expect(nameInput().value).toBe("Safari · iOS");
  await fillName("  Safari · iPhone ");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(acknowledged.mock.calls).toStrictEqual([[{ message: "Renamed to Safari · iPhone" }]]);
  const body = renameCalls(request)[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized rename input");
  }
  expect(JSON.parse(body).json).toStrictEqual({ passkeyId: PASSKEY.id, name: "Safari · iPhone" });
});

it("asks for a blank name by name and holds the contract's length limit, without writing", async () => {
  const { request } = await mountPage(() => Response.json({ json: { passkeyId: PASSKEY.id } }));
  await act(async () => {
    void openRenameDialog({ passkey: PASSKEY });
  });
  await fillName("   ");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Enter a name."));
  expect(nameInput().getAttribute("aria-invalid")).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(nameInput()));
  await fillName("x".repeat(65));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Use no more than 64 characters."),
  );
  expect(document.body.textContent).not.toContain("Enter a name.");
  await act(async () => button("Save").click());
  expect(renameCalls(request)).toHaveLength(0);
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
});

it("lands a rejected name on its field and keeps the draft", async () => {
  await mountPage(() =>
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
  await act(async () => {
    void openRenameDialog({ passkey: PASSKEY, onAcknowledged: acknowledged });
  });
  await fillName("Safari · iPhone");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Check this field."));
  expect(nameInput().getAttribute("aria-invalid")).toBe("true");
  expect(nameInput().value).toBe("Safari · iPhone");
  await vi.waitFor(() => expect(document.activeElement).toBe(nameInput()));
  expect(acknowledged).not.toHaveBeenCalled();
});
