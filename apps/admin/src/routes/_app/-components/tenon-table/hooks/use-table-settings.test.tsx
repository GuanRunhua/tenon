// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import type { TenonTableSettings, TenonTableSettingsProp } from "../types/tenon-table.types.ts";
import { reconcileTableSettings } from "../utils/table-settings.util.ts";
import { useTableSettings } from "./use-table-settings.ts";

const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, { id: string }>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("id", { header: "Identifier" }),
  HELPER.display({ id: "actions", meta: { defaultPin: "end" } }),
]);
let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The real Router context supplies account identity; production gets no fixture-only account prop.
async function mount(
  settings?: TenonTableSettingsProp,
  accountId = "account",
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, { id: string }>[] = COLUMNS,
) {
  let current: ReturnType<typeof useTableSettings> | undefined;
  function View() {
    const [value, setValue] = useState<TenonTableSettings | null>(settings?.value ?? null);
    const source =
      settings && "value" in settings
        ? {
            value,
            onChange: (next: TenonTableSettings | null) => {
              settings.onChange?.(next);
              setValue(next);
            },
          }
        : settings;
    const table = useTableSettings(columns, source);
    useEffect(() => {
      current = table;
    }, [table]);
    return <div />;
  }
  const route = createRootRoute({ beforeLoad: () => ({ me: { id: accountId } }), component: View });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  return () => {
    if (!current) {
      throw new Error("Expected mounted settings");
    }
    return current;
  };
}

it("keeps memory settings only for the mount", async () => {
  let result = await mount();
  await act(async () => result().update({ ...result().value, hidden: ["id"] }));
  expect(result().value.hidden).toStrictEqual(["id"]);
  await act(async () => root?.unmount());
  root = undefined;
  result = await mount();
  expect(result().value.hidden).toStrictEqual([]);
});

it("saves the complete draft atomically and preserves temporarily absent preferences", async () => {
  const baseline = {
    order: ["id", "absent", "actions"],
    hidden: ["absent"],
    pinning: { start: ["absent"], end: ["actions"] },
    sizes: { absent: 123, id: 300 },
    resized: ["absent", "id"],
    grow: { absent: 3, id: 0 },
  };
  localStorage.setItem(
    "tenon.table:account:draft",
    JSON.stringify({
      ...baseline,
      version: 1,
      savedAt: Date.now(),
    }),
  );
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const result = await mount({ persistenceKey: "draft", onChange });
  const draft = {
    ...result().value,
    order: ["actions", "id"],
    hidden: ["id"],
    sizes: { id: 280, actions: 200 },
    resized: [],
    grow: { id: 2, actions: 0 },
    density: "comfortable" as const,
    enableColumnResizing: false,
  };
  expect(result().value.sizes.id).toBe(300);
  expect(write).not.toHaveBeenCalled();
  await act(async () => result().save(draft));
  expect(onChange).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
  expect(result().raw).toStrictEqual({
    ...draft,
    order: ["actions", "id", "absent"],
    hidden: ["absent", "id"],
    pinning: { start: ["absent"], end: ["actions"] },
    sizes: { absent: 123, ...draft.sizes },
    resized: ["absent"],
    grow: { absent: 3, ...draft.grow },
  });
  expect(result().value.resized).toStrictEqual([]);
  await act(async () => result().update({ ...result().value, hidden: [] }, ["id"]));
  expect(result().raw?.resized).toStrictEqual(["absent", "id"]);
  expect(result().raw?.grow).toStrictEqual({ absent: 3, id: 2, actions: 0 });
  expect(result().value.enableColumnResizing).toBe(false);
});

it("validates Save before any controlled commit and never touches storage", async () => {
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const result = await mount({ value: { grow: { id: 0 } }, onChange });
  expect(() => result().save({ ...result().value, grow: { id: -1 } })).toThrow(/Too small/);
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => result().save({ ...result().value, density: "compact" }));
  expect(onChange).toHaveBeenCalledOnce();
  expect(result().density).toBe("compact");
  expect(result().value.grow.id).toBe(0);
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it("recovers a returning legacy column's manual width after saving while it was absent", async () => {
  localStorage.setItem(
    "tenon.table:account:legacy",
    JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      sizes: { id: 300, actions: 200 },
    }),
  );
  const absent = await mount(
    { persistenceKey: "legacy" },
    "account",
    COLUMNS.filter((column) => column.id === "actions"),
  );
  await act(async () => absent().save({ ...absent().value, density: "compact" }));
  expect(absent().raw?.sizes?.id).toBe(300);
  expect(absent().raw?.resized).toStrictEqual([]);
  await act(async () => root?.unmount());
  root = undefined;
  const returned = await mount({ persistenceKey: "legacy" });
  expect(returned().value.sizes.id).toBe(300);
  expect(returned().value.resized).toStrictEqual(["id"]);
  expect(returned().density).toBe("compact");
});

