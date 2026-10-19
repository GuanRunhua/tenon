// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { toast } from "#/components/ui/toast.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useTableActions } from "./use-table-actions.ts";
import type { TableDialogProps } from "./use-table-actions.ts";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Mount the hook through its production Provider and observe only public state/actions.
async function mountActions() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let current: ReturnType<typeof useTableActions> | undefined;
  let query = { data: { items: [{ id: "one" }] }, isSuccess: true, isPlaceholderData: false };
  function Consumer() {
    const actions = useTableActions({ query });
    useEffect(() => {
      current = actions;
    });
    return (
      <div tabIndex={-1} ref={(element) => actions.registerTable(element)}>
        <button type="button" data-row-action-id="one">
          Actions
        </button>
      </div>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <NiceModal.Provider>
          <Consumer />
        </NiceModal.Provider>
      </I18nextProvider>,
    );
  await act(async () => render());
  return {
    container,
    actions: () => {
      if (!current) {
        throw new Error("Expected actions");
      }
      return current;
    },
    update: async (value: typeof query) => {
      query = value;
      await act(async () => render());
    },
  };
}

it("keeps actions stable and guards a pending write until success, then flashes and returns focus", async () => {
  const fixture = await mountActions();
  const original = fixture.actions();
  await fixture.update({ data: { items: [] }, isSuccess: false, isPlaceholderData: true });
  expect(fixture.actions()).toBe(original);
  const success = vi.spyOn(message, "success");
  const pending = Promise.withResolvers<void>();
  const write = vi.fn<() => Promise<void>>(() => pending.promise);
  let running: Promise<void> | undefined;
  await act(async () => {
    running = original.run("one", write, { success: "Saved One" });
  });
  expect(original.store.getState().busyRowId).toBe("one");
  await original.run("one", write, { success: "Saved One" });
  expect(write).toHaveBeenCalledOnce();
  await act(async () => {
    pending.resolve();
    await running;
  });
  expect(original.store.getState().busyRowId).toBeUndefined();
  expect(success).toHaveBeenCalledWith("Saved One");
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(fixture.container.querySelector("button")),
  );
  await vi.waitFor(() => expect(original.store.getState().flashRowId).toBe("one"));
});

it("injects dialog acknowledgement and restores a vanished trigger to the table", async () => {
  const fixture = await mountActions();
  let injected: TableDialogProps<{ title: string }> | undefined;
  const Example = NiceModal.create((props: TableDialogProps<{ title: string }>) => {
    injected = props;
    return <div>{props.title}</div>;
  });
  const trigger = fixture.container.querySelector("button");
  trigger?.focus();
  await act(async () => {
    void fixture.actions().open(Example, { title: "Edit One" });
  });
  expect(injected?.title).toBe("Edit One");
  expect(injected?.onAcknowledged).toBe(fixture.actions().onAcknowledged);
  expect(injected?.returnFocus?.()).toBe(trigger);
  trigger?.remove();
  const replacement = document.createElement("button");
  replacement.dataset.rowActionId = "one";
  fixture.container.firstElementChild?.append(replacement);
  expect(injected?.returnFocus?.()).toBe(replacement);
  replacement.remove();
  expect(injected?.returnFocus?.()).toBe(fixture.container.firstElementChild);
});

it("gives a route-level opener the same acknowledgement and captured focus and returns its outcome", async () => {
  const fixture = await mountActions();
  const outcome = { reason: "closed", result: "saved" } as const;
  const opener = vi.fn<(props: TableDialogProps<{ title: string }>) => Promise<typeof outcome>>(
    async () => outcome,
  );
  const trigger = fixture.container.querySelector("button");
  trigger?.focus();
  const opened = fixture.actions().openWith(opener, { title: "Edit One" });
  expect(opener).toHaveBeenCalledOnce();
  const passed = opener.mock.calls[0]?.[0];
  expect(passed?.title).toBe("Edit One");
  expect(passed?.onAcknowledged).toBe(fixture.actions().onAcknowledged);
  // Focus captured at the call survives a focus move into the popup.
  document.body.focus();
  expect(passed?.returnFocus?.()).toBe(trigger);
  expect(await opened).toBe(outcome);
});

it("restores the table when Query commits row removal after the owned focus frame", async () => {
  const fixture = await mountActions();
  const trigger = fixture.container.querySelector("button");
  fixture.actions().returnFocus("one");
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  trigger?.remove();
  expect(document.activeElement).toBe(document.body);
  await fixture.update({ data: { items: [] }, isSuccess: true, isPlaceholderData: false });
  await vi.waitFor(() => expect(document.activeElement).toBe(fixture.container.firstElementChild));
});

