import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanupUserDialogs,
  renderDialogs,
  openCreateDialog,
  button,
  nameInput,
  passwordInput,
} from "#test/user-dialogs.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";
afterEach(cleanupUserDialogs);
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import {
  applyAccountAppearance,
  beginAppearanceChange,
  previewAppearance,
  finishAppearanceChange,
} from "#/lib/instances/appearance.instance.ts";
import { getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
it("keeps a mounted dirty form, its server error and focused input through theme and radius changes", async () => {
  const { i18n } = await renderDialogs();
  i18n.addResource("en", "common", "fields.email", "Email address for sign-in details");
  const emailInput = page.getByRole("textbox", {
    name: "Email address for sign-in details",
    exact: true,
  });
  applyAccountAppearance({
    id: "theme-owner",
    isPasswordSetupRequired: false,
    preferences: DEFAULT_APPEARANCE,
  });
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
  void openCreateDialog({ onViewDeleted() {} });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(nameInput, "Retained draft");
  await userEvent.fill(emailInput, "deleted@example.test");
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("View and restore this user");
  const input = emailInput.element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected real email field");
  }
  input.focus();
  const dialog = page.getByRole("dialog").query();
  const previousError = document.body.textContent;
  const operation = beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected appearance operation");
  }
  previewAppearance(operation, getThemePresetPatch("baseline"));
  previewAppearance(operation, {
    tokens: { radius: { basePx: 0 }, colors: { primary: "#7047eb" } },
  });
  finishAppearanceChange(operation);
  await expect.poll(() => getComputedStyle(input).borderTopLeftRadius).toBe("0px");
  expect(page.getByRole("dialog").query()).toBe(dialog);
  expect(emailInput.element()).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  expect(document.activeElement).toBe(input);
  expect(document.body.textContent).toBe(previousError);
  await expect.element(nameInput).toHaveValue("Retained draft");
  const presentation = beginAppearanceChange();
  if (!presentation) {
    throw new Error("Expected presentation operation");
  }
  previewAppearance(presentation, {
    form: {
      layout: "inline",
      labelAlign: "right",
      requiredMark: "tag",
      variant: "underlined",
      size: "large",
      labelWrap: "ellipsis",
      hasColon: false,
    },
  });
  finishAppearanceChange(presentation);
  expect(emailInput.element()).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await expect
    .poll(() => input.closest<HTMLElement>("[data-form-field]")?.dataset.formVariant)
    .toBe("underlined");
  expect(document.body.textContent).toContain("View and restore this user");
  // Inline labels size naturally; a fixed horizontal label supplies real truncation.
  const horizontal = beginAppearanceChange();
  if (!horizontal) {
    throw new Error("Expected horizontal presentation operation");
  }
  previewAppearance(horizontal, { form: { layout: "horizontal", labelWidth: 112 } });
  finishAppearanceChange(horizontal);
  await expect
    .poll(() => input.closest<HTMLElement>("[data-form-field]")?.dataset.formEffectiveLayout)
    .toBe("horizontal");
  await expect
    .poll(() => document.querySelector('[data-slot="tooltip-content"][data-open]'))
    .not.toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect
    .poll(() => document.querySelector('[data-slot="tooltip-content"][data-open]'))
    .toBeNull();
  expect(page.getByRole("dialog").query()).toBe(dialog);
  expect(page.getByRole("alertdialog").query()).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  const calls: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (url === "/api/rpc/user/create") {
      if (typeof options?.body !== "string") {
        throw new Error("Expected the native RPC JSON body");
      }
      calls.push(JSON.parse(options.body));
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000003" } });
    }
    return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
  });
  await userEvent.fill(emailInput, "accepted@example.test");
  await userEvent.click(button("Create user"));
  await expect.poll(() => document.body.textContent).toContain("User created");
  expect(calls).toStrictEqual([
    {
      json: {
        name: "Retained draft",
        email: "accepted@example.test",
        password: "AbcD2345EfgH6789",
      },
    },
  ]);
});
