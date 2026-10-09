// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { TableAcknowledgement } from "#/routes/_app/-hooks/use-table-actions.ts";
import { ResetUserPasswordDialog } from "#/routes/_app/users/-components/reset-user-password-dialog/reset-user-password-dialog.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

import { CreateUserDialog } from "./create-user-dialog.tsx";

let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Real API hooks cross the mocked HTTP boundary; fields and credential rendering stay real.
async function mountDialogs() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <NiceModal.Provider />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    Response.json({
      json:
        url === "/api/rpc/account/signInOptions"
          ? { canResetPassword: true }
          : { userId: "019a17e4-3c4b-7000-8000-000000000002" },
    }),
  );
}
function button(label: string) {
  const value = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label,
  );
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
async function fill(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector);
  if (!input) {
    throw new Error(`Expected ${selector}`);
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("creates through contract fields and keeps the acknowledged credential slip until Done", async () => {
  await mountDialogs();
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onAcknowledged: acknowledge, onViewDeleted() {} });
  });
  await fill('input[autocomplete="off"]', "New Person");
  await fill('input[type="email"]', "new@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("User created"));
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
  expect(acknowledge).toHaveBeenCalledOnce();
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(document.body.textContent).not.toContain("AbcD");
});
it("never offers setup email for a disabled password-reset target", async () => {
  await mountDialogs();
  await act(async () => {
    void NiceModal.show(ResetUserPasswordDialog, {
      user: {
        id: "019a17e4-3c4b-7000-8000-000000000002",
        name: "Disabled",
        email: "disabled@example.test",
        status: "disabled",
        isSuperAdmin: false,
        roles: [],
        createdAt: "2026-10-07T00:00:00Z",
      },
    });
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Reset Disabled's password"));
  expect(document.body.textContent).not.toContain("Send a setup email");
});

it("keeps deleted-email recovery module-owned with its email and row identity", async () => {
  await mountDialogs();
  const onViewDeleted = vi.fn<(email: string, userId: string) => void>();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    url === "/api/rpc/user/create"
      ? Response.json(
          {
            json: {
              defined: true,
              code: "EMAIL_BELONGS_TO_DELETED_USER",
              message: "Deleted account",
              data: {
                tenon: {
                  ...TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
                  data: { userId: "019a17e4-3c4b-7000-8000-000000000002" },
                },
              },
            },
          },
          { status: 409 },
        )
      : Response.json({ json: { canResetPassword: true } }),
  );
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onViewDeleted });
  });
  await fill('input[autocomplete="off"]', "New Person");
  await fill('input[type="email"]', "deleted@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("View and restore"));
  await act(async () => button("View and restore").click());
  expect(onViewDeleted).toHaveBeenCalledWith(
    "deleted@example.test",
    "019a17e4-3c4b-7000-8000-000000000002",
  );
});

it.each(["create", "reset"] as const)(
  "keeps an unmounted %s transport alive with only sanitized Query state",
  async (kind) => {
    await mountDialogs();
    const pending = Promise.withResolvers<Response>();
    const path = kind === "create" ? "/api/rpc/user/create" : "/api/rpc/user/resetPassword";
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) =>
        url === path
          ? pending.promise
          : Promise.resolve(Response.json({ json: { canResetPassword: true } })),
      );
    const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
    await act(async () => {
      if (kind === "create") {
        void NiceModal.show(CreateUserDialog, { onAcknowledged: acknowledged, onViewDeleted() {} });
      } else {
        void NiceModal.show(ResetUserPasswordDialog, {
          onAcknowledged: acknowledged,
          user: {
            id: "019a17e4-3c4b-7000-8000-000000000002",
            name: "Person",
            email: "person@example.test",
            status: "active",
            isSuperAdmin: false,
            roles: [],
            createdAt: "2026-10-07T00:00:00Z",
          },
        });
      }
    });
    if (kind === "create") {
      await fill('input[autocomplete="off"]', "New Person");
      await fill('input[type="email"]', "new@example.test");
    }
    await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
    await act(async () => button(kind === "create" ? "Create user" : "Reset password").click());
    await vi.waitFor(() =>
      expect(request.mock.calls.filter(([url]) => url === path)).toHaveLength(1),
    );
    const signal = request.mock.calls.find(([url]) => url === path)?.[1]?.signal;
    const mutation = cache?.getMutationCache().getAll()[0];
    expect(mutation?.state.variables).toBeInstanceOf(Promise);
    expect(JSON.stringify(mutation?.state)).not.toContain("AbcD2345EfgH6789");
    await act(async () => root?.unmount());
    root = undefined;
    expect(signal?.aborted).not.toBe(true);
    await act(async () =>
      pending.resolve(Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } })),
    );
    await vi.waitFor(() => expect(mutation?.state.status).toBe("success"));
    expect(mutation?.state.data).toStrictEqual({ userId: "019a17e4-3c4b-7000-8000-000000000002" });
    expect(acknowledged).not.toHaveBeenCalled();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).not.toContain("AbcD");
  },
);
