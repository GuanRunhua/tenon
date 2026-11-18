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
// Keyboard resizing holds Alt on the column's header: its sort or filter button, else the cell.
async function press(name: string, keys: string) {
  const cell = resizeHandle(name).element().closest("th");
  (cell?.querySelector("button") ?? cell)?.focus();
  await userEvent.keyboard(`{Alt>}${keys}{/Alt}`);
}
const titleHandle = resizeHandle("Record title");
const firstRecord = page.getByText("First record", { exact: true });

it("renders native widths, persists resize only on release and supports keyboard/reset", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  // Narrower than the columns, so the fill column sits at its own size and the table scrolls.
  await mountCard({ width: 300, settings: { persistenceKey: "records", onChange } });
  await expect.element(firstRecord).toBeVisible();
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
  // Wider than the columns: the fill column takes the rest and nothing is left to scroll to.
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

it("resizes the fill column from its rendered width and other columns without saving the leftover width", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({ width: 800, settings: { persistenceKey: "filled-records", onChange } });
  await expect.element(firstRecord).toBeVisible();
  // Record title, the wider declared data column, takes the leftover width and announces it;
  // Status keeps its own.
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "656");
  expect(colWidths()).toStrictEqual([656, 144]);
  expect(onChange).not.toHaveBeenCalled();
  // Widening Status takes its width from the fill column and saves Status alone.
  await dragHandle(resizeHandle("Status"), 32, {
    beforeRelease: async () => {
      await expect.poll(colWidths).toStrictEqual([624, 176]);
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 200, status: 176 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "624");
  // The keyboard starts from the fill column's rendered 624px, not its 200px size.
  await press("Record title", "{ArrowRight}");
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "632");
  expect(colWidths()).toStrictEqual([632, 176]);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 632, status: 176 });
  onChange.mockClear();
  // A drag that returns to its start before release changes nothing.
  await dragHandle(titleHandle, 16, { release: 0 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "632");
  expect(onChange).not.toHaveBeenCalled();
  // A release far left of the press clamps to the minimum width; the column still shows the rest.
  await dragHandle(titleHandle, 0, { release: -600 });
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 80, status: 176 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "624");
  await userEvent.dblClick(titleHandle);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 200, status: 176 });
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "624");
});

it("starts fill column keyboard resizing from its rendered width", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({ width: 600, settings: { persistenceKey: "fill-keys", onChange } });
  await expect.element(firstRecord).toBeVisible();
  expect(colWidths()).toStrictEqual([456, 144]);
  await press("Record title", "{ArrowRight}");
  await expect.poll(colWidths).toStrictEqual([464, 144]);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 464, status: 144 });
});

it("starts a fill column drag from its rendered width, so the first move widens it and scrolls", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({ width: 600, settings: { persistenceKey: "fill-drag", onChange } });
  await expect.element(firstRecord).toBeVisible();
  expect(colWidths()).toStrictEqual([456, 144]);
  await dragHandle(titleHandle, 40, {
    beforeRelease: async () => {
      await expect.poll(colWidths).toStrictEqual([496, 144]);
      expect(scrollport().scrollWidth).toBe(640);
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 496, status: 144 });
});

it("resizes a group once while honoring per-column flags and bounds", async () => {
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
            meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  const handle = resizeHandle("Identity");
  // The group spans the fill column, so it announces the width it shows.
  await expect.poll(() => valueNow("Identity")).toBeCloseTo(600, 0);
  // The group header spans the fill column, so it sets no width that would fix it.
  expect(colWidths()).toStrictEqual([456, 144]);
  await expect.element(resizeHandle("Status")).not.toBeInTheDocument();
  // The gesture starts from the fill column's rendered width, about 456px under the group header.
  await dragHandle(handle, 32, {
    beforeRelease: async () => {
      await expect.poll(() => valueNow("Identity")).toBeCloseTo(632, 0);
      expect(onChange).not.toHaveBeenCalled();
    },
  });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes?.title).toBeCloseTo(488, 0);
  expect(onChange.mock.lastCall?.[0]?.sizes?.status).toBe(144);
  await press("Identity", "{Shift>}{ArrowRight}{/Shift}");
  await expect.element(handle).toHaveAttribute("aria-valuenow", "644");
  onChange.mockClear();
  await press("Identity", "{ArrowRight}");
  expect(onChange).not.toHaveBeenCalled();
  await expect.element(handle).toHaveAttribute("aria-valuenow", "644");
  await userEvent.dblClick(handle);
  await expect.poll(() => valueNow("Identity")).toBeCloseTo(600, 0);
  expect(onChange).toHaveBeenCalledOnce();
});

