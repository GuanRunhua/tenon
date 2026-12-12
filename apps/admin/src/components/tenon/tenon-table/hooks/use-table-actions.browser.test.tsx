import NiceModal from "@ebay/nice-modal-react";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Toaster, toast } from "#/components/ui/toast.tsx";
import { TOAST_LONG_TIMEOUT, TOAST_TIMEOUT } from "#/lib/constants/toast.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useTableActions } from "./use-table-actions.tsx";
import type { TableDialogProps } from "./use-table-actions.tsx";

const i18n = createI18n();
type Query = Parameters<typeof useTableActions>[0]["query"];
// Which row trigger the table currently renders; a new key is a replacement element.
type Trigger = "original" | "replacement" | "none";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const trigger = page.getByRole("button", { name: "Actions" });
const other = page.getByRole("button", { name: "Another action" });

// Mount the hook through its production Provider and observe only public state/actions.
async function mountActions() {
  let current: ReturnType<typeof useTableActions> | undefined;
  let query: Query = {
    data: { items: [{ id: "one" }] },
    isSuccess: true,
    isPlaceholderData: false,
  };
  let shown: Trigger = "original";
  function Consumer(props: { query: Query; trigger: Trigger }) {
    const actions = useTableActions({ query: props.query });
    useEffect(() => {
      current = actions;
    });
    return (
      <>
        <div tabIndex={-1} data-testid="table" ref={(element) => actions.registerTable(element)}>
          {props.trigger !== "none" && (
            <button key={props.trigger} type="button" data-row-action-id="one">
              Actions
            </button>
          )}
        </div>
        <button type="button">Another action</button>
      </>
    );
  }
  const view = () => (
    <I18nextProvider i18n={i18n}>
      <NiceModal.Provider>
        <Consumer query={query} trigger={shown} />
      </NiceModal.Provider>
    </I18nextProvider>
  );
  const screen = await render(view());
  return {
    screen,
    table: () => screen.getByTestId("table").element(),
    actions: () => {
      if (!current) {
        throw new Error("Expected actions");
      }
      return current;
    },
    // A Query commit replaces the table's data, its rendered row triggers, or both.
    update: async (next: { query?: Query; trigger?: Trigger }) => {
      query = next.query ?? query;
      shown = next.trigger ?? shown;
      await screen.rerender(view());
    },
  };
}

it("keeps actions stable and guards a pending write until success, then flashes and returns focus", async () => {
  const fixture = await mountActions();
  const original = fixture.actions();
  await fixture.update({
    query: { data: { items: [] }, isSuccess: false, isPlaceholderData: true },
  });
  expect(fixture.actions()).toBe(original);
  const success = vi.spyOn(message, "success");
  const pending = Promise.withResolvers<void>();
  const write = vi.fn<() => Promise<void>>(() => pending.promise);
  const running = original.run("one", write, { success: "Saved One" });
  expect(original.store.getState().busyRowId).toBe("one");
  await original.run("one", write, { success: "Saved One" });
  expect(write).toHaveBeenCalledOnce();
  pending.resolve();
  await running;
  expect(original.store.getState().busyRowId).toBeUndefined();
  expect(success).toHaveBeenCalledWith("Saved One");
  await expect.element(trigger).toHaveFocus();
  await expect.poll(() => original.store.getState().flashRowId).toBe("one");
});

it("injects dialog acknowledgement and restores a vanished trigger to the table", async () => {
  const fixture = await mountActions();
  let injected: TableDialogProps<{ title: string }> | undefined;
  const Example = NiceModal.create((props: TableDialogProps<{ title: string }>) => {
    injected = props;
    return <div>{props.title}</div>;
  });
  const opening = trigger.element();
  // The opener's control holds focus when the dialog is requested.
  opening.focus();
  void fixture.actions().open(Example, { title: "Edit One" });
  await expect.element(page.getByText("Edit One")).toBeVisible();
  expect(injected?.title).toBe("Edit One");
  expect(injected?.onAcknowledged).toBe(fixture.actions().onAcknowledged);
  expect(injected?.returnFocus?.()).toBe(opening);
  await fixture.update({ trigger: "replacement" });
  const replacement = trigger.element();
  expect(replacement).not.toBe(opening);
  expect(injected?.returnFocus?.()).toBe(replacement);
  await fixture.update({ trigger: "none" });
  expect(injected?.returnFocus?.()).toBe(fixture.table());
});

