import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TableSettings } from "#/components/tenon/tenon-table/components/table-settings/table-settings.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { useTableSettings } from "#/components/tenon/tenon-table/hooks/use-table-settings.ts";
import type { TenonTableSettings } from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TableSettings tests: the real settings dialog over a real
// settings owner (stored or controlled), opened once the mount has rendered.

type SettingsRow = { id: string; name: string; email: string; status: string };
export type SettingsColumns = readonly ColumnDef<typeof TENON_TABLE_FEATURES, SettingsRow>[];
export const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, SettingsRow>();
export const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", enableHiding: false, size: 280, meta: { grow: 0.5 } }),
  HELPER.accessor("email", { header: "Email", size: 280 }),
  HELPER.accessor("status", {
    header: "Status",
    enablePinning: false,
    meta: { defaultHidden: true },
  }),
  HELPER.display({
    id: "actions",
    header: () => "Opaque renderer",
    size: 96,
    minSize: 96,
    maxSize: 96,
    enableHiding: false,
    enableResizing: false,
    meta: { label: "Actions", defaultPin: "end" },
  }),
]);

// The old matchMedia stub matched the 640px and 768px breakpoints: a desktop viewport.
export async function setUpSettings(width = 1280) {
  await page.viewport(width, 800);
}

// Real ambient account, settings owner, primitives and strict Motion boundary exercise the saved editor.
export async function mountSettings({
  controlled = false,
  initial = null,
  enableColumnResizing = true,
  isCapped = false,
}: {
  controlled?: boolean;
  initial?: TenonTableSettings | null;
  enableColumnResizing?: boolean;
  isCapped?: boolean;
} = {}) {
  const changed = vi.fn<(next: TenonTableSettings | null) => void>();
  let current: ReturnType<typeof useTableSettings> | undefined;
  let updateColumns = (_next: SettingsColumns) => {};
  function View() {
    const [columns, setColumns] = useState<SettingsColumns>(COLUMNS);
    const [value, setValue] = useState(initial);
    const settings = useTableSettings(
      columns,
      controlled
        ? {
            value,
            onChange: (next) => {
              changed(next);
              setValue(next);
            },
          }
        : { persistenceKey: "settings-dialog", onChange: changed },
    );
    useEffect(() => {
      current = settings;
      updateColumns = setColumns;
    }, [settings]);
    return (
      <TableSettings
        columns={columns}
        settings={settings}
        isCapped={isCapped}
        enableColumnResizing={enableColumnResizing}
      />
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({
      beforeLoad: () => ({ me: { id: "settings-owner" } }),
      component: View,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={createI18n()}>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
        </MotionConfig>
      </LazyMotion>
    </I18nextProvider>,
  );
  await userEvent.click(settingsButton);
  await expect.element(dialog).toBeVisible();
  return {
    changed,
    updateColumns: (next: SettingsColumns) => updateColumns(next),
    result: () => {
      if (!current) {
        throw new Error("Expected settings owner");
      }
      return current;
    },
  };
}

export const settingsButton = page.getByRole("button", { name: "Settings", exact: true });
export const dialog = page.getByRole("dialog");
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// A column's visibility checkbox, named by its column.
export function columnCheckbox(name: string) {
  return dialog.getByRole("checkbox", { name, exact: true });
}
export function field(name: string) {
  return dialog.getByRole("spinbutton", { name, exact: true });
}
// Replace a number field's text with a select-all and keystrokes, as a user retypes it.
export async function enter(name: string, value: string) {
  await userEvent.tripleClick(field(name));
  await userEvent.keyboard(value);
}
// Open a row's actions menu and choose an item; the menu closes before the next step.
export async function selectMenu(column: string, item: string) {
  await userEvent.click(button(`Settings for ${column}`));
  await userEvent.click(page.getByRole("menuitem", { name: item, exact: true }));
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
}
export async function waitForClosed() {
  await expect.element(dialog).not.toBeInTheDocument();
}
