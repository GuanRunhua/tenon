// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { TableActionsContext } from "#/components/tenon/tenon-table/hooks/use-table-actions-context.ts";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "#/components/ui/dropdown-menu.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { TenonCommunicationException } from "@tenon/exceptions";

import { RowActionsMenu } from "./row-actions-menu.tsx";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("groups configured and custom primitive items in first appearance order and keeps submenu keyboard navigation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <RowActionsMenu
          rowId="one"
          label="One"
          items={[
            { key: "rename", label: "Rename", onSelect() {} },
            {
              key: "delete",
              label: "Delete",
              tone: "destructive",
              group: "ungrouped",
              onSelect() {},
            },
            {
              key: "custom",
              render: () => (
                <DropdownMenuItem render={<a href="/details" aria-label="Details" />}>
                  Details
                </DropdownMenuItem>
              ),
            },
            {
              key: "submenu",
              group: "ungrouped",
              render: () => (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem>Nested</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ),
            },
          ]}
        />
      </I18nextProvider>,
    ),
  );
  const trigger = container.querySelector("button");
  expect(trigger?.getAttribute("aria-label")).toBe("Actions for One");
  expect(trigger?.dataset.rowActionId).toBe("one");
  await act(async () => trigger?.click());
  const menu = document.querySelector("[role=menu]");
  expect(
    Array.from(menu?.querySelectorAll("[role=menuitem]") ?? [], (item) => item.textContent),
  ).toStrictEqual(["Rename", "Details", "Delete", "More"]);
  expect(menu?.querySelectorAll("[role=separator]")).toHaveLength(1);
  expect(menu?.querySelector("[data-variant=destructive]")?.textContent).toContain("Delete");
  const submenu = Array.from(menu?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []).find(
    (item) => item.textContent === "More",
  );
  await act(async () => {
    submenu?.focus();
    submenu?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Nested"));
  expect(consoleError).not.toHaveBeenCalled();
});
it("renders no empty trigger", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <RowActionsMenu rowId="one" label="One" items={[]} />
      </I18nextProvider>,
    ),
  );
  expect(container.childElementCount).toBe(0);
});

it("returns focus to the row trigger after a custom primitive opens a dialog", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const Example = NiceModal.create((props: TableDialogProps) => (
    <ConfirmDialog
      {...props}
      title="Custom action"
      tone="neutral"
      confirmLabel="Confirm"
      onConfirm={async () => {}}
    />
  ));
  function Row() {
    const actions = useTableActions({ query: { isSuccess: true, isPlaceholderData: false } });
    return (
      <TableActionsContext.Provider value={actions}>
        <div tabIndex={-1} ref={(element) => actions.registerTable(element)}>
          <RowActionsMenu
            rowId="one"
            label="One"
            items={[
              {
                key: "custom",
                render: () => (
                  <DropdownMenuItem
                    onClick={() => {
                      void actions.open(Example, {});
                    }}
                  >
                    Custom action
                  </DropdownMenuItem>
                ),
              },
            ]}
          />
        </div>
      </TableActionsContext.Provider>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <NiceModal.Provider>
          <Row />
        </NiceModal.Provider>
      </I18nextProvider>,
    ),
  );
  const trigger = container.querySelector<HTMLButtonElement>("[data-row-action-id]");
  await act(async () => trigger?.click());
  const custom = document.querySelector<HTMLElement>("[role=menuitem]");
  await act(async () => {
    custom?.focus();
    custom?.click();
  });
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(document.activeElement?.textContent).toBe("Cancel");
  await act(async () =>
    document.querySelector<HTMLButtonElement>("[data-slot=alert-dialog-cancel]")?.click(),
  );
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("shows pending state only on its own trigger and restores it after an unconfirmed write", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let actions: ReturnType<typeof useTableActions> | undefined;
  function Rows() {
    const current = useTableActions({
      query: { isSuccess: true, isPlaceholderData: false, data: { items: [] } },
    });
    useEffect(() => {
      actions = current;
    });
    return (
      <TableActionsContext.Provider value={current}>
        <RowActionsMenu
          rowId="one"
          label="One"
          items={[{ key: "edit", label: "Edit", onSelect() {} }]}
        />
        <RowActionsMenu
          rowId="two"
          label="Two"
          items={[{ key: "edit", label: "Edit", onSelect() {} }]}
        />
      </TableActionsContext.Provider>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <Rows />
      </I18nextProvider>,
    ),
  );
  const pending = Promise.withResolvers<void>();
  let running: Promise<void> | undefined;
  await act(async () => {
    running = actions?.run("one", () => pending.promise, { success: "Saved" });
  });
  const first = container.querySelector<HTMLButtonElement>('[data-row-action-id="one"]');
  const second = container.querySelector<HTMLButtonElement>('[data-row-action-id="two"]');
  expect(first?.getAttribute("aria-busy")).toBe("true");
  expect(first?.querySelector("svg")?.classList.contains("animate-spin")).toBe(true);
  expect(second?.getAttribute("aria-busy")).toBe("false");
  expect(second?.disabled).toBe(false);
  await act(async () => {
    pending.reject(new TenonCommunicationException("network"));
    await running;
  });
  expect(first?.getAttribute("aria-busy")).toBe("false");
  expect(first?.disabled).toBe(false);
});
