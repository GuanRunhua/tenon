import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import {
  cleanupUserDialogs,
  renderDialogs,
  userDialogs,
  openCreateDialog,
  openResetDialog,
  button,
  nameInput,
  emailInput,
  passwordInput,
  emailChoice,
} from "#test/user-dialogs.tsx";

afterEach(cleanupUserDialogs);
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
it.each(["create", "reset"] as const)(
  "keeps an unmounted %s transport alive with only sanitized Query state",
  async (kind) => {
    await renderDialogs();
    const pending = Promise.withResolvers<Response>();
    const path = kind === "create" ? "/api/rpc/user/create" : "/api/rpc/user/resetPassword";
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) =>
        url === path
          ? pending.promise
          : Promise.resolve(
              Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
            ),
      );
    const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
    if (kind === "create") {
      void openCreateDialog({ onAcknowledged: acknowledged, onViewDeleted() {} });
    } else {
      void openResetDialog({
        onAcknowledged: acknowledged,
        user: {
          id: "019a17e4-3c4b-7000-8000-000000000002",
          name: "Person",
          email: "person@example.test",
          status: "active",
          isSuperAdmin: false,
          roles: [],
          lastSignInAt: null,
          twoFactorEnabled: false,
          createdAt: "2026-10-07T00:00:00Z",
          version: 0,
        },
      });
    }
    await expect.element(page.getByRole("dialog")).toBeVisible();
    if (kind === "create") {
      await userEvent.fill(nameInput, "New Person");
      await userEvent.fill(emailInput, "new@example.test");
    }
    await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
    await userEvent.click(button(kind === "create" ? "Create user" : "Reset sign-in methods"));
    await expect.poll(() => request.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
    const signal = request.mock.calls.find(([url]) => url === path)?.[1]?.signal;
    const mutation = userDialogs.cache?.getMutationCache().getAll()[0];
    expect(mutation?.state.variables).toBeInstanceOf(Promise);
    expect(JSON.stringify(mutation?.state)).not.toContain("AbcD2345EfgH6789");
    await userDialogs.screen?.unmount();
    userDialogs.screen = undefined;
    expect(signal?.aborted).not.toBe(true);
    pending.resolve(Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } }));
    await expect.poll(() => mutation?.state.status).toBe("success");
    expect(mutation?.state.data).toStrictEqual({ userId: "019a17e4-3c4b-7000-8000-000000000002" });
    // A known write still acknowledges from the reset wrapper; the table's own mount guard drops its
    // presentation. Create stops at its mount check, so it never acknowledges after retiring.
    expect(acknowledged).toHaveBeenCalledTimes(kind === "reset" ? 1 : 0);
    expect(page.getByRole("dialog").query()).toBeNull();
    expect(document.body.textContent).not.toContain("AbcD");
  },
);

it.each(["roles", "email"] as const)(
  "retiring the dialog while %s is pending starts no later stage and never acknowledges",
  async (stage) => {
    await renderDialogs(true);
    const pending = Promise.withResolvers<Response>();
    const calls: string[] = [];
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const path = requestPath(url);
      calls.push(path);
      if (path.endsWith("getSignInOptions")) {
        return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
      }
      if (path.endsWith("role/list")) {
        return Response.json({
          json: {
            items: [
              {
                id: ROLE_ID,
                key: "editors",
                name: { en: "Editors" },
                status: "active",
                permissions: [],
                memberCount: 0,
                createdAt: "2026-10-01T00:00:00Z",
                version: 0,
              },
            ],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 1,
              pageCount: 1,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        });
      }
      if (path.endsWith(stage === "roles" ? "user/setRoles" : "user/sendWelcomeEmail")) {
        return pending.promise;
      }
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
    });
    const acknowledge = vi.fn<() => void>();
    void openCreateDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.fill(nameInput, "New Person");
    await userEvent.fill(emailInput, "new@example.test");
    await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
    await expect.poll(() => page.getByRole("checkbox", { name: /Editors/ }).query()).not.toBeNull();
    await userEvent.click(page.getByRole("checkbox", { name: /Editors/ }));
    await userEvent.click(emailChoice);
    await userEvent.click(button("Create user"));
    await expect
      .poll(() =>
        calls.filter((path) =>
          path.endsWith(stage === "roles" ? "user/setRoles" : "user/sendWelcomeEmail"),
        ),
      )
      .toHaveLength(1);
    const mutation = userDialogs.cache
      ?.getMutationCache()
      .getAll()
      .find((item) => item.state.status === "pending");
    await userDialogs.screen?.unmount();
    userDialogs.screen = undefined;
    pending.resolve(Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } }));
    await expect.poll(() => mutation?.state.status).toBe("success");
    expect(acknowledge).not.toHaveBeenCalled();
    expect(calls.filter((path) => path.endsWith("user/sendWelcomeEmail"))).toHaveLength(
      stage === "roles" ? 0 : 1,
    );
    expect(
      JSON.stringify(
        userDialogs.cache
          ?.getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ),
    ).not.toContain("AbcD2345EfgH6789");
    request.mockRestore();
  },
);
