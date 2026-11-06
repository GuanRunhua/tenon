import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import type { TenonTableSettings, TenonTableSettingsProp } from "../types/tenon-table.types.ts";
import { reconcileTableSettings } from "../utils/table-settings.util.ts";
import { useTableSettings } from "./use-table-settings.ts";

const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, { id: string }>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("id", { header: "Identifier" }),
  HELPER.display({ id: "actions", meta: { defaultPin: "end" } }),
]);

beforeEach(async () => {
  // The hook reads the desktop breakpoint; the old matchMedia stub matched it.
  await page.viewport(1280, 800);
  localStorage.clear();
  vi.restoreAllMocks();
});

// The real Router context supplies account identity; production gets no fixture-only account prop.
async function renderSettings(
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
  const screen = await render(<RouterProvider router={router} />);
  await expect.poll(() => current).toBeDefined();
  const result = () => {
    if (!current) {
      throw new Error("Expected mounted settings");
    }
    return current;
  };
  return { result, unmount: async () => screen.unmount() };
}

it("keeps memory settings only for the mount", async () => {
  const first = await renderSettings();
  first.result().update({ ...first.result().value, hidden: ["id"] });
  await expect.poll(() => first.result().value.hidden).toStrictEqual(["id"]);
  await first.unmount();
  const second = await renderSettings();
  expect(second.result().value.hidden).toStrictEqual([]);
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
  const { result } = await renderSettings({ persistenceKey: "draft", onChange });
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
  result().save(draft);
  await expect.poll(() => result().density).toBe("comfortable");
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
  result().update({ ...result().value, hidden: [] }, ["id"]);
  await expect.poll(() => result().raw?.resized).toStrictEqual(["absent", "id"]);
  expect(result().raw?.grow).toStrictEqual({ absent: 3, id: 2, actions: 0 });
  expect(result().value.enableColumnResizing).toBe(false);
});

it("validates Save before any controlled commit and never touches storage", async () => {
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const { result } = await renderSettings({ value: { grow: { id: 0 } }, onChange });
  expect(() => result().save({ ...result().value, grow: { id: -1 } })).toThrow(/Too small/);
  expect(onChange).not.toHaveBeenCalled();
  result().save({ ...result().value, density: "compact" });
  await expect.poll(() => result().density).toBe("compact");
  expect(onChange).toHaveBeenCalledOnce();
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
  const absent = await renderSettings(
    { persistenceKey: "legacy" },
    "account",
    COLUMNS.filter((column) => column.id === "actions"),
  );
  absent.result().save({ ...absent.result().value, density: "compact" });
  await expect.poll(() => absent.result().density).toBe("compact");
  expect(absent.result().raw?.sizes?.id).toBe(300);
  expect(absent.result().raw?.resized).toStrictEqual([]);
  await absent.unmount();
  const { result: returned } = await renderSettings({ persistenceKey: "legacy" });
  expect(returned().value.sizes.id).toBe(300);
  expect(returned().value.resized).toStrictEqual(["id"]);
  expect(returned().density).toBe("compact");
});

it("retains absent resize intent through edits, storage and a complete draft Reset", async () => {
  const first = await renderSettings({ persistenceKey: "sizes" });
  const { result } = first;
  result().update({ ...result().value, sizes: { id: 200, actions: 200 } }, [
    "id",
    "temporarily-absent",
  ]);
  // Each edit merges with the committed settings, so the next one waits for this commit.
  await expect.poll(() => result().raw?.resized).toStrictEqual(["id", "temporarily-absent"]);
  result().update({ ...result().value, hidden: ["id"] });
  await expect.poll(() => result().value.hidden).toStrictEqual(["id"]);
  result().save({ ...result().value, density: "compact" });
  await expect.poll(() => result().density).toBe("compact");
  expect(result().raw?.resized).toStrictEqual(["id", "temporarily-absent"]);
  await first.unmount();
  const { result: reopened } = await renderSettings({ persistenceKey: "sizes" });
  expect(reopened().raw?.resized).toStrictEqual(["id", "temporarily-absent"]);
  reopened().save(reconcileTableSettings(reopened().defaults, null));
  await expect.poll(() => reopened().density).toBe("standard");
  expect(reopened().value.resized).toStrictEqual([]);
  expect(reopened().raw?.resized).toStrictEqual(["temporarily-absent"]);
});

it("saves density and complete draft defaults through each existing preference owner", async () => {
  const memory = await renderSettings();
  expect(memory.result().density).toBe("standard");
  memory.result().save({ ...memory.result().value, density: "compact" });
  await expect.poll(() => memory.result().density).toBe("compact");
  expect(localStorage.length).toBe(0);
  await memory.unmount();
  const onStoredChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const stored = await renderSettings({ persistenceKey: "density", onChange: onStoredChange });
  stored.result().update({ ...stored.result().value, hidden: ["id"] });
  await expect.poll(() => stored.result().value.hidden).toStrictEqual(["id"]);
  stored.result().save({ ...stored.result().value, density: "comfortable" });
  await expect.poll(() => stored.result().density).toBe("comfortable");
  expect(stored.result().value.hidden).toStrictEqual(["id"]);
  expect(onStoredChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ density: "comfortable", hidden: ["id"] }),
  );
  expect(localStorage.getItem("tenon.table:account:density")).toContain('"density":"comfortable"');
  await stored.unmount();
  const reopened = await renderSettings({ persistenceKey: "density" });
  expect(reopened.result().density).toBe("comfortable");
  reopened.result().save(reconcileTableSettings(reopened.result().defaults, null));
  await expect.poll(() => reopened.result().density).toBe("standard");
  expect(reopened.result().value.hidden).toStrictEqual([]);
  await reopened.unmount();
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onControlledChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const { result: controlled } = await renderSettings({
    value: { order: ["actions", "id"] },
    onChange: onControlledChange,
  });
  controlled().save({ ...controlled().value, density: "compact" });
  await expect.poll(() => controlled().density).toBe("compact");
  expect(onControlledChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      order: ["actions", "id"],
      density: "compact",
    }),
  );
  controlled().save(reconcileTableSettings(controlled().defaults, null));
  await expect.poll(() => controlled().density).toBe("standard");
  expect(controlled().value.order).toStrictEqual(["id", "actions"]);
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it("loads and writes per account/table, notifying the module", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const first = await renderSettings({ persistenceKey: "records", onChange });
  first.result().update({ ...first.result().value, hidden: ["id"] });
  await expect.poll(() => first.result().value.hidden).toStrictEqual(["id"]);
  expect(onChange).toHaveBeenCalledOnce();
  expect(localStorage.getItem("tenon.table:account:records")).toContain('"hidden":["id"]');
  await first.unmount();
  const other = await renderSettings({ persistenceKey: "records" }, "other");
  expect(other.result().value.hidden).toStrictEqual([]);
  await other.unmount();
  const returned = await renderSettings({ persistenceKey: "records" });
  expect(returned.result().value.hidden).toStrictEqual(["id"]);
});

it("never touches storage in controlled mode when saving a draft Reset", async () => {
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const { result } = await renderSettings({ value: { hidden: ["id"] }, onChange });
  expect(result().value.hidden).toStrictEqual(["id"]);
  const defaults = reconcileTableSettings(result().defaults, null);
  result().save(defaults);
  await expect.poll(() => result().value.hidden).toStrictEqual([]);
  expect(onChange).toHaveBeenCalledWith(defaults);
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
  const { result } = await renderSettings({ persistenceKey: "records" });
  result().update({ ...result().value, hidden: ["id"] });
  await expect.poll(() => result().value.hidden).toStrictEqual(["id"]);
});
