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
};
const UPDATE_PATH = "/api/rpc/user/update";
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
async function mountPage(answerUpdate: () => Response) {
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
      createRoute({ getParentRoute: () => rootRoute, path: "/users", component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });
  await router.load();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => answerUpdate());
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
  const input = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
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
function updateCalls(request: { mock: { calls: Parameters<typeof fetch>[] } }) {
  return request.mock.calls.filter(([url]) => url === UPDATE_PATH);
}

it("saves the new name, acknowledges its row and returns focus to the row's menu button", async () => {
  const { request } = await mountPage(() => Response.json({ json: { userId: USER.id } }));
  const trigger = document.createElement("button");
  document.body.append(trigger);
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openRenameDialog({ user: USER, onAcknowledged: acknowledged, returnFocus: () => trigger });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Rename user");
  expect(document.querySelector("[role=dialog]")?.textContent).toContain(USER.email);
  expect(nameInput().value).toBe("Alex");
  await fillName("Alexandra");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(acknowledged).toHaveBeenCalledOnce();
  expect(acknowledged.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(acknowledged.mock.calls[0]?.[0].message).toBeDefined();
  const body = updateCalls(request)[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized update input");
  }
  expect(JSON.parse(body).json).toStrictEqual({ userId: USER.id, name: "Alexandra" });
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("lands a rejected name on its field, keeps the draft and retires the issue on edit", async () => {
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
    void openRenameDialog({ user: USER, onAcknowledged: acknowledged });
  });
  await fillName("Alexandra");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Check this field."));
  expect(nameInput().getAttribute("aria-invalid")).toBe("true");
  expect(nameInput().value).toBe("Alexandra");
  await vi.waitFor(() => expect(document.activeElement).toBe(nameInput()));
  expect(acknowledged).not.toHaveBeenCalled();
  await fillName("Alexandra M");
  expect(document.body.textContent).not.toContain("Check this field.");
  expect(nameInput().getAttribute("aria-invalid")).toBe("false");
});

it("keeps an unchanged name unavailable and validates a blank one without writing", async () => {
  const { request } = await mountPage(() => Response.json({ json: { userId: USER.id } }));
  await act(async () => {
    void openRenameDialog({ user: USER });
  });
  // Surrounding spaces do not make a new name.
  await fillName(" Alex ");
  expect(button("Save").hasAttribute("data-disabled")).toBe(true);
  await act(async () => button("Save").click());
  expect(updateCalls(request)).toHaveLength(0);
  // A blank name stays submittable, so pressing Save explains what is wrong.
  await fillName("   ");
  expect(button("Save").hasAttribute("data-disabled")).toBe(false);
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(nameInput().getAttribute("aria-invalid")).toBe("true"));
  await vi.waitFor(() => expect(document.activeElement).toBe(nameInput()));
  expect(updateCalls(request)).toHaveLength(0);
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
});
