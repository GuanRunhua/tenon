import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { useEffect, useState } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";
import { useTableSettings } from "../../../hooks/use-table-settings.ts";
import type { TenonTableSettings } from "../../../types/tenon-table.types.ts";
import { useColumnSizing } from "./use-column-sizing.ts";

const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, { name: string; email: string }>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { size: 200 }),
  HELPER.accessor("email", { size: 200 }),
]);

// Column settings apply their desktop rules from 768px.
beforeEach(async () => {
  await page.viewport(1280, 800);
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
  await render(<RouterProvider router={router} />);
  await expect.poll(() => current).toBeDefined();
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

it("renders saved sizes at any width and persists only explicit size changes", async () => {
  const { result, onChange } = await mount({ sizes: { name: 300 } }, 800);
  expect(result().sizing.sizes).toStrictEqual({ name: 300, email: 200 });
  expect(onChange).not.toHaveBeenCalled();
  result().sizing.changeSizes((previous) => ({ ...previous, name: 400 }));
  await expect.poll(() => result().sizing.sizes).toStrictEqual({ name: 400, email: 200 });
  expect(result().settings.raw?.sizes).toStrictEqual({ name: 400, email: 200 });
  result().sizing.changeSizes(({ name: _name, ...previous }) => previous);
  await expect.poll(() => result().sizing.sizes).toStrictEqual({ name: 200, email: 200 });
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("keeps fractional zero-movement native gestures from committing a manual width", async () => {
  const { result, onChange } = await mount({ sizes: { name: 375.25 } }, 801);
  const start = result().sizing.sizes.name;
  if (start === undefined) {
    throw new Error("Expected rendered name width");
  }
  expect(start).toBe(375.25);
  result().sizing.changeResizing({
    ...getDefaultColumnResizingState(),
    isResizingColumn: "name",
    columnSizingStart: [["name", start]],
    startSize: start,
    deltaOffset: 0,
  });
  await expect.poll(() => result().sizing.resizing.isResizingColumn).toBe("name");
  result().sizing.changeSizes((previous) => ({ ...previous, name: 375.3 }));
  result().sizing.changeResizing(getDefaultColumnResizingState());
  await expect.poll(() => result().sizing.resizing.isResizingColumn).toBe(false);
  // Ending a gesture commits its width synchronously, so the owner has seen any write by now.
  expect(onChange).not.toHaveBeenCalled();
  expect(result().sizing.sizes.name).toBe(start);
});