it("gives a route-level opener the same acknowledgement and captured focus and returns its outcome", async () => {
  const fixture = await mountActions();
  const outcome = { reason: "closed", result: "saved" } as const;
  const opener = vi.fn<(props: TableDialogProps<{ title: string }>) => Promise<typeof outcome>>(
    async () => outcome,
  );
  const opening = trigger.element();
  opening.focus();
  const opened = fixture.actions().openWith(opener, { title: "Edit One" });
  expect(opener).toHaveBeenCalledOnce();
  const passed = opener.mock.calls[0]?.[0];
  expect(passed?.title).toBe("Edit One");
  expect(passed?.onAcknowledged).toBe(fixture.actions().onAcknowledged);
  // Focus captured at the call survives a focus move into the popup.
  other.element().focus();
  expect(passed?.returnFocus?.()).toBe(opening);
  expect(await opened).toBe(outcome);
});

it("restores the table when Query commits row removal after the owned focus frame", async () => {
  const fixture = await mountActions();
  fixture.actions().returnFocus("one");
  await expect.element(trigger).toHaveFocus();
  // The row leaves the DOM before Query's state reaches the hook.
  await fixture.update({ trigger: "none" });
  expect(document.activeElement).toBe(document.body);
  await fixture.update({
    query: { data: { items: [] }, isSuccess: true, isPlaceholderData: false },
  });
  await expect.poll(() => document.activeElement).toBe(fixture.table());
});

it("respects focus moved to another control before Query commits a focused row's removal", async () => {
  const fixture = await mountActions();
  fixture.actions().returnFocus("one");
  await expect.element(trigger).toHaveFocus();
  await userEvent.click(other);
  await expect.element(other).toHaveFocus();
  await fixture.update({
    trigger: "none",
    query: { data: { items: [] }, isSuccess: true, isPlaceholderData: false },
  });
  // Focus restoration runs in the next frame; two frames cover it.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await expect.element(other).toHaveFocus();
});

it("leaves focus in a popup that is still open when the focus frame runs", async () => {
  const fixture = await mountActions();
  await render(
    <Popover open>
      <PopoverTrigger>Popup opener</PopoverTrigger>
      <PopoverContent>
        <button type="button">Inside popup</button>
      </PopoverContent>
    </Popover>,
  );
  const inside = page.getByRole("button", { name: "Inside popup", exact: true });
  await userEvent.click(inside);
  await expect.element(inside).toHaveFocus();
  fixture.actions().returnFocus("one");
  // Focus restoration runs in the next frame; two frames cover it.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await expect.element(inside).toHaveFocus();
  expect(document.activeElement).not.toBe(trigger.element());
});

it("retries an unconfirmed toast with its action key and starts each new run with another key", async () => {
  const fixture = await mountActions();
  await render(
    <I18nextProvider i18n={i18n}>
      <Toaster />
    </I18nextProvider>,
  );
  const write = vi
    .fn<(key: string) => Promise<void>>()
    .mockRejectedValueOnce(new TenonCommunicationException("network"))
    .mockResolvedValue(undefined);
  await fixture.actions().run("one", write, { success: "Saved" });
  const key = write.mock.calls[0]?.[0];
  expect(key).toMatch(/^[0-9a-f-]{36}$/);
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  const toastElement = retry.element().closest('[data-slot="toast"]');
  if (!toastElement) {
    throw new Error("Expected a recovery toast");
  }
  const pending = Promise.withResolvers<void>();
  const otherRun = fixture.actions().run("two", () => pending.promise, { success: "Saved Two" });
  await userEvent.click(retry);
  // One real input round trip lets a blocked click's toast-close state commit before the negative.
  await userEvent.hover(document.body);
  expect(write).toHaveBeenCalledOnce();
  expect(toastElement.hasAttribute("data-ending-style")).toBe(false);
  pending.resolve();
  await otherRun;
  await userEvent.click(retry);
  await expect.poll(() => write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[1]?.[0]).toBe(key);
  await expect.poll(() => fixture.actions().store.getState().busyRowId).toBeUndefined();
  await fixture.actions().run("one", write, { success: "Saved" });
  expect(write.mock.calls[2]?.[0]).not.toBe(key);
});

