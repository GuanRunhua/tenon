import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { centre, stopTouchEmulation, touch } from "#test/pointer.ts";
import {
  cleanupCard,
  COLUMN_HELPER,
  dragHandle,
  ENUM_OPTIONS,
  mountCard,
  resizeHandle,
  scrollport,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

import type { TenonTableSettings } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(async () => {
  await stopTouchEmulation();
  cleanupCard();
});

// Rendered `col` widths are the effect of the table's size variables; no locator reaches them.
function colWidths() {
  return Array.from(table().querySelectorAll("colgroup col"), (col) =>
    Math.round(col.getBoundingClientRect().width),
  );
}
function valueNow(name: string) {
  return Number(resizeHandle(name).element().getAttribute("aria-valuenow"));
}
async function press(name: string, keys: string) {
  resizeHandle(name).element().focus();
  await userEvent.keyboard(keys);
}
const titleHandle = resizeHandle("Record title");
const firstRecord = page.getByText("First record", { exact: true });

it("renders native widths, persists resize only on release and supports keyboard/reset", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  // Narrower than the columns, so no surplus width grows them.
  await mountCard({ width: 300, settings: { persistenceKey: "records", onChange } });
  await expect.element(firstRecord).toBeVisible();
  expect(table().querySelectorAll("th[data-spacer]")).toHaveLength(0);
  await press("Record title", "{ArrowRight}");
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "208");
  await press("Record title", "{Shift>}{ArrowLeft}{/Shift}");
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "176");
  onChange.mockClear();
  await dragHandle(titleHandle, 32, {
    beforeRelease: async () => {
      await expect.poll(() => colWidths()[0]).toBe(208);
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  expect(onChange).toHaveBeenCalledOnce();
  await userEvent.dblClick(titleHandle);
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "200");
});

it("keeps the last resize handle's hit area inside the table, so fitting columns need no scrolling", async () => {
  // Wider than the columns: they grow to fill the card and nothing is left to scroll to.
  await mountCard({ width: 900 });
  await expect.element(firstRecord).toBeVisible();
  await expect.element(resizeHandle("Status")).toBeVisible();
  expect(table().getBoundingClientRect().width).toBe(scrollport().clientWidth);
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
});

it("gives every resize handle a 44px touch target at a 14px root, the last one inside the table", async () => {
  document.documentElement.style.fontSize = "14px";
  onTestFinished(() => {
    document.documentElement.style.fontSize = "";
  });
  await mountCard({ width: 900 });
  await expect.element(firstRecord).toBeVisible();
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const title = titleHandle.element();
  const status = resizeHandle("Status").element();
  const { x, y } = centre(title);
  expect(document.elementFromPoint(x - 21, y)).toBe(title);
  expect(document.elementFromPoint(x + 21, y)).toBe(title);
  // The last handle's target starts at the table's edge and reaches 44px into the table.
  const edge = status.getBoundingClientRect().right;
  expect(document.elementFromPoint(edge - 43, y)).toBe(status);
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
});

it("uses rendered grown widths for native drag and keyboard without saving unrelated surplus", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({ width: 800, settings: { persistenceKey: "grown-records", onChange } });
  await expect.element(firstRecord).toBeVisible();
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "428");
  expect(colWidths()).toStrictEqual([428, 372]);
  expect(onChange).not.toHaveBeenCalled();
  await dragHandle(titleHandle, 32, {
    beforeRelease: async () => {
      await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "460");
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "460");
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 460, status: 144 });
  expect(onChange.mock.calls[0]?.[0]?.resized).toStrictEqual(["title"]);
  await press("Record title", "{ArrowLeft}");
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "452");
  onChange.mockClear();
  // A drag that returns to its start before release changes nothing.
  await dragHandle(titleHandle, 16, { release: 0 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "452");
  expect(onChange).not.toHaveBeenCalled();
  // A release far left of the press clamps to the minimum width.
  await dragHandle(titleHandle, 0, { release: -252 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "200");
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  await userEvent.dblClick(titleHandle);
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "428");
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 200, status: 144 });
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual([]);
});

