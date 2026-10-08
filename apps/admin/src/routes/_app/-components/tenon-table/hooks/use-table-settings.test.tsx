// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type {
  TenonTableSettings,
  TenonTableSettingsProp,
} from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";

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
async function mount(settings?: TenonTableSettingsProp, accountId = "account") {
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
    const table = useTableSettings(COLUMNS, source);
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

it("commits density through each existing preference owner and preserves it on column Reset", async () => {
  const memory = await mount();
  expect(memory().density).toBe("standard");
  await act(async () => memory().setDensity("compact"));
  expect(memory().density).toBe("compact");
  expect(localStorage.length).toBe(0);
  await act(async () => root?.unmount());
  root = undefined;
  const onStoredChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const stored = await mount({ persistenceKey: "density", onChange: onStoredChange });
  await act(async () => stored().update({ ...stored().value, hidden: ["id"] }));
  await act(async () => stored().setDensity("comfortable"));
  expect(stored().value.hidden).toStrictEqual(["id"]);
  expect(onStoredChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ density: "comfortable", hidden: ["id"] }),
  );
  expect(localStorage.getItem("tenon.table:account:density")).toContain('"density":"comfortable"');
  await act(async () => root?.unmount());
  root = undefined;
  const reopened = await mount({ persistenceKey: "density" });
  expect(reopened().density).toBe("comfortable");
  await act(async () => reopened().reset());
  expect(reopened().raw).toStrictEqual({ density: "comfortable" });
  await act(async () => root?.unmount());
  root = undefined;
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onControlledChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const controlled = await mount({
    value: { order: ["actions", "id"] },
    onChange: onControlledChange,
  });
  await act(async () => controlled().setDensity("compact"));
  expect(controlled().density).toBe("compact");
  expect(onControlledChange).toHaveBeenLastCalledWith({
    order: ["actions", "id"],
    density: "compact",
  });
  await act(async () => controlled().reset());
  expect(controlled().raw).toStrictEqual({ density: "compact" });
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
it("never touches storage in controlled mode and resets through null", async () => {
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const result = await mount({ value: { hidden: ["id"] }, onChange });
  expect(result().value.hidden).toStrictEqual(["id"]);
  await act(async () => result().reset());
  expect(onChange).toHaveBeenCalledWith(null);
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