it("closes an unconfirmed toast when its list unmounts and leaves other toasts open", async () => {
  const fixture = await mountActions();
  await render(
    <I18nextProvider i18n={i18n}>
      <Toaster />
    </I18nextProvider>,
  );
  const unrelated = toast.add({ title: "Unrelated notice", timeout: 0 });
  onTestFinished(() => toast.close(unrelated));
  await fixture
    .actions()
    .run("one", () => Promise.reject(new TenonCommunicationException("network")), {
      success: "Saved",
    });
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect.element(retry).toBeVisible();
  const listToast = retry.element().closest('[data-slot="toast"]');
  if (!listToast) {
    throw new Error("Expected a recovery toast");
  }
  await fixture.screen.unmount();
  await expect.poll(() => listToast.isConnected).toBe(false);
  await expect.element(page.getByText("Unrelated notice", { exact: true })).toBeVisible();
});

it("unconfirmed and ordinary failures leave the row usable, use their toast lifetimes and never repeat the request", async () => {
  const fixture = await mountActions();
  const add = vi.spyOn(toast, "add");
  const write = vi
    .fn<() => Promise<void>>()
    .mockRejectedValue(new TenonCommunicationException("network"));
  await fixture.actions().run("one", write, { success: "Saved" });
  expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ type: "error", timeout: 0 }));
  expect(fixture.actions().store.getState().busyRowId).toBeUndefined();
  write.mockRejectedValueOnce(new Error("Local failure"));
  await fixture.actions().run("one", write, { success: "Saved" });
  expect(write).toHaveBeenCalledTimes(2);
  expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ timeout: TOAST_LONG_TIMEOUT }));
  await expect.element(trigger).toBeEnabled();
});

it("restarts repeated flashes, waits for non-placeholder successful rows and retires timers on unmount", async () => {
  const fixture = await mountActions();
  // The flash starts in an animation frame and ends on a timer; the clock owns both.
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  const actions = fixture.actions();
  actions.onAcknowledged({ rowId: "one" });
  await vi.advanceTimersByTimeAsync(20);
  expect(actions.store.getState().flashRowId).toBe("one");
  actions.onAcknowledged({ rowId: "one" });
  expect(actions.store.getState().flashRowId).toBeUndefined();
  await vi.advanceTimersByTimeAsync(20);
  expect(actions.store.getState().flashRowId).toBe("one");
  actions.onAcknowledged({ rowId: "two", flashWhenVisible: true });
  await fixture.update({
    query: { data: { items: [{ id: "two" }] }, isSuccess: true, isPlaceholderData: true },
  });
  await vi.advanceTimersByTimeAsync(20);
  expect(actions.store.getState().flashRowId).toBe("one");
  await fixture.update({
    query: { data: { items: [{ id: "two" }] }, isSuccess: true, isPlaceholderData: false },
  });
  await vi.advanceTimersByTimeAsync(20);
  expect(actions.store.getState().flashRowId).toBe("two");
  await vi.advanceTimersByTimeAsync(1200);
  expect(actions.store.getState().flashRowId).toBeUndefined();
  actions.onAcknowledged({ rowId: "one" });
  await fixture.screen.unmount();
  await vi.runAllTimersAsync();
  expect(actions.store.getState().flashRowId).toBeUndefined();
});

it("keeps cancelled writes quiet and clears their pending row", async () => {
  const fixture = await mountActions();
  const add = vi.spyOn(toast, "add");
  await fixture
    .actions()
    .run("one", () => Promise.reject(new TenonCommunicationException("cancelled")), {
      success: "Saved",
    });
  expect(add).not.toHaveBeenCalled();
  expect(fixture.actions().store.getState().busyRowId).toBeUndefined();
});

