import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TableTools } from "#/components/tenon/tenon-table/components/table-tools/table-tools.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { useTableSettings } from "#/components/tenon/tenon-table/hooks/use-table-settings.ts";
import type { TenonTableSettings } from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import { getColumnLabels } from "#/components/tenon/tenon-table/utils/column-labels.util.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TableSettings tests: the real gear and its settings popover, or
// the compact toolbar's Columns sheet, over a real settings owner (stored or controlled), opened
// once mounted.

type SettingsRow = { id: string; name: string; email: string; status: string };
export type SettingsColumns = readonly ColumnDef<typeof TENON_TABLE_FEATURES, SettingsRow>[];
export const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, SettingsRow>();
export const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", enableHiding: false, size: 280 }),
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

// Real ambient account, settings owner, primitives and Motion config exercise the live popover.
export async function mountSettings({
  controlled = false,
  initial = null,
  isCapped = false,
  isPhone = false,
}: {
  controlled?: boolean;
  initial?: TenonTableSettings | null;
  isCapped?: boolean;
  isPhone?: boolean;
} = {}) {
  const changed = vi.fn<(next: TenonTableSettings | null) => void>();
  let current: ReturnType<typeof useTableSettings> | undefined;
  let updateColumns = (_next: SettingsColumns) => {};
  let lock = (_locked: boolean) => {};
  function View() {
    const [columns, setColumns] = useState<SettingsColumns>(COLUMNS);
    const [value, setValue] = useState(initial);
    const [locked, setLocked] = useState(false);
    const fullscreenRef = useRef<HTMLButtonElement>(null);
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
      lock = setLocked;
    }, [settings]);
    return (
      <TableTools
        labels={getColumnLabels(columns)}
        settings={settings}
        isColumnPreferenceLocked={locked}
        isPinCapped={isCapped}
        isCardLayout={false}
        isPhone={isPhone}
        isFetching={false}
        onRefresh={() => {}}
        isFullscreen={false}
        onFullscreenChange={() => {}}
        fullscreenRef={fullscreenRef}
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
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
      </MotionConfig>
    </I18nextProvider>,
  );
  await openColumns(isPhone);
  return {
    changed,
    updateColumns: (next: SettingsColumns) => updateColumns(next),
    lock: (locked: boolean) => lock(locked),
    result: () => {
      if (!current) {
        throw new Error("Expected settings owner");
      }
      return current;
    },
  };
}

export const gear = page.getByRole("button", { name: "Table settings", exact: true });
export const columnsButton = page.getByRole("button", { name: "Columns", exact: true });
// The desktop popover takes the gear's name; the compact sheet is named Columns.
export const popover = page.getByRole("dialog", { name: /^(Table settings|Columns)$/ });
// The gear opens the popover; a compact toolbar opens the Columns sheet from its own button.
export async function openColumns(isPhone = false) {
  await userEvent.click(isPhone ? columnsButton : gear);
  await expect.element(popover).toBeVisible();
}
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// A column's visibility checkbox, named by its column.
export function columnCheckbox(name: string) {
  return popover.getByRole("checkbox", { name, exact: true });
}
// Rows of a section, in their rendered order; rows carry no role of their own.
export function sectionIds(section: "start" | "center" | "end") {
  return [...document.querySelectorAll(`[data-column-section="${section}"] [data-column-id]`)].map(
    (row) => row.getAttribute("data-column-id"),
  );
}
export async function waitForClosed() {
  await expect.element(popover).not.toBeInTheDocument();
}
