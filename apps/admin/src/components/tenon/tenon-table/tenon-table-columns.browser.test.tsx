import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  cleanupCard,
  clickFilterTab,
  COLUMN_HELPER,
  ENUM_OPTIONS,
  mountCard,
  openFilters,
  PAGE,
  EMPTY_PAGE,
  resizeHandle,
  scrollport,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";

import type { TenonTableSettings } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

// Column tracks are layout structure no locator reaches: the rendered `col` widths are the effect of
// the table's size variables, and `thead`/`tbody` cells give the spans.
function colWidths() {
  return Array.from(table().querySelectorAll("colgroup col"), (col) =>
    Math.round(col.getBoundingClientRect().width),
  );
}
// Rendered width of each leaf header, by its text.
function headerWidths() {
  return Object.fromEntries(
    Array.from(table().querySelectorAll<HTMLElement>("thead th"), (header) => [
      header.textContent,
      Math.round(header.getBoundingClientRect().width),
    ]),
  );
}
function bodyCells() {
  return [...table().querySelectorAll<HTMLTableCellElement>("tbody tr:first-child td")];
}
const firstRecord = page.getByText("First record", { exact: true });

function toolsColumn(enableResizing = false) {
  return COLUMN_HELPER.display({
    id: "row-tools",
    header: "Tools",
    size: 96,
    minSize: 96,
    maxSize: 96,
    enableResizing,
  });
}

it("applies visibility/order/pins while declared filters and sorted hidden columns retain state", async () => {
  const fixture = await mountCard({
    search: { sort: "title" },
    settings: {
      value: {
        order: ["status", "title"],
        hidden: ["title"],
        pinning: { start: ["status"], end: [] },
      },
      onChange: () => {},
    },
  });
  await expect.element(page.getByText("Done", { exact: true })).toBeVisible();
  expect(table().querySelector("tbody")?.textContent).not.toMatch(/First record/);
  expect(fixture.result().table.search.sort).toBe("title");
  expect(table().querySelector("thead th")?.textContent).toMatch(/Status/);
  expect(getComputedStyle(bodyCells()[0] ?? document.body).position).toBe("sticky");
  await openFilters();
  await clickFilterTab("Condition builder");
  await userEvent.click(page.getByRole("button", { name: "Add rule" }).first());
  await expect
    .element(page.getByRole("combobox", { name: "Field" }))
    .toHaveTextContent("Record title");
});

it("gives the leftover width to one fill column and scrolls with it at its own size when narrow", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    width: 1000,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.accessor("status", { header: "Status" }),
      toolsColumn(),
    ]),
    settings: {
      value: { sizes: { title: 300, status: 200 }, pinning: { start: [], end: [] } },
      onChange,
    },
  });
  await expect.element(firstRecord).toBeVisible();
  expect(bodyCells().map((cell) => cell.colSpan)).toStrictEqual([1, 1, 1]);
  // Both data columns declare 200px, so the first, Record title, fills; the others keep their sizes.
  expect(colWidths()).toStrictEqual([704, 200, 96]);
  expect(table().style.getPropertyValue("--table-size")).toBe("596px");
  expect(scrollport().scrollWidth).toBe(scrollport().clientWidth);
  await fixture.setWidth(400);
  await expect.poll(colWidths).toStrictEqual([300, 200, 96]);
  expect(scrollport().scrollWidth).toBe(596);
  expect(onChange).not.toHaveBeenCalled();
});

it("keeps empty feedback within the visible scrollport of a scrolling table", async () => {
  await mountCard({ width: 300, response: Promise.resolve(EMPTY_PAGE) });
  await expect.element(page.getByText("No records yet", { exact: true })).toBeVisible();
  expect(scrollport().scrollWidth).toBe(344);
  // The empty row's sticky wrapper is layout structure no locator reaches.
  const feedback = table().querySelector("tbody td > div");
  expect(feedback?.getBoundingClientRect().width).toBe(300);
});