it("flashes a deferred acknowledgement immediately when the current successful row is already visible", async () => {
  const fixture = await mountActions();
  fixture.actions().onAcknowledged({ rowId: "one", flashWhenVisible: true });
  await expect.poll(() => fixture.actions().store.getState().flashRowId).toBe("one");
});

it.each(["success", "failure"] as const)(
  "retires presentation when a pending write ends after owner unmount (%s)",
  async (outcome) => {
    const fixture = await mountActions();
    const actions = fixture.actions();
    const add = vi.spyOn(toast, "add");
    const success = vi.spyOn(message, "success");
    const pending = Promise.withResolvers<void>();
    const running = actions.run("one", () => pending.promise, { success: "Saved" });
    await fixture.screen.unmount();
    if (outcome === "success") {
      pending.resolve();
    } else {
      pending.reject(new TenonCommunicationException("network"));
    }
    await running;
    expect(add).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(actions.store.getState()).toStrictEqual({ flashRowId: undefined, busyRowId: undefined });
  },
);

// The row as the list shows it again once an undo's invalidation has refetched it.
const RESTORED: { query: Query; trigger: Trigger } = {
  query: { data: { items: [{ id: "one" }] }, isSuccess: true, isPlaceholderData: false },
  trigger: "original",
};

// The Undo toast shows in the bottom-right Toaster; the hook's other tests read only its calls.
async function renderUndoToast(
  write: (key: string) => Promise<void>,
  name: string | LocalizedText = "One",
) {
  const fixture = await mountActions();
  await render(
    <I18nextProvider i18n={i18n}>
      <Toaster />
    </I18nextProvider>,
  );
  await fixture.update({
    query: { data: { items: [] }, isSuccess: true, isPlaceholderData: false },
    trigger: "none",
  });
  const flashTransitions: string[] = [];
  let previousFlashId = fixture.actions().store.getState().flashRowId;
  const unsubscribeFlash = fixture.actions().store.subscribe(() => {
    const nextFlashId = fixture.actions().store.getState().flashRowId;
    if (nextFlashId !== undefined && nextFlashId !== previousFlashId) {
      flashTransitions.push(nextFlashId);
    }
    previousFlashId = nextFlashId;
  });
  onTestFinished(unsubscribeFlash);
  fixture.actions().onAcknowledged({
    rowId: "one",
    message: "Deleted One",
    undo: { write, success: "Restored One", name },
  });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect.element(undo).toBeVisible();
  const toastElement = undo.element().closest<HTMLElement>('[data-slot="toast"]');
  if (!toastElement) {
    throw new Error("Expected an Undo toast");
  }
  // The bar's duration is the timeout Base UI timed; no bar means no timer.
  const countdown = () =>
    toastElement
      .querySelector<HTMLElement>('[data-slot="toast-countdown"]')
      ?.style.getPropertyValue("--toast-timeout");
  const barPlayState = () =>
    toastElement.querySelector('[data-slot="toast-countdown"]')?.getAnimations()[0]?.playState;
  return { fixture, undo, toastElement, countdown, barPlayState, flashTransitions };
}

