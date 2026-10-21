// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CellContext } from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { act, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";
import { TableSettings } from "../table-settings/table-settings.tsx";
import { DataTable } from "./data-table.tsx";

type Row = { id: string; name: string; budget: number; note: string };
type NativeTable = CellContext<typeof TENON_TABLE_FEATURES, Row>["table"];
const MODES = ["controlled", "stored"] as const;
type Mode = (typeof MODES)[number];
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();
const ROWS: Row[] = [{ id: "a", name: "Entry", budget: 7, note: "Visible note" }];
const BASELINE: TenonTableSettings = {
  order: ["name", "budget", "note", "absent"],
  hidden: ["budget", "absent"],
  pinning: { start: ["absent"], end: ["budget"] },
  sizes: { name: 200, budget: 160, note: 180, absent: 123 },
  resized: ["absent"],
  grow: { name: 0, budget: 0, note: 0, absent: 2 },
  density: "standard",
  enableColumnResizing: true,
};
const FORM_DEFAULTS: { budget: number | null } = { budget: 7 };
const STORAGE_KEY = "tenon.table:visibility-account:visibility-q33";
const REVEALED_IDS = ["budget", "permission-excluded"];
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let nativeTable: NativeTable | undefined;
let controls:
  | {
      owner: ReturnType<typeof useTableSettings>;
      setEditing: (editing: boolean) => void;
      replaceControlled: (value: TenonTableSettings) => void;
      refresh: () => void;
    }
  | undefined;

// Capture the real table through its existing cell context, not a fixture-only product prop.
function CaptureTable({ table }: { table: NativeTable }) {
  useEffect(() => {
    nativeTable = table;
  }, [table]);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  controls = undefined;
  nativeTable = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Router identity, settings persistence, native table engine and Form members are all real owners.
async function mount(mode: Mode, seed = true) {
  nativeTable = undefined;
  controls = undefined;
  if (mode === "stored" && seed) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...BASELINE, version: 1, savedAt: Date.now() }),
    );
  }
  const changed = vi.fn<(next: TenonTableSettings | null) => void>();
  function View() {
    const [editing, setEditing] = useState(false);
    const [saved, setSaved] = useState<TenonTableSettings>(BASELINE);
    const [generation, setGeneration] = useState(0);
    const form = useTenonForm({ defaultValues: FORM_DEFAULTS, onSubmit: () => {} });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    const columns = useMemo(
      () =>
        HELPER.columns([
          HELPER.accessor("name", {
            header: "Name",
            enableHiding: false,
            size: 200,
            meta: { grow: false },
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
            meta: { defaultHidden: true, grow: false },
            cell: ({ row }) =>
              editing ? (
                <TenonFormNumberInput name="budget" label="Budget editor" />
              ) : (
                row.original.budget
              ),
          }),
          HELPER.accessor("note", { header: "Note", size: 180, meta: { grow: false } }),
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
        refresh: () => setGeneration((value) => value + 1),
      };
    }, [owner]);
    return (
      <section>
        <TableSettings
          columns={columns}
          settings={owner}
          isCapped={false}
          enableColumnResizing
          disabled={editing}
        />
        <TenonForm form={form} layout="vertical">
          <DataTable
            items={ROWS.map((row) => ({ ...row, name: `${row.name} read ${generation}` }))}
            columns={columns}
            sortFields={[]}
            sort={undefined}
            defaultSort="name"
            onSortChange={() => {}}
            page={1}
            pageSize={20}
            total={ROWS.length}
            isFetching={false}
            isPending={false}
            empty={null}
            settings={owner}
            label="Preference ownership"
            temporarilyVisibleColumnIds={editing ? REVEALED_IDS : undefined}
            columnPreferenceChangesDisabled={editing}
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
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="always">
            <RouterProvider router={router} />
          </MotionConfig>
        </LazyMotion>
      </I18nextProvider>,
    ),
  );
  return { changed };
}
function current() {
  if (!controls || !nativeTable) {
    throw new Error("Real settings/table capture missing");
  }
  return { ...controls, table: nativeTable };
}
function column(id: string) {
  const value = current().table.getColumn(id);
  if (!value) {
    throw new Error(`Native column ${id} missing`);
  }
  return value;
}
function button(name: string) {
  const value = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === name || item.textContent === name,
  );
  if (!value) {
    throw new Error(`Actual button ${name} missing`);
  }
  return value;
}
async function click(name: string) {
  await act(async () => button(name).click());
}
async function editing(value: boolean) {
  await act(async () => current().setEditing(value));
}
function resizeHandle() {
  const value = document.querySelector('[data-column-divider="resize"]');
  if (!(value instanceof HTMLElement)) {
    throw new Error("Actual header resize control missing");
  }
  return value;
}
async function closeSettled() {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
}

