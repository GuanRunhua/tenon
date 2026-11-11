import NiceModal from "@ebay/nice-modal-react";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TableActionsContext } from "#/components/tenon/tenon-table/hooks/use-table-actions-context.ts";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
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

let screen: Awaited<ReturnType<typeof render>> | undefined;
afterEach(async () => {
  await screen?.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("groups configured and custom primitive items in first appearance order and keeps submenu keyboard navigation", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  screen = await render(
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
  );
  const trigger = page.getByRole("button", { name: "Actions for One", exact: true });
  await expect.element(trigger).toHaveAccessibleName("Actions for One");
  await expect.element(trigger).toHaveAttribute("data-row-action-id", "one");
  await userEvent.click(trigger);
  const menu = page.getByRole("menu");
  await expect.element(menu).toBeVisible();
  expect(
    menu
      .getByRole("menuitem")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Rename", "Details", "Delete", "More"]);
  expect(menu.getByRole("separator").elements()).toHaveLength(1);
  await expect
    .element(page.getByRole("menuitem", { name: "Delete", exact: true }))
    .toHaveAttribute("data-variant", "destructive");
  page.getByRole("menuitem", { name: "More", exact: true }).element().focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByRole("menuitem", { name: "Nested", exact: true })).toBeVisible();
  expect(consoleError).not.toHaveBeenCalled();
});
it("renders no empty trigger", async () => {
  screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <RowActionsMenu rowId="one" label="One" items={[]} />
    </I18nextProvider>,
  );
  expect(screen.container.childElementCount).toBe(0);
  await expect.element(page.getByRole("button")).not.toBeInTheDocument();
});

it("returns focus to the row trigger after a custom primitive opens a dialog", async () => {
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
  screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <NiceModal.Provider>
        <Row />
      </NiceModal.Provider>
    </I18nextProvider>,
  );
  const trigger = page.getByRole("button", { name: "Actions for One", exact: true });
  await userEvent.click(trigger);
  await userEvent.click(page.getByRole("menuitem", { name: "Custom action", exact: true }));
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect.element(cancel).toHaveFocus();
  await userEvent.click(cancel);
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

it("shows pending state only on its own trigger and restores it after an unconfirmed write", async () => {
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
  screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <Rows />
    </I18nextProvider>,
  );
  const pending = Promise.withResolvers<void>();
  const running = actions?.run("one", () => pending.promise, { success: "Saved" });
  const first = page.getByRole("button", { name: "Actions for One", exact: true });
  const second = page.getByRole("button", { name: "Actions for Two", exact: true });
  await expect.element(first).toHaveAttribute("aria-busy", "true");
  await expect.element(second).toHaveAttribute("aria-busy", "false");
  await expect.element(second).toBeEnabled();
  pending.reject(new TenonCommunicationException("network"));
  await running;
  await expect.element(first).toHaveAttribute("aria-busy", "false");
  await expect.element(first).toBeEnabled();
});