it("respects focus moved to another control before Query commits a focused row's removal", async () => {
  const fixture = await mountActions();
  const trigger = fixture.container.querySelector("button");
  fixture.actions().returnFocus("one");
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  const other = document.createElement("button");
  other.textContent = "Another action";
  document.body.append(other);
  other.focus();
  trigger?.remove();
  await fixture.update({ data: { items: [] }, isSuccess: true, isPlaceholderData: false });
  await act(
    async () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect(document.activeElement).toBe(other);
});

it("unconfirmed and ordinary failures leave the row usable, use their toast lifetimes and never repeat the request", async () => {
  const fixture = await mountActions();
  const add = vi.spyOn(toast, "add");
  const write = vi
    .fn<() => Promise<void>>()
    .mockRejectedValue(new TenonCommunicationException("network"));
  await act(async () => {
    await fixture.actions().run("one", write, { success: "Saved" });
  });
  expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ type: "error", timeout: 0 }));
  expect(fixture.actions().store.getState().busyRowId).toBeUndefined();
  write.mockRejectedValueOnce(new Error("Local failure"));
  await act(async () => {
    await fixture.actions().run("one", write, { success: "Saved" });
  });
  expect(write).toHaveBeenCalledTimes(2);
  expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ timeout: 8000 }));
  expect(fixture.container.querySelector("button")?.disabled).toBe(false);
});

it("restarts repeated flashes, waits for non-placeholder successful rows and retires timers on unmount", async () => {
  const fixture = await mountActions();
  vi.useFakeTimers();
  try {
    const actions = fixture.actions();
    actions.onAcknowledged({ rowId: "one" });
    await act(async () => vi.advanceTimersByTime(20));
    expect(actions.store.getState().flashRowId).toBe("one");
    actions.onAcknowledged({ rowId: "one" });
    expect(actions.store.getState().flashRowId).toBeUndefined();
    await act(async () => vi.advanceTimersByTime(20));
    expect(actions.store.getState().flashRowId).toBe("one");
    actions.onAcknowledged({ rowId: "two", flashWhenVisible: true });
    await fixture.update({
      data: { items: [{ id: "two" }] },
      isSuccess: true,
      isPlaceholderData: true,
    });
    await act(async () => vi.advanceTimersByTime(20));
    expect(actions.store.getState().flashRowId).toBe("one");
    await fixture.update({
      data: { items: [{ id: "two" }] },
      isSuccess: true,
      isPlaceholderData: false,
    });
    await act(async () => vi.advanceTimersByTime(20));
    expect(actions.store.getState().flashRowId).toBe("two");
    await act(async () => vi.advanceTimersByTime(1200));
    expect(actions.store.getState().flashRowId).toBeUndefined();
    actions.onAcknowledged({ rowId: "one" });
    await act(async () => root?.unmount());
    root = undefined;
    await vi.runAllTimersAsync();
    expect(actions.store.getState().flashRowId).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps cancelled writes quiet and clears their pending row", async () => {
  const fixture = await mountActions();
  const add = vi.spyOn(toast, "add");
  await act(async () =>
    fixture
      .actions()
      .run("one", () => Promise.reject(new TenonCommunicationException("cancelled")), {
        success: "Saved",
      }),
  );
  expect(add).not.toHaveBeenCalled();
  expect(fixture.actions().store.getState().busyRowId).toBeUndefined();
});

it("flashes a deferred acknowledgement immediately when the current successful row is already visible", async () => {
  const fixture = await mountActions();
  fixture.actions().onAcknowledged({ rowId: "one", flashWhenVisible: true });
  await vi.waitFor(() => expect(fixture.actions().store.getState().flashRowId).toBe("one"));
});

it.each(["success", "failure"] as const)(
  "retires presentation when a pending write ends after owner unmount (%s)",
  async (outcome) => {
    const fixture = await mountActions();
    const actions = fixture.actions();
    const add = vi.spyOn(toast, "add");
    const success = vi.spyOn(message, "success");
    const pending = Promise.withResolvers<void>();
    let running: Promise<void> | undefined;
    await act(async () => {
      running = actions.run("one", () => pending.promise, { success: "Saved" });
    });
    await act(async () => root?.unmount());
    root = undefined;
    await act(async () => {
      if (outcome === "success") {
        pending.resolve();
      } else {
        pending.reject(new TenonCommunicationException("network"));
      }
      await running;
    });
    expect(add).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(actions.store.getState()).toStrictEqual({ flashRowId: undefined, busyRowId: undefined });
  },
);