it("offers Undo bottom-right instead of the message, runs it once while busy, then confirms and flashes the row", async () => {
  const success = vi.spyOn(message, "success");
  const pending = Promise.withResolvers<void>();
  const write = vi.fn<(key: string) => Promise<void>>(() => pending.promise);
  onTestFinished(() => pending.resolve());
  const { fixture, undo, toastElement, countdown, flashTransitions } = await renderUndoToast(write);
  // Confirm the delete flash ran (recorded from before onAcknowledged) and wait for it to finish
  // before undo, so any later flash belongs to undo.
  await expect.poll(() => flashTransitions).toStrictEqual(["one"]);
  await expect.poll(() => fixture.actions().store.getState().flashRowId).toBeUndefined();
  expect(success).not.toHaveBeenCalled();
  expect(toastElement.textContent).toContain("Deleted One");
  expect(countdown()).toBe(`${TOAST_LONG_TIMEOUT}ms`);
  await userEvent.click(undo);
  await expect.element(undo).toHaveAttribute("aria-busy", "true");
  expect(countdown()).toBeUndefined();
  await userEvent.click(undo, { force: true });
  await userEvent.hover(document.body);
  expect(write).toHaveBeenCalledOnce();
  expect(write.mock.calls[0]?.[0]).toMatch(/^[0-9a-f-]{36}$/);
  await fixture.update(RESTORED);
  pending.resolve();
  await expect.element(page.getByText("Restored One", { exact: true })).toBeVisible();
  expect(undo.query()).toBeNull();
  expect(countdown()).toBe(`${TOAST_TIMEOUT}ms`);
  expect(success).not.toHaveBeenCalled();
  await expect.poll(() => flashTransitions).toStrictEqual(["one", "one"]);
  await expect.element(trigger).toHaveFocus();
});

