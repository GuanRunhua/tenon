import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CellContext } from "@tanstack/react-table";
import { MotionConfig } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { DataTable } from "#/components/tenon/tenon-table/components/data-table/data-table.tsx";
import { TableTools } from "#/components/tenon/tenon-table/components/table-tools/table-tools.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { useTableSettings } from "#/components/tenon/tenon-table/hooks/use-table-settings.ts";
import type { TenonTableSettings } from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import { getColumnLabels } from "#/components/tenon/tenon-table/utils/column-labels.util.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split DataTable preference tests: one real settings owner (controlled
// or stored), the actual gear menu with its Columns popover and DataTable inside a row Form, and a
// switch that locks column preferences while an editor is temporarily revealed.

type Row = { id: string; name: string; budget: number; note: string };
type NativeTable = CellContext<typeof TENON_TABLE_FEATURES, Row>["table"];
export const MODES = ["controlled", "stored"] as const;
type Mode = (typeof MODES)[number];
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();
const ROWS: Row[] = [{ id: "a", name: "Entry", budget: 7, note: "Visible note" }];
export const BASELINE: TenonTableSettings = {
  order: ["name", "budget", "note", "absent"],
  hidden: ["budget", "absent"],
  pinning: { start: ["absent"], end: ["budget"] },
  sizes: { name: 200, budget: 160, note: 180, absent: 123 },
  density: "standard",
};
const FORM_DEFAULTS: { budget: number | null } = { budget: 7 };
export const STORAGE_KEY = "tenon.table:visibility-account:visibility-q33";
const REVEALED_IDS = ["budget", "permission-excluded"];
const i18n = createI18n();
let nativeTable: NativeTable | undefined;
let controls:
  | {
      owner: ReturnType<typeof useTableSettings>;
      setEditing: (editing: boolean) => void;
      replaceControlled: (value: TenonTableSettings) => void;
      refresh: () => void;
    }
  | undefined;
let generation = 0;

// Capture the real table through its existing cell context, not a fixture-only product prop.
function CaptureTable({ table }: { table: NativeTable }) {
  useEffect(() => {
    nativeTable = table;
  }, [table]);
  return null;
}

// The old matchMedia stub matched every query, including the desktop one.
export async function setUpPreferences() {
  await page.viewport(1280, 800);
  localStorage.clear();
}
export function tearDownPreferences() {
  controls = undefined;
  nativeTable = undefined;
  localStorage.clear();
}

// Router identity, settings persistence, native table engine and Form members are all real owners.
export async function mountPreferences(
  mode: Mode,
  seed = true,
  sortFields: readonly string[] = [],
) {
  nativeTable = undefined;
  controls = undefined;
  generation = 0;
  if (mode === "stored" && seed) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...BASELINE, version: 2, savedAt: Date.now() }),
    );
  }
  const changed = vi.fn<(next: TenonTableSettings | null) => void>();
  function View() {
    const [editing, setEditing] = useState(false);
    const [saved, setSaved] = useState<TenonTableSettings>(BASELINE);
    const [read, setRead] = useState(0);
    const fullscreenRef = useRef<HTMLButtonElement>(null);
    const form = useTenonForm({ defaultValues: FORM_DEFAULTS, onSubmit: () => {} });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    const columns = useMemo(
      () =>
        HELPER.columns([
          HELPER.accessor("name", {
            header: "Name",
            enableHiding: false,
            size: 200,
            cell: ({ table, row }) => (
              <>
                <CaptureTable table={table} />
                {row.original.name}
              </>
            ),
          }),
          HELPER.accessor("budget", {
            header: "Budget",
            size: 160,
            meta: { defaultHidden: true },
            cell: ({ row }) =>
              editing ? (
                <TenonFormNumberInput name="budget" label="Budget editor" />
              ) : (
                row.original.budget
              ),
          }),
          // Note takes the leftover width, so Name resizes from its own 200px.
          HELPER.accessor("note", { header: "Note", size: 180, meta: { fill: true } }),
        ]),
      [editing, TenonFormNumberInput],
    );
    const owner = useTableSettings(
      columns,
      mode === "controlled"
        ? {
            value: saved,
            onChange: (next) => {
              changed(next);
              setSaved(next ?? BASELINE);
            },
          }
        : { persistenceKey: "visibility-q33", onChange: changed },
    );
    useEffect(() => {
      controls = {
        owner,
        setEditing,
        replaceControlled: setSaved,
        refresh: () => setRead((value) => value + 1),
      };
    }, [owner]);
    return (
      <section>
        <TableTools
          labels={getColumnLabels(columns)}
          settings={owner}
          isColumnPreferenceLocked={editing}
          isPinCapped={false}
          isCardLayout={false}
          isPhone={false}
          isFetching={false}
          onRefresh={() => {}}
          isFullscreen={false}
          onFullscreenChange={() => {}}
          fullscreenRef={fullscreenRef}
        />
        <TenonForm form={form} layout="vertical">
          <DataTable
            items={ROWS.map((row) => ({ ...row, name: `${row.name} read ${read}` }))}
            columns={columns}
            sortFields={sortFields}
            sort={undefined}
            defaultSort="name"
            onSortChange={() => {}}
            page={1}
            pageSize={20}
            total={ROWS.length}
            isFetching={false}
            isPending={false}
            isPaused={false}
            empty={null}
            settings={owner}
            label="Preference ownership"
            temporarilyVisibleColumnIds={editing ? REVEALED_IDS : undefined}
            isColumnPreferenceLocked={editing}
          />
        </TenonForm>
      </section>
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({
      beforeLoad: () => ({ me: { id: "visibility-account" } }),
      component: View,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <MotionConfig reducedMotion="always">
        <RouterProvider router={router} />
      </MotionConfig>
    </I18nextProvider>,
  );
  await expect.poll(() => controls !== undefined && nativeTable !== undefined).toBe(true);
  return { changed, screen };
}

export function current() {
  if (!controls || !nativeTable) {
    throw new Error("Real settings/table capture missing");
  }
  return { ...controls, table: nativeTable };
}
export function column(id: string) {
  const value = current().table.getColumn(id);
  if (!value) {
    throw new Error(`Native column ${id} missing`);
  }
  return value;
}

export const gear = page.getByRole("button", { name: "Table settings", exact: true });
export const resizeHandle = page.getByRole("separator", { name: /Name/ });
export const budgetEditor = page.getByRole("textbox", { name: "Budget editor" });
export const columnsPopover = page.getByRole("dialog", { name: "Table settings", exact: true });
export const budgetCheckbox = columnsPopover.getByRole("checkbox", { name: /Budget/ });

// The gear opens the settings popover.
export async function openColumns() {
  await userEvent.click(gear);
  await expect.element(columnsPopover).toBeVisible();
}

// Each switch waits for what it renders: the revealed Budget editor, or its absence.
export async function setEditing(value: boolean) {
  current().setEditing(value);
  if (value) {
    await expect.element(budgetEditor).toBeInTheDocument();
  } else {
    await expect.element(budgetEditor).not.toBeInTheDocument();
  }
}
// A new read of the same rows, rendered as the next read number in the first cell.
export async function refreshRows() {
  generation += 1;
  current().refresh();
  await expect.element(page.getByText(`Entry read ${generation}`)).toBeVisible();
}
export async function waitForColumnsClosed() {
  await expect.element(columnsPopover).not.toBeInTheDocument();
}
