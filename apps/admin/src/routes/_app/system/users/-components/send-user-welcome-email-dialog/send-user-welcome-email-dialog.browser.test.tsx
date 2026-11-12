import NiceModal from "@ebay/nice-modal-react";
import { expect, it, afterEach, onTestFinished, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { cleanupUserDialogs, renderDialogs, button } from "#test/user-dialogs.tsx";
import type { User } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { SendUserWelcomeEmailDialog } from "./send-user-welcome-email-dialog.tsx";

const USER: User = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  name: "Alex",
  email: "alex@example.test",
  status: "password-setup-required",
  isSuperAdmin: false,
  twoFactorEnabled: false,
  roles: [],
  lastSignInAt: null,
  createdAt: "2026-10-07T00:00:00Z",
  version: 0,
};

afterEach(cleanupUserDialogs);

it("acknowledges welcome delivery only after the RPC succeeds", async () => {
  const { i18n } = await renderDialogs();
  const response = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockImplementation(() => response.promise);
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void NiceModal.show(SendUserWelcomeEmailDialog, { user: USER, onAcknowledged: acknowledged });
  const action = button(i18n.t("user:actions.sendWelcomeEmail"));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await expect.element(page.getByRole("alertdialog")).toMatchTextContent("72 hours");
  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "true");
  expect(acknowledged).not.toHaveBeenCalled();
  response.resolve(Response.json({ json: { userId: USER.id } }));
  await expect.poll(() => acknowledged).toHaveBeenCalledOnce();
  expect(acknowledged.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(acknowledged.mock.calls[0]?.[0].message).toBeDefined();
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("says the email service is slow while the send has waited 9 seconds, until it ends", async () => {
  const { i18n } = await renderDialogs();
  const response = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockImplementation(() => response.promise);
  void NiceModal.show(SendUserWelcomeEmailDialog, { user: USER });
  const action = button(i18n.t("user:actions.sendWelcomeEmail"));
  const slow = page.getByText(i18n.t("user:feedback.emailSlow"));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await userEvent.click(action);
  await vi.advanceTimersByTimeAsync(9_000);
  vi.useRealTimers();
  await expect.element(slow).toBeVisible();
  response.resolve(
    Response.json(
      {
        json: {
          defined: true,
          code: "EMAIL_DELIVERY_FAILED",
          message: TENON_ERRORS.EMAIL_DELIVERY_FAILED.message,
          data: { tenon: { ...TENON_ERRORS.EMAIL_DELIVERY_FAILED, data: { kind: "transient" } } },
        },
      },
      { status: 502 },
    ),
  );
  await expect
    .element(page.getByRole("alertdialog"))
    .toMatchTextContent(i18n.t("common:errors.emailDelivery.transient"));
  expect(slow.query()).toBeNull();
});

it.each(["transient", "rate-limited", "quota", "rejected"] as const)(
  "shows the welcome delivery %s message without acknowledging success",
  async (kind) => {
    const { i18n } = await renderDialogs();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          json: {
            defined: true,
            code: "EMAIL_DELIVERY_FAILED",
            message: "Provider diagnostics must not be shown",
            data: { tenon: { ...TENON_ERRORS.EMAIL_DELIVERY_FAILED, data: { kind } } },
          },
        },
        { status: 502 },
      ),
    );
    const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
    void NiceModal.show(SendUserWelcomeEmailDialog, { user: USER, onAcknowledged: acknowledged });
    const action = button(i18n.t("user:actions.sendWelcomeEmail"));
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    await userEvent.click(action);
    await expect
      .element(page.getByRole("alertdialog"))
      .toMatchTextContent(i18n.t(`common:errors.emailDelivery.${kind}`));
    expect(acknowledged).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("Provider diagnostics must not be shown");
    await expect.element(action).toHaveAttribute("aria-busy", "false");
    await i18n.changeLanguage("zh-CN");
    await expect
      .element(page.getByRole("alertdialog"))
      .toMatchTextContent(i18n.t(`common:errors.emailDelivery.${kind}`));
    expect(acknowledged).not.toHaveBeenCalled();
  },
);
