import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import {
  cleanupUserDialogs,
  renderDialogs,
  openCreateDialog,
  button,
  nameInput,
  emailInput,
  passwordInput,
} from "#test/user-dialogs.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";
afterEach(cleanupUserDialogs);
it("creates through contract fields and keeps the acknowledged credential slip until Done", async () => {
  await renderDialogs();
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  void openCreateDialog({ onAcknowledged: acknowledge, onViewDeleted() {} });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "new@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(button("Create user"));
  await expect
    .poll(() => page.getByRole("heading", { level: 2 }).query()?.textContent)
    .toBe("User created");
  expect(page.getByRole("dialog").query()?.textContent).toContain(
    "Give New Person their sign-in details.",
  );
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
  expect(acknowledge).toHaveBeenCalledOnce();
  expect(acknowledge.mock.calls[0]?.[0].rowId).toBe("019a17e4-3c4b-7000-8000-000000000002");
  expect(page.getByRole("textbox").query()).toBeNull();
  expect(passwordInput.query()).toBeNull();
  expect(page.getByRole("checkbox").query()).toBeNull();
  await userEvent.click(button("Done"));
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  expect(document.body.textContent).not.toContain("AbcD");
});

it("keeps deleted-email recovery module-owned with its email and row identity", async () => {
  await renderDialogs();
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
      : Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
  );
  void openCreateDialog({ onViewDeleted });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "deleted@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("View and restore this user");
  expect(emailInput.query()?.getAttribute("aria-invalid")).toBe("true");
  // It leads the footer: first in the row, with order moving it above the actions on phones.
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "View and restore this user",
    "Cancel",
    "Create user",
  ]);
  // The draft goes without a prompt, and the list changes once the close is accepted.
  await userEvent.click(button("View and restore this user"));
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  expect(onViewDeleted).toHaveBeenCalledOnce();
  expect(onViewDeleted).toHaveBeenCalledWith(
    "deleted@example.test",
    "019a17e4-3c4b-7000-8000-000000000002",
  );
});

it("lands a taken email on its field without recovery, and an edit retires a deleted email's recovery", async () => {
  await renderDialogs();
  const conflict = (code: "EMAIL_TAKEN" | "EMAIL_BELONGS_TO_DELETED_USER") =>
    Response.json(
      {
        json: {
          defined: true,
          code,
          message: "Conflict",
          data: {
            tenon:
              code === "EMAIL_TAKEN"
                ? TENON_ERRORS.EMAIL_TAKEN
                : {
                    ...TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
                    data: { userId: "019a17e4-3c4b-7000-8000-000000000002" },
                  },
          },
        },
      },
      { status: 409 },
    );
  let nextConflict: "EMAIL_TAKEN" | "EMAIL_BELONGS_TO_DELETED_USER" = "EMAIL_TAKEN";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    url === "/api/rpc/user/create"
      ? conflict(nextConflict)
      : Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
  );
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  void openCreateDialog({ onAcknowledged: acknowledge, onViewDeleted() {} });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "New Person");
  await userEvent.fill(emailInput, "taken@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(button("Create user"));
  const email = () => emailInput.query();
  await expect.poll(() => email()?.getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(email());
  expect(
    document.querySelector('[data-form-name="email"] [data-slot="field-error"]'),
  ).not.toBeNull();
  await expect.poll(() => document.body.textContent).not.toContain("View and restore this user");
  await userEvent.fill(emailInput, "deleted@example.test");
  expect(email()?.getAttribute("aria-invalid")).toBe("false");
  nextConflict = "EMAIL_BELONGS_TO_DELETED_USER";
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("View and restore this user");
  await userEvent.fill(emailInput, "other@example.test");
  await expect.poll(() => document.body.textContent).not.toContain("View and restore this user");
  expect(email()?.getAttribute("aria-invalid")).toBe("false");
  // A new attempt that fails differently leaves no recovery behind.
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("View and restore this user");
  nextConflict = "EMAIL_TAKEN";
  await userEvent.click(button("Create user"));
  await expect.poll(() => email()?.getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.body.textContent).not.toContain("View and restore this user");
  // An attempt that validation stops also retires the email's error, so the link goes with it.
  nextConflict = "EMAIL_BELONGS_TO_DELETED_USER";
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("View and restore this user");
  await userEvent.fill(nameInput, "");
  await userEvent.click(button("Create user"));
  await expect.poll(() => nameInput.query()?.getAttribute("aria-invalid")).toBe("true");
  expect(email()?.getAttribute("aria-invalid")).toBe("false");
  await expect.poll(() => document.body.textContent).not.toContain("View and restore this user");
  expect(acknowledge).not.toHaveBeenCalled();
});