it("retries an unconfirmed undo with its key and ends a rejection in the same toast without a button", async () => {
  const write = vi
    .fn<(key: string) => Promise<void>>()
    .mockRejectedValueOnce(new TenonCommunicationException("network"))
    .mockRejectedValueOnce(new Error("Local failure"));
  const { fixture, undo, toastElement, countdown, flashTransitions } = await renderUndoToast(write);
  // Confirm the delete flash ran (recorded from before onAcknowledged) and wait for it to finish
  // before undo, so any later flash belongs to undo.
  await expect.poll(() => flashTransitions).toStrictEqual(["one"]);
  await expect.poll(() => fixture.actions().store.getState().flashRowId).toBeUndefined();
  await userEvent.click(undo);
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect.element(retry).toBeVisible();
  expect(toastElement.dataset.tone).toBe("error");
  expect(countdown()).toBeUndefined();
  // The title names the action and the record above the reason.
  await expect
    .element(page.getByText("Couldn't confirm undo of One", { exact: true }))
    .toBeVisible();
  await userEvent.click(retry);
  await expect.element(page.getByText("Couldn't undo One", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Something went wrong. Please try again.")).toBeVisible();
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[1]?.[0]).toBe(write.mock.calls[0]?.[0]);
  expect(toastElement.isConnected).toBe(true);
  expect(retry.query()).toBeNull();
  expect(countdown()).toBe(`${TOAST_LONG_TIMEOUT}ms`);
  // A rejected undo leaves no flash waiting for the row.
  await fixture.update(RESTORED);
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(fixture.actions().store.getState().flashRowId).toBeUndefined();
});

it("names a locale map in a failed undo's title in the active language while the toast stays open", async () => {
  const write = vi
    .fn<(key: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error("Local failure"));
  const { undo } = await renderUndoToast(write, { en: "One", "zh-CN": "壹" });
  await userEvent.click(undo);
  await expect.element(page.getByText("Couldn't undo One", { exact: true })).toBeVisible();
  onTestFinished(async () => {
    await i18n.changeLanguage("en");
  });
  await i18n.changeLanguage("zh-CN");
  await expect.element(page.getByText("无法撤销 壹", { exact: true })).toBeVisible();
});

it("replaces an unconfirmed undo's error when its retry succeeds", async () => {
  const write = vi
    .fn<(key: string) => Promise<void>>()
    .mockRejectedValueOnce(new TenonCommunicationException("network"))
    .mockResolvedValueOnce();
  const { undo, toastElement } = await renderUndoToast(write);
  await userEvent.click(undo);
  await userEvent.click(page.getByRole("button", { name: "Try again", exact: true }));
  await expect.element(page.getByText("Restored One", { exact: true })).toBeVisible();
  expect(toastElement.dataset.tone).toBe("success");
  expect(toastElement.textContent).toBe("Restored One");
});

it("closes the Undo toast with its list", async () => {
  const { fixture, toastElement } = await renderUndoToast(vi.fn<(key: string) => Promise<void>>());
  await fixture.screen.unmount();
  await expect.poll(() => toastElement.isConnected).toBe(false);
});

// An answer removes the focused Undo button. Base UI must see focus leave the toast, or the toast
// stays expanded with its bar paused while its timer runs on.
async function undoByKeyboard() {
  const pending = Promise.withResolvers<void>();
  onTestFinished(() => pending.resolve());
  const rendered = await renderUndoToast(() => pending.promise);
  await userEvent.keyboard("{F6}");
  await expect.poll(() => document.activeElement?.getAttribute("data-slot")).toBe("toast-viewport");
  await userEvent.keyboard("{Tab}");
  await expect.poll(() => document.activeElement).toBe(rendered.toastElement);
  await userEvent.keyboard("{Tab}");
  await expect.element(rendered.undo).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(rendered.undo).toHaveAttribute("aria-busy", "true");
  return { ...rendered, pending };
}

it("collapses the toast and runs its bar after a keyboard Undo succeeds", async () => {
  const { fixture, toastElement, barPlayState, pending } = await undoByKeyboard();
  await fixture.update(RESTORED);
  pending.resolve();
  await expect.element(page.getByText("Restored One", { exact: true })).toBeVisible();
  await expect.element(trigger).toHaveFocus();
  await expect.poll(() => toastElement.hasAttribute("data-expanded")).toBe(false);
  expect(barPlayState()).toBe("running");
});

it("collapses the toast and runs its bar after a keyboard Undo is rejected", async () => {
  const { fixture, toastElement, barPlayState, pending } = await undoByKeyboard();
  pending.reject(new Error("Local failure"));
  await expect.element(page.getByText("Couldn't undo One", { exact: true })).toBeVisible();
  await expect.element(fixture.screen.getByTestId("table")).toHaveFocus();
  await expect.poll(() => toastElement.hasAttribute("data-expanded")).toBe(false);
  expect(barPlayState()).toBe("running");
});

it("leaves focus in another toast when an Undo answers", async () => {
  const pending = Promise.withResolvers<void>();
  onTestFinished(() => pending.resolve());
  const { fixture, undo } = await renderUndoToast(() => pending.promise);
  await userEvent.click(undo);
  await expect.element(undo).toHaveAttribute("aria-busy", "true");
  const unrelated = toast.add({
    title: "Unrelated notice",
    timeout: 0,
    actionProps: { children: "Open notice" },
  });
  onTestFinished(() => toast.close(unrelated));
  const notice = page.getByRole("button", { name: "Open notice", exact: true });
  await expect.element(notice).toBeVisible();
  notice.element().focus();
  await fixture.update(RESTORED);
  pending.resolve();
  await expect.element(page.getByText("Restored One", { exact: true })).toBeVisible();
  // The answer commits, then the focus frame would run.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  await expect.element(notice).toHaveFocus();
});

it("keeps the bar and the timer paused while the pointer stays on the toast after Undo", async () => {
  const pending = Promise.withResolvers<void>();
  onTestFinished(() => pending.resolve());
  const { fixture, undo, toastElement, barPlayState } = await renderUndoToast(
    () => pending.promise,
  );
  await userEvent.click(undo);
  await expect.element(undo).toHaveAttribute("aria-busy", "true");
  await fixture.update(RESTORED);
  // Base UI times toasts with setTimeout; a fake clock shows whether that timer runs.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  pending.resolve();
  // The answer commits, then the focus frame runs.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  await vi.advanceTimersByTimeAsync(TOAST_TIMEOUT);
  vi.useRealTimers();
  await expect.element(page.getByText("Restored One", { exact: true })).toBeVisible();
  await expect.element(trigger).toHaveFocus();
  expect(toastElement).not.toHaveAttribute("data-ending-style");
  expect(toastElement).toHaveAttribute("data-expanded");
  expect(barPlayState()).toBe("paused");
  await userEvent.unhover(toastElement);
  await expect.poll(() => toastElement.hasAttribute("data-expanded")).toBe(false);
  expect(barPlayState()).toBe("running");
});
