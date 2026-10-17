// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";
import { useTableSettings } from "../../../hooks/use-table-settings.ts";
import type { TenonTableSettings } from "../../../types/tenon-table.types.ts";
import { useColumnSizing } from "./use-column-sizing.ts";

const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, { name: string; email: string }>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { size: 200 }),
  HELPER.accessor("email", { size: 200 }),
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
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Mount both production hooks under the real account context and controlled settings owner.
async function mount(value: TenonTableSettings, width: number) {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  let current:
    | { settings: ReturnType<typeof useTableSettings>; sizing: ReturnType<typeof useColumnSizing> }
    | undefined;
  function View() {
    const [saved, setSaved] = useState<TenonTableSettings | null>(value);
    const settings = useTableSettings(COLUMNS, {
      value: saved,
      onChange: (next) => {
        onChange(next);
        setSaved(next);
      },
    });
    const sizing = useColumnSizing(settings, width);
    useEffect(() => {
      current = { settings, sizing };
    }, [settings, sizing]);
    return <div />;
  }
  const route = createRootRoute({ beforeLoad: () => ({ me: { id: "account" } }), component: View });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  return {
    onChange,
    result: () => {
      if (!current) {
        throw new Error("Expected mounted column sizing");
      }
      return current;
    },
  };
}

it("uses saved growth and manual intent without persisting viewport surplus", async () => {
  const { result, onChange } = await mount({ sizes: { name: 300 } }, 800);
  expect(result().sizing.sizes).toStrictEqual({ name: 300, email: 500 });
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    result().settings.save({
      ...result().settings.value,
      resized: [],
      grow: { name: 1, email: 3 },
    }),
  );
  expect(result().sizing.sizes).toStrictEqual({ name: 375, email: 425 });
  expect(result().settings.raw?.sizes).toStrictEqual({ name: 300, email: 200 });
  await act(async () => result().sizing.changeSizes((previous) => ({ ...previous, name: 400 })));
  expect(result().sizing.sizes).toStrictEqual({ name: 400, email: 400 });
  expect(result().settings.raw?.resized).toStrictEqual(["name"]);
  expect(result().settings.raw?.grow).toStrictEqual({ name: 1, email: 3 });
  await act(async () => result().sizing.changeSizes(({ name: _name, ...previous }) => previous));
  expect(result().settings.raw?.resized).toStrictEqual([]);
  expect(result().sizing.sizes).toStrictEqual({ name: 300, email: 500 });
});

it("keeps fractional zero-movement native gestures from committing a manual width", async () => {
  const { result, onChange } = await mount(
    { sizes: { name: 300 }, resized: [], grow: { name: 1, email: 3 } },
    801,
  );
  const start = result().sizing.sizes.name;
  if (start === undefined) {
    throw new Error("Expected rendered name width");
  }
  expect(start).toBe(375.25);
  await act(async () =>
    result().sizing.changeResizing({
      ...getDefaultColumnResizingState(),
      isResizingColumn: "name",
      columnSizingStart: [["name", start]],
      startSize: start,
      deltaOffset: 0,
    }),
  );
  await act(async () => result().sizing.changeSizes((previous) => ({ ...previous, name: 375.3 })));
  await act(async () => result().sizing.changeResizing(getDefaultColumnResizingState()));
  expect(onChange).not.toHaveBeenCalled();
  expect(result().settings.value.resized).toStrictEqual([]);
  expect(result().sizing.sizes.name).toBe(start);
});