const RESIDUAL_VARIANTS = [
  "end-pinned",
  "start-pinned",
  "middle",
  "hidden",
  "resizable-display",
  "data-only",
  "disabled-data",
  "fixed-data",
  "narrow",
  "exact",
] as const;
it("lists every residual layout variant", () => {
  expect(RESIDUAL_VARIANTS).toHaveLength(10);
});
it.each(RESIDUAL_VARIANTS)(
  "places the residual width in the fill column for %s columns",
  async (variant) => {
    let width = 1000;
    if (variant === "narrow") {
      width = 300;
    } else if (variant === "exact") {
      width = 596;
    }
    const hasDisplay = !["data-only", "disabled-data", "fixed-data"].includes(variant);
    const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
    await mountCard({
      width,
      columns: COLUMN_HELPER.columns([
        COLUMN_HELPER.accessor("title", { header: "Record title" }),
        COLUMN_HELPER.accessor("status", {
          header: "Status",
          enableResizing: variant !== "fixed-data",
        }),
        ...(hasDisplay ? [toolsColumn(variant === "resizable-display")] : []),
      ]),
      enableColumnResizing: variant !== "disabled-data",
      settings: {
        value: {
          sizes: { title: 300, status: 200 },
          order: variant === "middle" ? ["title", "row-tools", "status"] : undefined,
          hidden: variant === "hidden" ? ["row-tools"] : [],
          pinning: {
            start: variant === "start-pinned" ? ["row-tools"] : [],
            end: variant === "end-pinned" ? ["row-tools"] : [],
          },
        },
        onChange,
      },
    });
    await expect.element(firstRecord).toBeVisible();
    const leaves = hasDisplay && variant !== "hidden" ? 3 : 2;
    const others = 200 + (leaves === 3 ? 96 : 0);
    expect(colWidths()).toHaveLength(leaves);
    expect(bodyCells().map((cell) => cell.colSpan)).toStrictEqual(
      Array.from({ length: leaves }, () => 1),
    );
    // Record title fills the residual width, never below its saved size; every other leaf keeps its
    // own, including pins reordered ahead of the definition.
    expect(headerWidths()).toStrictEqual({
      "Record title": Math.max(300, width - others),
      Status: 200,
      ...(leaves === 3 ? { Tools: 96 } : {}),
    });
    expect(onChange).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "keeps grouped header/body spans consistent with empty=%s",
  async (empty) => {
    const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
    const fixture = await mountCard({
      width: 1000,
      response: Promise.resolve(empty ? EMPTY_PAGE : PAGE),
      columns: COLUMN_HELPER.columns([
        COLUMN_HELPER.group({
          id: "identity",
          header: "Identity",
          columns: COLUMN_HELPER.columns([
            COLUMN_HELPER.accessor("title", { header: "Record title" }),
            COLUMN_HELPER.accessor("status", { header: "Status" }),
            toolsColumn(),
          ]),
        }),
      ]),
      settings: {
        value: {
          sizes: { title: 300, status: 200 },
          pinning: { start: [], end: [] },
        },
        onChange,
      },
    });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    await expect
      .element(page.getByText(empty ? "No records yet" : "First record", { exact: true }))
      .toBeVisible();
    // The group header spans the fill column, so it sets no width that would fix it.
    expect(colWidths()).toStrictEqual([704, 200, 96]);
    const headerRows = [...table().querySelectorAll("thead tr")];
    expect(headerRows).toHaveLength(2);
    expect(
      headerRows.map((row) =>
        Array.from(row.querySelectorAll<HTMLTableCellElement>("th")).reduce(
          (sum, header) => sum + header.colSpan,
          0,
        ),
      ),
    ).toStrictEqual([3, 3]);
    expect(table().querySelector<HTMLTableCellElement>("tbody td:last-child")?.colSpan).toBe(
      empty ? 3 : 1,
    );
    expect(onChange).not.toHaveBeenCalled();
    const handle = resizeHandle("Identity");
    await expect.element(handle).toBeInTheDocument();
    // The group header cell is its own keyboard target; Alt+→ widens it.
    handle.element().closest("th")?.focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(onChange).toHaveBeenCalledOnce();
    // Record title starts from its rendered 704px and clamps to its 640px maximum.
    expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({
      title: 640,
      status: 204,
      "row-tools": 96,
    });
  },
);

it("follows a viewport change in the fill column and its announced width without rendering the table", async () => {
  let cellRenders = 0;
  let headerRenders = 0;
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    width: 800,
    settings: { persistenceKey: "viewport-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", {
        // A header renderer runs on every DataTable render; body cells are memoised below it.
        header: () => {
          headerRenders += 1;
          return "Record title";
        },
        meta: { label: "Record title" },
        cell: (context) => {
          cellRenders += 1;
          return context.getValue();
        },
      }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  const baselineRenders = cellRenders;
  const baselineHeaders = headerRenders;
  const handle = resizeHandle("Record title");
  expect(colWidths()[0]).toBe(656);
  await expect.element(handle).toHaveAttribute("aria-valuenow", "656");
  await fixture.setWidth(1000);
  await expect.poll(() => colWidths()[0]).toBe(856);
  await expect.element(handle).toHaveAttribute("aria-valuenow", "856");
  expect(cellRenders).toBe(baselineRenders);
  expect(headerRenders).toBe(baselineHeaders);
  // A stationary press and release changes nothing.
  await userEvent.click(handle);
  expect(onChange).not.toHaveBeenCalled();
  expect(cellRenders).toBe(baselineRenders);
});

it("anchors split group headers to rendered leaf pins and leaves their widths fixed", async () => {
  await mountCard({
    width: 800,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "identity",
        header: "Identity",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("title", {
            header: "Record title",
            meta: { defaultPin: "start" },
          }),
          COLUMN_HELPER.accessor("status", {
            header: "Status",
            meta: { defaultPin: "end", valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
      COLUMN_HELPER.display({
        id: "actions",
        header: "Actions",
        size: 64,
        minSize: 64,
        maxSize: 64,
        enableResizing: false,
        meta: { defaultPin: "end" },
      }),
    ]),
  });
  await expect.element(firstRecord).toBeVisible();
  expect(colWidths()).toStrictEqual([200, 392, 144, 64]);
  expect(bodyCells().map((cell) => Math.round(cell.getBoundingClientRect().width))).toStrictEqual([
    200, 392, 144, 64,
  ]);
  expect(table().style.getPropertyValue("--col-1-end")).toBe("64px");
  const identityHeaders = [
    ...table().querySelectorAll<HTMLElement>("thead tr:first-child th"),
  ].filter((header) => header.textContent === "Identity");
  expect(identityHeaders).toHaveLength(2);
  const leaves = [...table().querySelectorAll<HTMLElement>("thead tr:last-child th")];
  const title = leaves.find((header) => header.textContent?.includes("Record title"));
  const status = leaves.find((header) => header.textContent?.includes("Status"));
  expect(identityHeaders.map((header) => getComputedStyle(header).position)).toStrictEqual([
    "sticky",
    "sticky",
  ]);
  // Each half sticks at its leaf's offset: the start half at 0, the end half 64px from the end.
  expect(getComputedStyle(identityHeaders[0] ?? document.body).insetInlineStart).toBe("0px");
  expect(getComputedStyle(identityHeaders[1] ?? document.body).insetInlineEnd).toBe("64px");
  expect(identityHeaders[0]?.getBoundingClientRect().left).toBe(
    title?.getBoundingClientRect().left,
  );
  expect(identityHeaders[1]?.getBoundingClientRect().right).toBe(
    status?.getBoundingClientRect().right,
  );
});