it.each(MODES)(
  "reveals only an existing authorized editor and freezes every native preference channel (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    const before = structuredClone(current().owner.raw);
    const storedBefore = localStorage.getItem(STORAGE_KEY);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    expect(column("budget").getIsVisible()).toBe(false);
    expect(resizeHandle().getAttribute("aria-label")).toContain("Name");
    await editing(true);
    const node = document.querySelector('input[name="budget"]');
    expect(node).toBeInstanceOf(HTMLInputElement);
    expect(node?.closest("td")).not.toBeNull();
    expect(column("budget").getIsVisible()).toBe(true);
    expect(column("budget").getIsPinned()).toBe("end");
    expect(current().owner.value.hidden).toContain("budget");
    expect(
      current()
        .table.getAllLeafColumns()
        .map(({ id }) => id),
    ).not.toContain("permission-excluded");
    expect(button("Settings").disabled).toBe(true);
    await click("Settings");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector('[data-column-divider="resize"]')).toBeNull();
    await act(async () => {
      const table = current().table;
      table.setColumnOrder(["note", "budget", "name"]);
      table.resetColumnOrder();
      table.setColumnPinning({ start: ["note"], end: [] });
      table.resetColumnPinning();
      table.setColumnVisibility({ name: true, note: false, budget: true });
      table.resetColumnVisibility();
      table.setColumnResizing({
        ...getDefaultColumnResizingState(),
        isResizingColumn: "name",
        columnSizingStart: [["name", 200]],
        startSize: 200,
        deltaOffset: 40,
      });
      table.setColumnSizing((previous) => ({ ...previous, name: 240 }));
      table.resetColumnSizing();
      table.setColumnResizing(getDefaultColumnResizingState());
    });
    await act(async () => current().refresh());
    expect(document.querySelector('input[name="budget"]')).toBe(node);
    expect(current().owner.raw).toStrictEqual(before);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await editing(false);
    expect(column("budget").getIsVisible()).toBe(false);
    expect(current().owner.raw).toStrictEqual(before);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(storedBefore);
    expect(button("Settings").disabled).toBe(false);
    expect(resizeHandle()).toBeInstanceOf(HTMLElement);
  },
);

it.each(MODES)(
  "ordinary header/controller writes still commit original preferences without reveal leakage (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    await editing(true);
    await editing(false);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const handle = resizeHandle();
    await act(async () =>
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
    expect(current().owner.value.sizes.name).toBe(208);
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    await act(async () => current().table.setColumnOrder(["note", "name", "budget"]));
    await act(async () => current().table.setColumnPinning({ start: ["note"], end: ["budget"] }));
    await act(async () =>
      current().table.setColumnVisibility((previous) => ({ ...previous, note: false })),
    );
    expect(fixture.changed).toHaveBeenCalledTimes(4);
    expect(current().owner.value.order).toStrictEqual(["note", "name", "budget"]);
    expect(current().owner.value.pinning).toStrictEqual({ start: ["note"], end: ["budget"] });
    expect(current().owner.value.hidden.toSorted()).toStrictEqual(["budget", "note"]);
    expect(current().owner.raw?.hidden).toContain("absent");
    expect(current().owner.raw?.sizes?.absent).toBe(123);
    expect(current().owner.raw?.grow?.absent).toBe(2);
    expect(write).toHaveBeenCalledTimes(mode === "stored" ? 4 : 0);
    const acknowledged = structuredClone(current().owner.raw);
    await editing(true);
    expect(column("budget").getIsVisible()).toBe(true);
    expect(column("note").getIsVisible()).toBe(false);
    await editing(false);
    expect(current().owner.raw).toStrictEqual(acknowledged);
    expect(column("budget").getIsVisible()).toBe(false);
    expect(fixture.changed).toHaveBeenCalledTimes(4);
  },
);

it.each(MODES)(
  "the actual Settings draft cannot save through an active edit and works after restoration (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    await click("Settings");
    const checkbox = document.querySelector('[data-column-id="budget"] [role="checkbox"]');
    if (!(checkbox instanceof HTMLElement)) {
      throw new Error("Actual Budget Settings checkbox missing");
    }
    await act(async () => checkbox.click());
    expect(button("Save").disabled).toBe(false);
    await editing(true);
    await closeSettled();
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(current().owner.value.hidden).toContain("budget");
    await editing(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await click("Settings");
    const restored = document.querySelector('[data-column-id="budget"] [role="checkbox"]');
    if (!(restored instanceof HTMLElement)) {
      throw new Error("Restored actual Budget Settings checkbox missing");
    }
    expect(restored.getAttribute("aria-checked")).toBe("false");
    await act(async () => restored.click());
    await click("Save");
    await closeSettled();
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    expect(current().owner.value.hidden).not.toContain("budget");
    expect(current().owner.raw?.hidden).toContain("absent");
  },
);

it("reopens stored preferences after edit without saving the temporary reveal", async () => {
  const fixture = await mount("stored");
  const saved = localStorage.getItem(STORAGE_KEY);
  await editing(true);
  await act(async () => root?.unmount());
  root = undefined;
  await mount("stored", false);
  expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  expect(column("budget").getIsVisible()).toBe(false);
  expect(current().owner.value.sizes.name).toBe(200);
  expect(current().owner.value.pinning.end).toStrictEqual(["budget"]);
  expect(fixture.changed).not.toHaveBeenCalled();
});