it("resizes a grown group once while honoring per-column flags and bounds", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({
    width: 600,
    settings: { persistenceKey: "grouped-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "identity",
        header: "Identity",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("title", { header: "Record title", maxSize: 500 }),
          COLUMN_HELPER.accessor("status", {
            header: "Status",
            enableResizing: false,
            meta: { grow: false, valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  const handle = resizeHandle("Identity");
  await expect.element(handle).toHaveAttribute("aria-valuenow", "600");
  await expect.element(resizeHandle("Status")).not.toBeInTheDocument();
  // The permanent divider marker is presentation other code styles; no locator reaches it.
  expect(table().querySelector('th:last-child [data-column-divider="fixed"]')).not.toBeNull();
  await dragHandle(handle, 32, {
    beforeRelease: async () => {
      await expect.element(handle).toHaveAttribute("aria-valuenow", "632");
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 488, status: 144 });
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  await press("Identity", "{Shift>}{ArrowRight}{/Shift}");
  await expect.element(handle).toHaveAttribute("aria-valuenow", "644");
  onChange.mockClear();
  await press("Identity", "{ArrowRight}");
  expect(onChange).not.toHaveBeenCalled();
  await expect.element(handle).toHaveAttribute("aria-valuenow", "644");
  await userEvent.dblClick(handle);
  await expect.element(handle).toHaveAttribute("aria-valuenow", "600");
  expect(onChange).toHaveBeenCalledOnce();
});

it("does not save native rounding from a stationary press on fractional grown widths", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({
    width: 801,
    settings: { persistenceKey: "fractional-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title", meta: { grow: 2 } }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  expect(valueNow("Record title")).toBeCloseTo(504.6666667);
  await dragHandle(titleHandle, 0);
  expect(onChange).not.toHaveBeenCalled();
  expect(valueNow("Record title")).toBeCloseTo(504.6666667);
  await dragHandle(titleHandle, 16, { release: 0 });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes?.title).toBeCloseTo(504.6666667);
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  onChange.mockClear();
  await dragHandle(titleHandle, 16, { release: 0 });
  expect(onChange).not.toHaveBeenCalled();
  expect(valueNow("Record title")).toBeCloseTo(504.6666667);
});

it("uses native touch move/cancel and keeps sort separate from the resize gesture", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    width: 800,
    settings: { persistenceKey: "touch-records", onChange },
  });
  await expect.element(firstRecord).toBeVisible();
  const start = centre(titleHandle);
  await touch("touchStart", start);
  await touch("touchMove", { x: start.x + 16, y: start.y });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "444");
  expect(onChange).not.toHaveBeenCalled();
  await touch("touchCancel");
  await expect.poll(() => onChange.mock.calls.length).toBe(1);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 444, status: 144 });
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("keeps retained real cells memoized during a live native resize", async () => {
  const cell = vi.fn<() => string>(() => "Rendered record");
  // `grow: false` keeps the column at its own width instead of growing into the surplus.
  await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Title", cell, meta: { grow: false } }),
    ]),
    toolbar: false,
  });
  await expect.element(page.getByText("Rendered record", { exact: true })).toBeVisible();
  const renders = cell.mock.calls.length;
  const handle = resizeHandle("Title");
  const before = valueNow("Title");
  await dragHandle(handle, 32, {
    beforeRelease: async () => {
      await expect.poll(() => valueNow("Title")).toBe(before + 32);
      expect(cell).toHaveBeenCalledTimes(renders);
    },
  });
});

it("caps phone pins from the actual scrollport observer, restores wide pins and persists only the completed native width gesture", async () => {
  // The old stub answered every media query with no match: a phone with motion allowed.
  await page.viewport(414, 896);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  try {
    const saved: TenonTableSettings = {
      sizes: { title: 240, status: 200 },
      order: ["title", "status"],
      pinning: { start: ["title"], end: ["status"] },
    };
    const bytes = JSON.stringify(saved);
    const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
    const fixture = await mountCard({ width: 900, settings: { value: saved, onChange } });
    await expect.element(firstRecord).toBeVisible();
    function positions() {
      return [...table().querySelectorAll<HTMLElement>("tbody tr:first-child td")]
        .filter((cell) => !cell.hasAttribute("data-spacer"))
        .map((cell) => getComputedStyle(cell).position);
    }
    expect(positions()).toStrictEqual(["sticky", "sticky"]);
    await fixture.setWidth(300);
    await expect.poll(positions).toStrictEqual(["static", "sticky"]);
    expect(table().style.getPropertyValue("--col-1-size")).toBe("200px");
    // The pins keep definition order, so the rendered tracks follow the saved sizes.
    expect(colWidths()).toStrictEqual([240, 200]);
    await fixture.setWidth(180);
    await expect.poll(positions).toStrictEqual(["static", "static"]);
    await fixture.setWidth(900);
    await expect.poll(positions).toStrictEqual(["sticky", "sticky"]);
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(saved)).toBe(bytes);
    await dragHandle(titleHandle, 32, {
      beforeRelease: async () => {
        await fixture.setWidth(300);
        await expect.poll(positions).toStrictEqual(["static", "sticky"]);
        expect(onChange).not.toHaveBeenCalled();
      },
    });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 272, status: 200 });
    expect(onChange.mock.calls[0]?.[0]?.pinning).toStrictEqual(saved.pinning);
    expect(onChange.mock.calls[0]?.[0]?.order).toStrictEqual(saved.order);
    expect(JSON.stringify(saved)).toBe(bytes);
    expect(fixture.request).toHaveBeenCalledOnce();
  } finally {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
  }
});
