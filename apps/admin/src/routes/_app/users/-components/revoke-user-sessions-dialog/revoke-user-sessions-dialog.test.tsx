// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { User } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { RevokeUserSessionsDialog } from "./revoke-user-sessions-dialog.tsx";

const USER: User = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  name: "Target member",
  email: "target@example.test",
  status: "active",
  isSuperAdmin: false,
  roles: [],
  createdAt: "2026-10-14T00:00:00Z",
  lastSignInAt: null,
  twoFactorEnabled: false,
};
let root: ReturnType<typeof createRoot> | undefined;
const caches: ReturnType<typeof createQueryClient>[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("confirms administrative sign-out, keeps a rejected write retryable, and acknowledges the row once without touching lifecycle", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  setCachedAccount(cache, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    email: "actor@example.test",
    name: "Actor",
    lastSignInAt: null,
    locale: "en",
    preferences: preferencesSchema.parse({}),
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    permissions: ["user.read", "user.disable"],
  });
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={cache}>
        <I18nextProvider i18n={i18n}>
          <NiceModal.Provider>
            <button type="button" id="opener">
              Target actions
            </button>
          </NiceModal.Provider>
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void NiceModal.show(RevokeUserSessionsDialog, {
      user: USER,
      onAcknowledged: acknowledged,
      returnFocus: () => document.getElementById("opener"),
    });
  });
  expect(document.body.textContent).toContain("Sign out Target member on all devices?");
  expect(document.body.textContent).toContain(USER.email);
  let attempts = 0;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    attempts++;
    if (attempts === 1) {
      return Response.json(
        {
          json: {
            defined: true,
            code: TENON_ERRORS.USER_STATE_CONFLICT.code,
            message: TENON_ERRORS.USER_STATE_CONFLICT.message,
            data: { tenon: TENON_ERRORS.USER_STATE_CONFLICT },
          },
        },
        { status: 409 },
      );
    }
    return Response.json({ json: { userId: USER.id } });
  });
  const confirm = () => {
    const control = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Sign out all devices",
    );
    if (!control) {
      throw new Error("Expected sign-out confirmation");
    }
    return control;
  };
  await act(async () => confirm().click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "The user's current state does not allow this operation.",
    ),
  );
  expect(acknowledged).not.toHaveBeenCalled();
  expect(confirm().getAttribute("aria-disabled")).not.toBe("true");
  await act(async () => {
    confirm().click();
    confirm().click();
  });
  await vi.waitFor(() => expect(acknowledged).toHaveBeenCalledOnce());
  expect(acknowledged).toHaveBeenCalledWith(expect.objectContaining({ rowId: USER.id }));
  expect(attempts).toBe(2);
  expect(request.mock.calls.every(([url]) => url === "/api/rpc/user/revokeSessions")).toBe(true);
  const body = request.mock.calls[1]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected RPC JSON input");
  }
  expect(JSON.parse(body)).toStrictEqual({ json: { userId: USER.id } });
});