it("restores the latest controlled preferences after an external value replacement during edit", async () => {
  const fixture = await mount("controlled");
  await editing(true);
  await act(async () =>
    current().replaceControlled({
      ...BASELINE,
      hidden: ["budget", "note", "absent"],
      sizes: { ...BASELINE.sizes, note: 240 },
    }),
  );
  expect(column("budget").getIsVisible()).toBe(true);
  expect(column("note").getIsVisible()).toBe(false);
  expect(current().owner.value.sizes.note).toBe(240);
  await editing(false);
  expect(column("budget").getIsVisible()).toBe(false);
  expect(column("note").getIsVisible()).toBe(false);
  expect(current().owner.value.sizes.note).toBe(240);
  expect(fixture.changed).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

it("keeps the native Settings exit mounted and inert after unlock and rejects its retired Save", async () => {
  const fixture = await mount("controlled");
  await click("Settings");
  const popup = document.querySelector('[role="dialog"]');
  const checkbox = document.querySelector('[data-column-id="budget"] [role="checkbox"]');
  if (!(popup instanceof HTMLElement) || !(checkbox instanceof HTMLElement)) {
    throw new Error("Expected actual Settings popup and Budget checkbox");
  }
  await act(async () => checkbox.click());
  const save = button("Save");
  expect(save.disabled).toBe(false);
  // JSDOM has no CSS animation timeline; only the native popup's exit clock is held.
  const exit = Promise.withResolvers<void>();
  Object.defineProperty(popup, "getAnimations", {
    configurable: true,
    value: () => [{ finished: exit.promise }],
  });
  await editing(true);
  expect(popup.isConnected).toBe(true);
  expect(popup.hasAttribute("inert")).toBe(true);
  expect(popup.hasAttribute("data-closed")).toBe(true);
  await act(async () => save.click());
  expect(fixture.changed).not.toHaveBeenCalled();
  await editing(false);
  expect(popup.isConnected).toBe(true);
  expect(popup.hasAttribute("inert")).toBe(true);
  expect(button("Settings").getAttribute("aria-expanded")).toBe("false");
  await act(async () => save.click());
  expect(fixture.changed).not.toHaveBeenCalled();
  await act(async () => exit.resolve());
  await closeSettled();
  await click("Settings");
  expect(button("Save").disabled).toBe(true);
  expect(
    document
      .querySelector('[data-column-id="budget"] [role="checkbox"]')
      ?.getAttribute("aria-checked"),
  ).toBe("false");
});

// Actual native document listeners must retire the old gesture even when editing ends first.
it.each(MODES)(
  "cancels an active native resize on lock and consumes its late release (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    const before = structuredClone(current().owner.raw);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    await act(async () =>
      resizeHandle().dispatchEvent(
        new MouseEvent("mousedown", { clientX: 200, button: 0, bubbles: true }),
      ),
    );
    await act(async () =>
      document.dispatchEvent(new MouseEvent("mousemove", { clientX: 240, bubbles: true })),
    );
    expect(column("name").getIsResizing()).toBe(true);
    expect(column("name").getSize()).toBe(240);
    expect(fixture.changed).not.toHaveBeenCalled();
    await editing(true);
    expect(column("name").getIsResizing()).toBe(false);
    expect(column("name").getSize()).toBe(200);
    expect(current().owner.raw).toStrictEqual(before);
    await editing(false);
    await act(async () =>
      document.dispatchEvent(new MouseEvent("mousemove", { clientX: 270, bubbles: true })),
    );
    await act(async () =>
      document.dispatchEvent(new MouseEvent("mouseup", { clientX: 280, bubbles: true })),
    );
    expect(column("name").getIsResizing()).toBe(false);
    expect(column("name").getSize()).toBe(200);
    expect(current().owner.raw).toStrictEqual(before);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await act(async () =>
      resizeHandle().dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      ),
    );
    expect(current().owner.value.sizes.name).toBe(208);
    expect(fixture.changed).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(mode === "stored" ? 1 : 0);
  },
);

it("retires an active native touch resize on lock and accepts the next gesture after touchcancel", async () => {
  const fixture = await mount("controlled");
  const before = structuredClone(current().owner.raw);
  // Exercise the installed native touch listeners with the browser-owned touch payload.
  function touch(target: EventTarget, type: string, clientX?: number) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: clientX === undefined ? [] : [{ clientX }] });
    target.dispatchEvent(event);
  }
  await act(async () => touch(resizeHandle(), "touchstart", 200));
  await act(async () => touch(document, "touchmove", 240));
  expect(column("name").getSize()).toBe(240);
  await editing(true);
  await act(async () => touch(document, "touchcancel"));
  expect(column("name").getIsResizing()).toBe(false);
  expect(current().owner.raw).toStrictEqual(before);
  expect(fixture.changed).not.toHaveBeenCalled();
  await editing(false);
  await act(async () =>
    resizeHandle().dispatchEvent(new MouseEvent("mousedown", { clientX: 200, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 232, bubbles: true })),
  );
  expect(current().owner.value.sizes.name).toBe(232);
  expect(column("name").getIsResizing()).toBe(false);
  expect(fixture.changed).toHaveBeenCalledTimes(1);
});