it("retains absent resize intent through edits, storage and a complete draft Reset", async () => {
  const result = await mount({ persistenceKey: "sizes" });
  await act(async () =>
    result().update({ ...result().value, sizes: { id: 200, actions: 200 } }, [
      "id",
      "temporarily-absent",
    ]),
  );
  await act(async () => result().update({ ...result().value, hidden: ["id"] }));
  await act(async () => result().save({ ...result().value, density: "compact" }));
  expect(result().raw?.resized).toStrictEqual(["id", "temporarily-absent"]);
  await act(async () => root?.unmount());
  root = undefined;
  const reopened = await mount({ persistenceKey: "sizes" });
  expect(reopened().raw?.resized).toStrictEqual(["id", "temporarily-absent"]);
  await act(async () => reopened().save(reconcileTableSettings(reopened().defaults, null)));
  expect(reopened().density).toBe("standard");
  expect(reopened().value.resized).toStrictEqual([]);
  expect(reopened().raw?.resized).toStrictEqual(["temporarily-absent"]);
});

it("saves density and complete draft defaults through each existing preference owner", async () => {
  const memory = await mount();
  expect(memory().density).toBe("standard");
  await act(async () => memory().save({ ...memory().value, density: "compact" }));
  expect(memory().density).toBe("compact");
  expect(localStorage.length).toBe(0);
  await act(async () => root?.unmount());
  root = undefined;
  const onStoredChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const stored = await mount({ persistenceKey: "density", onChange: onStoredChange });
  await act(async () => stored().update({ ...stored().value, hidden: ["id"] }));
  await act(async () => stored().save({ ...stored().value, density: "comfortable" }));
  expect(stored().value.hidden).toStrictEqual(["id"]);
  expect(onStoredChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ density: "comfortable", hidden: ["id"] }),
  );
  expect(localStorage.getItem("tenon.table:account:density")).toContain('"density":"comfortable"');
  await act(async () => root?.unmount());
  root = undefined;
  const reopened = await mount({ persistenceKey: "density" });
  expect(reopened().density).toBe("comfortable");
  await act(async () => reopened().save(reconcileTableSettings(reopened().defaults, null)));
  expect(reopened().value.hidden).toStrictEqual([]);
  expect(reopened().density).toBe("standard");
  await act(async () => root?.unmount());
  root = undefined;
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onControlledChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const controlled = await mount({
    value: { order: ["actions", "id"] },
    onChange: onControlledChange,
  });
  await act(async () => controlled().save({ ...controlled().value, density: "compact" }));
  expect(controlled().density).toBe("compact");
  expect(onControlledChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      order: ["actions", "id"],
      density: "compact",
    }),
  );
  await act(async () => controlled().save(reconcileTableSettings(controlled().defaults, null)));
  expect(controlled().density).toBe("standard");
  expect(controlled().value.order).toStrictEqual(["id", "actions"]);
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
it("loads and writes per account/table, notifying the module", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const result = await mount({ persistenceKey: "records", onChange });
  await act(async () => result().update({ ...result().value, hidden: ["id"] }));
  expect(onChange).toHaveBeenCalledOnce();
  expect(localStorage.getItem("tenon.table:account:records")).toContain('"hidden":["id"]');
  await act(async () => root?.unmount());
  root = undefined;
  const other = await mount({ persistenceKey: "records" }, "other");
  expect(other().value.hidden).toStrictEqual([]);
  await act(async () => root?.unmount());
  root = undefined;
  expect((await mount({ persistenceKey: "records" }))().value.hidden).toStrictEqual(["id"]);
});
it("never touches storage in controlled mode when saving a draft Reset", async () => {
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const result = await mount({ value: { hidden: ["id"] }, onChange });
  expect(result().value.hidden).toStrictEqual(["id"]);
  const defaults = reconcileTableSettings(result().defaults, null);
  await act(async () => result().save(defaults));
  expect(onChange).toHaveBeenCalledWith(defaults);
  expect(result().value.hidden).toStrictEqual([]);
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
it("falls back to mounted memory when browser storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  const result = await mount({ persistenceKey: "records" });
  await act(async () => result().update({ ...result().value, hidden: ["id"] }));
  expect(result().value.hidden).toStrictEqual(["id"]);
});
