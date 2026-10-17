// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { ConfirmDialog } from "./confirm-dialog.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it.each(["neutral", "destructive"] as const)(
  "focuses Cancel, blocks pending close and keeps a rejected %s confirmation available",
  async (tone) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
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
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root?.render(
        <I18nextProvider i18n={createI18n()}>
          <NiceModal.Provider />
        </I18nextProvider>,
      ),
    );
    const closed = vi.fn<(value: unknown) => void>();
    await act(async () => {
      void NiceModal.show(Example).then(closed);
    });
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(document.activeElement?.textContent).toBe("Cancel");
    const action = document.querySelector<HTMLButtonElement>("[data-slot=alert-dialog-action]");
    expect(action?.classList.contains("bg-destructive/10")).toBe(tone === "destructive");
    expect(action?.classList.contains("bg-primary")).toBe(tone === "neutral");
    await act(async () => action?.click());
    expect(action?.getAttribute("aria-busy")).toBe("true");
    await act(async () =>
      document
        .querySelector("[role=alertdialog]")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
    await act(async () => pending.reject(new TenonCommunicationException("network")));
    expect(document.body.textContent).toContain("Refresh the list to check");
    expect(action?.getAttribute("aria-disabled")).not.toBe("true");
    expect(action?.disabled).toBe(false);
    await act(async () =>
      document.querySelector<HTMLButtonElement>("[data-slot=alert-dialog-cancel]")?.click(),
    );
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(closed).toHaveBeenCalledWith(undefined);
  },
);

it("does not let a retired pending confirmation acknowledge or close a new Provider's dialog", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  let showing: Promise<unknown> | undefined;
  async function renderProvider(key: string) {
    await act(async () =>
      root?.render(
        <I18nextProvider i18n={createI18n()}>
          <NiceModal.Provider key={key} />
        </I18nextProvider>,
      ),
    );
    await act(async () => {
      showing = NiceModal.show(Example);
    });
  }
  await renderProvider("first");
  const firstShown = showing;
  const retired = vi.fn<(value: unknown) => void>();
  void firstShown?.then(retired);
  await act(async () =>
    document.querySelector<HTMLButtonElement>("[data-slot=alert-dialog-action]")?.click(),
  );
  await renderProvider("second");
  expect(retired).toHaveBeenCalledWith(undefined);
  expect(showing).not.toBe(firstShown);
  await act(async () => pending.resolve());
  expect(acknowledged).not.toHaveBeenCalled();
  expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  expect(
    document.querySelector<HTMLButtonElement>("[data-slot=alert-dialog-action]")?.disabled,
  ).toBe(false);
});
