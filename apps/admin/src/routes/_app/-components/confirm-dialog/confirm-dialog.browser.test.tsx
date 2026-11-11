import NiceModal from "@ebay/nice-modal-react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { ConfirmDialog } from "./confirm-dialog.tsx";

const TONES = ["neutral", "destructive"] as const;
it.each(TONES)(
  "focuses Cancel, blocks pending close and keeps a rejected %s confirmation available",
  async (tone) => {
    expect(TONES).toHaveLength(2);
    const pending = Promise.withResolvers<void>();
    const onConfirm = vi.fn<() => Promise<void>>(() => pending.promise);
    const Example = NiceModal.create(() => (
      <ConfirmDialog
        title="Confirm operation"
        tone={tone}
        confirmLabel="Confirm"
        onConfirm={onConfirm}
      >
        <span>One</span>
      </ConfirmDialog>
    ));
    const i18n = createI18n();
    await render(
      <I18nextProvider i18n={i18n}>
        <NiceModal.Provider />
      </I18nextProvider>,
    );
    const closed = vi.fn<(value: unknown) => void>();
    void NiceModal.show(Example).then(closed);
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    const action = page.getByRole("button", { name: "Confirm", exact: true });
    await expect.element(cancel).toHaveFocus();
    await userEvent.click(action);
    await expect.element(action).toHaveAttribute("aria-busy", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    expect(closed).not.toHaveBeenCalled();
    pending.reject(new TenonCommunicationException("network"));
    await expect
      .element(page.getByRole("alertdialog"))
      .toMatchTextContent(i18n.t("errors.writeUnconfirmed"));
    await expect.element(action).not.toHaveAttribute("aria-disabled", "true");
    await expect.element(action).toBeEnabled();
    await userEvent.click(cancel);
    await expect.poll(() => closed).toHaveBeenCalledWith(undefined);
  },
);

it("keeps the key only across unconfirmed retries in one open confirmation", async () => {
  const onConfirm = vi
    .fn<(acknowledge: (value: TableAcknowledgement) => void, key: string) => Promise<void>>()
    .mockRejectedValueOnce(new TenonCommunicationException("network"))
    .mockRejectedValueOnce(new TenonRemoteException({ ...TENON_ERRORS.FORBIDDEN }))
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new TenonCommunicationException("network"))
    .mockResolvedValueOnce(undefined);
  const Example = NiceModal.create(() => (
    <ConfirmDialog
      title="Retry operation"
      tone="neutral"
      confirmLabel="Confirm"
      onConfirm={onConfirm}
    />
  ));
  await render(
    <I18nextProvider i18n={createI18n()}>
      <NiceModal.Provider />
    </I18nextProvider>,
  );
  void NiceModal.show(Example);
  const action = page.getByRole("button", { name: "Confirm", exact: true });
  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "false");
  const first = onConfirm.mock.calls[0]?.[1];
  expect(first).toMatch(/^[0-9a-f-]{36}$/);

  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "false");
  expect(onConfirm.mock.calls[1]?.[1]).toBe(first);

  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "false");
  const afterRejection = onConfirm.mock.calls[2]?.[1];
  expect(afterRejection).not.toBe(first);

  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "false");
  const afterSuccess = onConfirm.mock.calls[3]?.[1];
  expect(afterSuccess).not.toBe(afterRejection);
  await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();

  void NiceModal.show(Example);
  await userEvent.click(action);
  await expect.element(action).toHaveAttribute("aria-busy", "false");
  expect(onConfirm.mock.calls[4]?.[1]).not.toBe(afterSuccess);
});

it("does not let a retired pending confirmation acknowledge or close a new Provider's dialog", async () => {
  const pending = Promise.withResolvers<void>();
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  const Example = NiceModal.create(() => (
    <ConfirmDialog
      title="Confirm operation"
      tone="neutral"
      confirmLabel="Confirm"
      onAcknowledged={acknowledged}
      onConfirm={async (acknowledge) => {
        await pending.promise;
        acknowledge({ rowId: "one" });
      }}
    />
  ));
  const i18n = createI18n();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <NiceModal.Provider key="first" />
    </I18nextProvider>,
  );
  const firstShown = NiceModal.show(Example);
  const retired = vi.fn<(value: unknown) => void>();
  void firstShown.then(retired);
  await userEvent.click(page.getByRole("button", { name: "Confirm", exact: true }));
  await expect
    .element(page.getByRole("button", { name: "Confirm", exact: true }))
    .toHaveAttribute("aria-busy", "true");
  await screen.rerender(
    <I18nextProvider i18n={i18n}>
      <NiceModal.Provider key="second" />
    </I18nextProvider>,
  );
  const showing = NiceModal.show(Example);
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await expect.poll(() => retired).toHaveBeenCalledWith(undefined);
  expect(showing).not.toBe(firstShown);
  pending.resolve();
  await pending.promise;
  await expect
    .element(page.getByRole("button", { name: "Confirm", exact: true }))
    .toHaveAttribute("aria-busy", "false");
  expect(acknowledged).not.toHaveBeenCalled();
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Confirm", exact: true })).toBeEnabled();
});
