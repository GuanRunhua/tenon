import { afterEach, beforeEach, expect, it, onTestFinished } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanupCard,
  COLUMN_HELPER,
  EMPTY_PAGE,
  mountCard,
  PAGE,
  scrollport,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

const firstRecord = page.getByText("First record", { exact: true });

// 920px of columns, so a 600px scrollport scrolls 320px; Record title and Rank can be pinned.
function columns(pins: { title?: "start"; rank?: "end" } = {}) {
  return COLUMN_HELPER.columns([
    COLUMN_HELPER.accessor("title", {
      header: "Record title",
      size: 160,
      meta: { defaultPin: pins.title },
    }),
    COLUMN_HELPER.accessor("status", { header: "Status", size: 300 }),
    COLUMN_HELPER.accessor("priority", { header: "Priority", size: 300 }),
    COLUMN_HELPER.accessor("rank", { header: "Rank", size: 160, meta: { defaultPin: pins.rank } }),
  ]);
}
// Scroll-driven values are computed on the next frame, so every read below is polled.
function scrollTo(position: "start" | "middle" | "end") {
  const scroller = scrollport();
  const range = scroller.scrollWidth - scroller.clientWidth;
  scroller.scrollLeft = { start: 0, middle: range / 2, end: range }[position];
}
// Each side's shadow, keyed by its side.
function edges() {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-slot="table-edge"]'));
}
const opacities = () =>
  Object.fromEntries(edges().map((edge) => [edge.dataset.side, getComputedStyle(edge).opacity]));
// Each shadow's distance from its side of the scrollport.
function insets() {
  const port = scrollport().getBoundingClientRect();
  return Object.fromEntries(
    edges().map((edge) => {
      const box = edge.getBoundingClientRect();
      const inset = edge.dataset.side === "start" ? box.left - port.left : port.right - box.right;
      return [edge.dataset.side, Math.round(inset)];
    }),
  );
}

it("casts each pin's shadow onto the scrolling columns while content passes under it", async () => {
  await mountCard({ width: 600, columns: columns({ title: "start", rank: "end" }) });
  await expect.element(firstRecord).toBeVisible();
  expect(scrollport().scrollWidth - scrollport().clientWidth).toBe(320);
  // Outside the 160px pinned columns, not on them.
  expect(insets()).toStrictEqual({ start: 160, end: 160 });
  await expect.poll(opacities).toStrictEqual({ start: "0", end: "1" });
  scrollTo("middle");
  await expect.poll(opacities).toStrictEqual({ start: "1", end: "1" });
  scrollTo("end");
  await expect.poll(opacities).toStrictEqual({ start: "1", end: "0" });
});

it("shows each unpinned side's shadow at the grid edge while content lies beyond it", async () => {
  await mountCard({ width: 600, columns: columns() });
  await expect.element(firstRecord).toBeVisible();
  expect(insets()).toStrictEqual({ start: 0, end: 0 });
  await expect.poll(opacities).toStrictEqual({ start: "0", end: "1" });
  scrollTo("middle");
  await expect.poll(opacities).toStrictEqual({ start: "1", end: "1" });
  scrollTo("end");
  await expect.poll(opacities).toStrictEqual({ start: "1", end: "0" });
});

it("places a side without a pin at the grid edge and a pinned side at its boundary", async () => {
  await mountCard({ width: 600, columns: columns({ rank: "end" }) });
  await expect.element(firstRecord).toBeVisible();
  expect(insets()).toStrictEqual({ start: 0, end: 160 });
});

it("moves a side's shadow to the grid edge when the width releases its pin", async () => {
  const fixture = await mountCard({
    width: 600,
    columns: columns({ title: "start", rank: "end" }),
  });
  await expect.element(firstRecord).toBeVisible();
  expect(insets()).toStrictEqual({ start: 160, end: 160 });
  // At 400px the start pin no longer leaves a third of the scrollport, so it is released.
  await fixture.setWidth(400);
  await expect
    .poll(() => getComputedStyle(table().querySelector("tbody td") ?? document.body).position)
    .toBe("static");
  await expect.poll(insets).toStrictEqual({ start: 0, end: 160 });
  scrollTo("middle");
  await expect.poll(opacities).toStrictEqual({ start: "1", end: "1" });
});

it("shows no shadow when pinned columns fit", async () => {
  await mountCard({ width: 1200, columns: columns({ title: "start", rank: "end" }) });
  await expect.element(firstRecord).toBeVisible();
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
  await expect.poll(opacities).toStrictEqual({ start: "0", end: "0" });
});

it("shows no shadow when unpinned columns fit", async () => {
  await mountCard({ width: 1200, columns: columns() });
  await expect.element(firstRecord).toBeVisible();
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
  await expect.poll(opacities).toStrictEqual({ start: "0", end: "0" });
});

it("shows no shadow over the empty result even when its columns overflow", async () => {
  await mountCard({
    width: 600,
    columns: columns({ title: "start", rank: "end" }),
    response: Promise.resolve(EMPTY_PAGE),
  });
  await expect.element(page.getByText("No records yet")).toBeVisible();
  expect(scrollport().scrollWidth - scrollport().clientWidth).toBe(320);
  expect(edges()).toHaveLength(0);
});

// Full screen fills the viewport and scrolls the grid inside it.
async function mountFullscreen(items: typeof PAGE.items) {
  await mountCard({
    toolbar: { tools: { fullscreen: true } },
    columns: columns({ title: "start", rank: "end" }),
    response: Promise.resolve({ ...PAGE, items }),
  });
  await expect.element(firstRecord).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Full screen", exact: true }));
  await expect.element(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
}

it("stops each shadow at the last row of a short table", async () => {
  await mountFullscreen(PAGE.items);
  expect(edges()).toHaveLength(2);
  const bottom = table().getBoundingClientRect().bottom;
  expect(scrollport().getBoundingClientRect().bottom).toBeGreaterThan(bottom + 100);
  for (const edge of edges()) {
    expect(edge.getBoundingClientRect().bottom).toBeLessThanOrEqual(bottom);
  }
});

it("keeps the end shadow beside its pinned column when a classic scrollbar takes width", async () => {
  // Headless Chromium hides scrollbars, so a 15px inline-end border stands in for a classic one:
  // it widens the scrollport's box beyond its client area, where sticky cells sit.
  const style = document.createElement("style");
  style.textContent = '[data-slot="table-container"] { border-inline-end: 15px solid; }';
  document.head.append(style);
  onTestFinished(() => style.remove());
  await page.viewport(800, 600);
  // The first record plus 29 more, enough to scroll the grid vertically.
  const rows = PAGE.items.flatMap((record) =>
    Array.from({ length: 30 }, (_, index) =>
      index === 0 ? record : { ...record, id: `row-${index}`, title: `Record ${index}` },
    ),
  );
  await mountFullscreen(rows);
  await expect.poll(() => scrollport().offsetWidth - scrollport().clientWidth).toBe(15);
  expect(scrollport().scrollHeight).toBeGreaterThan(scrollport().clientHeight);
  // The end shadow's inline end meets the first end-pinned body cell, Rank.
  await expect
    .poll(() => {
      const cell = table().querySelector("tbody td:last-child")?.getBoundingClientRect();
      const end = edges()
        .find((edge) => edge.dataset.side === "end")
        ?.getBoundingClientRect();
      return cell && end && Math.round(end.right - cell.left);
    })
    .toBe(0);
});
