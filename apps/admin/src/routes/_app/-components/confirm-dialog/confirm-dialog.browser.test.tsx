import NiceModal from "@ebay/nice-modal-react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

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
    await render(
      <I18nextProvider i18n={createI18n()}>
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
      .toMatchTextContent("Refresh the list to check");
    await expect.element(action).not.toHaveAttribute("aria-disabled", "true");
    await expect.element(action).toBeEnabled();
    await userEvent.click(cancel);
    await expect.poll(() => closed).toHaveBeenCalledWith(undefined);
  },
);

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