it("does not save native rounding from a stationary press on a fractional width", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  await mountCard({
    width: 801,
    settings: { value: { sizes: { title: 504.6666667 } }, onChange },
  });
  await expect.element(firstRecord).toBeVisible();
  // The fill column shows 657px over its fractional size.
  expect(valueNow("Record title")).toBeCloseTo(657, 0);
  await dragHandle(titleHandle, 0);
  expect(onChange).not.toHaveBeenCalled();
  expect(valueNow("Record title")).toBeCloseTo(657, 0);
  await dragHandle(titleHandle, 16, { release: 0 });
  expect(onChange).not.toHaveBeenCalled();
  expect(valueNow("Record title")).toBeCloseTo(657, 0);
});

it("uses native touch move/cancel and keeps sort separate from the resize gesture", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    width: 600,
    settings: { persistenceKey: "touch-records", onChange },
  });
  await expect.element(firstRecord).toBeVisible();
  const start = centre(titleHandle);
  await touch("touchStart", start);
  await touch("touchMove", { x: start.x + 16, y: start.y });
  // The fill column's touch gesture starts from its rendered 456px.
  await expect.element(titleHandle).toHaveAttribute("aria-valuenow", "472");
  expect(onChange).not.toHaveBeenCalled();
  await touch("touchCancel");
  await expect.poll(() => onChange.mock.calls.length).toBe(1);
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 472, status: 144 });
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("keeps retained real cells memoized during a live native resize", async () => {
  const cell = vi.fn<() => string>(() => "Rendered record");
  await mountCard({
    width: 400,
    columns: COLUMN_HELPER.columns([COLUMN_HELPER.accessor("title", { header: "Title", cell })]),
    toolbar: false,
  });
  await expect.element(page.getByText("Rendered record", { exact: true })).toBeVisible();
  const renders = cell.mock.calls.length;
  const handle = resizeHandle("Title");
  // The only column fills the 400px scrollport, and its gesture starts from that width.
  const before = colWidths()[0] ?? 0;
  await dragHandle(handle, 32, {
    beforeRelease: async () => {
      await expect.poll(() => valueNow("Title")).toBe(before + 32);
      expect(cell).toHaveBeenCalledTimes(renders);
    },
  });
});

it("releases a pin that a later resize stops fitting into a width observed without a render", async () => {
  const fixture = await mountCard({
    width: 900,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", {
        header: "Record title",
        size: 240,
        meta: { defaultPin: "start" },
      }),
      COLUMN_HELPER.accessor("status", { header: "Status" }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  const title = () => table().querySelector("tbody td") ?? document.body;
  expect(getComputedStyle(title()).position).toBe("sticky");
  // 240px still fits two thirds of 400px, so this width changes no pins.
  await fixture.setWidth(400);
  expect(getComputedStyle(title()).position).toBe("sticky");
  // 272px no longer fits, so the pin releases at the width observed above.
  await press("Record title", "{Shift>}{ArrowRight}{/Shift}");
  await expect.poll(() => getComputedStyle(title()).position).toBe("static");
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
    const fixture = await mountCard({
      width: 900,
      settings: { value: saved, onChange },
      layout: "table",
    });
    await expect.element(firstRecord).toBeVisible();
    function positions() {
      return [...table().querySelectorAll<HTMLElement>("tbody tr:first-child td")].map(
        (cell) => getComputedStyle(cell).position,
      );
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
