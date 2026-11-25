import { afterEach, beforeEach, expect, it, onTestFinished } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { centre, mouse, stopTouchEmulation } from "#test/pointer.ts";
import {
  cleanupCard,
  COLUMN_HELPER,
  COLUMNS,
  DEFINITION,
  ENUM_OPTIONS,
  filtersPanel,
  filtersToggle,
  mountCard,
  openFilters,
  PAGE,
  selectColumnOption,
  setUpCard,
  table,
} from "#test/tenon-table.tsx";
import type { Page } from "#test/tenon-table.tsx";
import { TenonCommunicationException } from "@tenon/exceptions";

import { createTableColumns } from "./tenon-table.tsx";

beforeEach(setUpCard);
afterEach(cleanupCard);

function header(name: string) {
  const cell = [...table().querySelectorAll<HTMLElement>("thead th")].find((th) =>
    th.textContent?.includes(name),
  );
  if (!cell) {
    throw new Error(`Expected the ${name} header`);
  }
  return cell;
}
function sortButton(name: string) {
  return page.getByRole("button", {
    name: new RegExp(`^(Sort|Restore default sorting for) ${name}`),
  });
}
// Keyboard focus shows the header tooltip; a key press first gives the focus keyboard modality.
async function keyboardFocus(element: HTMLOrSVGElement) {
  element.blur();
  await userEvent.keyboard("{Shift}");
  element.focus();
}
// The tooltip is only text in a popup; its slot is the one marker that reaches it. Keyboard focus
// adds the column's key line, which writes Alt+ as ⌥ and Shift+ as ⇧ on Apple platforms.
function tooltipText() {
  return document
    .querySelector('[data-slot="tooltip-content"]')
    ?.textContent?.replaceAll("⌥", "Alt+")
    .replaceAll("⇧", "Shift+");
}
const KEY_LINE = "Alt+↓ filter · Alt+←/→ width · Shift+F10 menu";

it("isolates header actions when resizing is disabled", async () => {
  const fixture = await mountCard({ enableColumnResizing: false });
  await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("separator").first()).not.toBeInTheDocument();
  expect(table().querySelector("button button")).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Filter Record title", exact: true }));
  expect(fixture.result().table.search.sort).toBeUndefined();
  await userEvent.keyboard("{Escape}");
  // A held press keeps the stretched sort button untranslated, so its hit area stays the cell.
  const sort = sortButton("Record title").element();
  const point = centre(sort);
  await mouse("mousePressed", point.x, point.y);
  const held = getComputedStyle(sort);
  expect([held.translate, held.transform]).toStrictEqual(["none", "none"]);
  await mouse("mouseReleased", point.x, point.y);
  await expect.poll(() => fixture.result().table.search.sort).toBe("-title");
});

it("shows idle sort and filter icons only while their header is hovered or focused, and always when active or on touch", async () => {
  // The icons react to hover, so the pointer starts off the page.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  onTestFinished(stopTouchEmulation);
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    ]),
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  // Opacity is the whole effect: hidden icons keep their names, space and hit areas.
  const sortIcon = (name: string) =>
    getComputedStyle(sortButton(name).element().querySelector("svg") ?? document.body).opacity;
  const filterIcon = (name: string) =>
    getComputedStyle(
      page
        .getByRole("button", { name: new RegExp(`^Filter ${name}`) })
        .element()
        .closest("[data-header-filter]") ?? document.body,
    ).opacity;
  const icons = () => [sortIcon("Rank"), filterIcon("Rank"), filterIcon("Status")];
  // The effective sort, here the module default, keeps its glyph.
  expect(sortIcon("Record title")).toBe("1");
  expect(filterIcon("Record title")).toBe("0");
  expect(icons()).toStrictEqual(["0", "0", "0"]);
  await userEvent.hover(sortButton("Rank"));
  await expect.poll(icons).toStrictEqual(["1", "1", "0"]);
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await expect.poll(icons).toStrictEqual(["0", "0", "0"]);
  await keyboardFocus(sortButton("Rank").element());
  await expect.poll(icons).toStrictEqual(["1", "1", "0"]);
  sortButton("Rank").element().blur();
  await expect.poll(icons).toStrictEqual(["0", "0", "0"]);
  // An applied quick filter keeps its funnel; the menu returns focus to it, so blur first.
  await selectColumnOption("Status", "Done");
  await expect.poll(() => fixture.result().table.search.status).toBe("ready");
  page
    .getByRole("button", { name: /^Filter Status/ })
    .element()
    .blur();
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await expect.poll(icons).toStrictEqual(["0", "0", "1"]);
  // Touch has no hover, so every header icon shows.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(icons).toStrictEqual(["1", "1", "1"]);
  expect(filterIcon("Record title")).toBe("1");
});

it("keeps an idle funnel visible while its own menu is open", async () => {
  // The funnel reacts to hover, so the pointer starts off the page.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  const fixture = await mountCard();
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const quick = page.getByRole("button", { name: /^Filter Status/ });
  const funnel = () =>
    getComputedStyle(quick.element().closest("[data-header-filter]") ?? document.body).opacity;
  expect(funnel()).toBe("0");
  await userEvent.click(quick);
  const menu = page.getByRole("menu");
  await expect.element(menu).toBeVisible();
  // Neither hover nor focus remains in the header: focus is in the portalled menu.
  await expect.poll(() => menu.element().contains(document.activeElement)).toBe(true);
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
  await expect.poll(funnel).toBe("1");
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
  quick.element().blur();
  await expect.poll(funnel).toBe("0");
});

it("names each header's next sort step, restores the default sort and opens the advanced panel from an advanced-filtered header", async () => {
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    ]),
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const title = header("Record title");
  expect(title.getAttribute("aria-sort")).toBe("ascending");
  const initialSort = sortButton("Record title").element();
  await keyboardFocus(initialSort);
  await expect.poll(tooltipText).toBe(`${initialSort.getAttribute("aria-label")}${KEY_LINE}`);
  await userEvent.click(page.getByRole("button", { name: "Sort Rank ascending", exact: true }));
  await expect.poll(() => fixture.result().table.search.sort).toBe("rank");
  expect(header("Rank").getAttribute("aria-sort")).toBe("ascending");
  await keyboardFocus(sortButton("Rank").element());
  await expect.poll(tooltipText).toBe(`Sort Rank descending${KEY_LINE}`);
  await userEvent.click(sortButton("Rank"));
  await expect.poll(() => fixture.result().table.search.sort).toBe("-rank");
  expect(header("Rank").getAttribute("aria-sort")).toBe("descending");
  await keyboardFocus(sortButton("Rank").element());
  await expect.poll(tooltipText).toBe(`Restore default sorting for Rank${KEY_LINE}`);
  await userEvent.click(
    page.getByRole("button", { name: "Restore default sorting for Rank", exact: true }),
  );
  await expect.poll(() => fixture.result().table.search.sort).toBeUndefined();
  expect(header("Record title").getAttribute("aria-sort")).toBe("ascending");
  await fixture.result().table.setFilter({
    combinator: "and",
    rules: [{ field: "status", operator: "=", value: "ready" }],
  });
  await expect.poll(() => fixture.result().table.search.filter).toBeDefined();
  await userEvent.click(page.getByRole("button", { name: /^Filter Record title/ }));
  await expect.element(filtersToggle).toHaveAttribute("aria-expanded", "true");
});

it("keeps a disabled quick-filter hit area separate from sorting while a panel draft is dirty", async () => {
  const fixture = await mountCard();
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  const appliedSearch = fixture.result().table.search;
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "priority" }), "7");
  const quick = page.getByRole("button", { name: /^Filter Record title/ });
  await expect.element(quick).toBeDisabled();
  // The disabled control's region sits above the stretched sort button and takes the press.
  const point = centre(quick);
  const region = quick.element().closest("[data-header-filter]");
  expect(region?.contains(document.elementFromPoint(point.x, point.y) ?? null)).toBe(true);
  await mouse("mousePressed", point.x, point.y);
  await mouse("mouseReleased", point.x, point.y);
  expect(fixture.result().table.search.sort).toBeUndefined();
  expect(fixture.result().table.search).toStrictEqual(appliedSearch);
  expect(fixture.request).toHaveBeenCalledOnce();
});

it("restores working quick filters after manually reverting a normal draft", async () => {
  const fixture = await mountCard({ search: { title: "First" } });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await openFilters();
  const input = filtersPanel.getByRole("textbox", { name: "Record title" });
  // A disabled quick filter appends its reason to the name.
  const quick = page.getByRole("button", { name: /^Filter Status/ });
  const appliedSearch = fixture.result().table.search;
  const appliedHref = fixture.router.state.location.href;
  await expect.element(input).toHaveValue("First");
  await userEvent.fill(input, "Edited");
  await expect.element(quick).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Discard draft" })).toBeVisible();

  await userEvent.fill(input, "First");
  await expect.element(quick).toBeEnabled();
  await expect.element(page.getByRole("button", { name: "Discard draft" })).not.toBeInTheDocument();
  expect(fixture.result().table.search).toStrictEqual(appliedSearch);
  expect(fixture.router.state.location.href).toBe(appliedHref);
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(fixture.request).toHaveBeenCalledOnce();

  await userEvent.click(quick);
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: "Done", exact: true }));
  await expect
    .poll(() => fixture.result().table.search)
    .toMatchObject({ title: "First", status: "ready" });
  await expect.poll(() => fixture.request.mock.calls.length).toBe(2);
  expect(fixture.result().table.input.filter).toStrictEqual({
    combinator: "and",
    rules: [
      { field: "title", operator: "contains", value: "First" },
      { field: "status", operator: "in", value: ["ready"] },
    ],
  });
  expect(fixture.request.mock.lastCall?.[0]).toStrictEqual(fixture.result().table.input);
  expect(fixture.navigate).toHaveBeenCalledOnce();
  expect(fixture.router.state.location.href).not.toBe(appliedHref);
});

it("shares schema-owned multi-enum selections with normal fields and keeps clear distinct from empty values", async () => {
  const fixture = await mountCard({ memory: true });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await selectColumnOption("Status", "Done");
  await expect.poll(() => fixture.result().table.search.status).toBe("ready");
  await selectColumnOption("Status", "Loading…");
  await expect.poll(() => fixture.result().table.search.status).toStrictEqual(["queued", "ready"]);
  await selectColumnOption("Status", "Status: All");
  await expect.poll(() => fixture.result().table.search.status).toBeUndefined();
  await expect
    .element(page.getByRole("button", { name: "Fallback status", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Enabled", exact: true }))
    .not.toBeInTheDocument();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

it("keeps failed-address column filters usable and preserves clearing, page reset and history", async () => {
  const start = { page: 3, status: "queued", foreign: "kept" };
  const thirdPage: Page = {
    ...PAGE,
    pagination: { ...PAGE.pagination, page: 3, total: 101, pageCount: 3, hasPreviousPage: true },
  };
  const fixture = await mountCard({ search: start, response: Promise.resolve(thirdPage) });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const firstInput = fixture.result().table.input;
  const firstHref = fixture.router.state.location.href;
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await selectColumnOption("Status", "Done");
  await expect.poll(() => fixture.result().query.isPlaceholderData).toBe(true);
  expect(fixture.result().table.input).toMatchObject({
    page: 1,
    filter: {
      combinator: "and",
      rules: [{ field: "status", operator: "in", value: ["queued", "ready"] }],
    },
  });
  await expect.element(page.getByText("First record", { exact: true })).toBeVisible();
  expect(fixture.history.length).toBe(2);
  pending.reject(new TenonCommunicationException("network"));
  await expect.poll(() => fixture.result().query.isError).toBe(true);
  const failedHref = fixture.router.state.location.href;
  const headerFilter = page.getByRole("button", { name: /^Filter Status:/ });
  await expect.element(headerFilter).toBeEnabled();
  expect(table().querySelectorAll("tbody tr")).toHaveLength(0);
  await expect.element(page.getByText(/Total:/)).not.toBeInTheDocument();
  await expect.element(page.getByText("First record", { exact: true })).not.toBeInTheDocument();
  const alert = page.getByRole("alert");
  await expect.element(alert).toBeVisible();
  expect(table().contains(alert.element())).toBe(false);
  await userEvent.click(headerFilter);
  await expect.element(page.getByRole("menu")).toBeVisible();
  expect(
    page
      .getByRole("menuitemcheckbox", { checked: true })
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Loading…", "Done"]);
  // Back may reread expired data; serve each address's page instead of fabricating a correction.
  fixture.request.mockImplementation(async (input) => (input.page === 3 ? thirdPage : PAGE));
  await userEvent.click(
    page
      .getByRole("menuitemcheckbox", { name: "Status: All", exact: true })
      .or(page.getByRole("menuitem", { name: "Status: All", exact: true })),
  );
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  expect(fixture.result().table.search.status).toBeUndefined();
  expect(Object.hasOwn(fixture.router.state.location.search, "status")).toBe(false);
  expect(Object.hasOwn(fixture.router.state.location.search, "page")).toBe(false);
  expect(fixture.router.state.location.search).toEqual({ foreign: "kept" });
  expect(fixture.router.state.location.hash).toBe("details");
  expect(fixture.history.length).toBe(3);
  expect(fixture.request).toHaveBeenCalledTimes(3);
  await userEvent.keyboard("{Escape}");
  fixture.history.back();
  await expect.poll(() => fixture.router.state.location.href).toBe(failedHref);
  await expect.poll(() => fixture.result().table.search.status).toStrictEqual(["queued", "ready"]);
  await fixture.queryClient.invalidateQueries({
    queryKey: fixture.options(firstInput).queryKey,
    exact: true,
    refetchType: "none",
  });
  fixture.history.back();
  await expect.poll(() => fixture.router.state.location.href).toBe(firstHref);
  await expect.poll(() => fixture.result().query.isFetching).toBe(false);
  expect(fixture.request.mock.calls.filter(([input]) => input.page === 3)).toHaveLength(2);
  expect(fixture.result().table.search).toStrictEqual({ page: 3, status: "queued" });
});

it("keeps omitted/grouped query fields in the panel without unmatched toolbar quick controls", async () => {
  const grouped = COLUMN_HELPER.columns(
    [
      COLUMN_HELPER.group({
        id: "rank",
        header: "Group rank",
        columns: COLUMN_HELPER.columns([COLUMNS[0]].filter((column) => column !== undefined)),
      }),
      COLUMNS[1],
    ].filter((column) => column !== undefined),
  );
  const fixture = await mountCard({ columns: grouped });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  await expect
    .element(page.getByRole("button", { name: "Group rank", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: /^Filter Group rank/ }))
    .not.toBeInTheDocument();
  await openFilters();
  await expect.element(filtersPanel.getByRole("textbox", { name: "Group rank" })).toBeVisible();
  await expect.element(filtersPanel.getByRole("textbox", { name: "priority" })).toBeVisible();
});

it("inherits declared capabilities under native ids and retains criteria hidden by field metadata", async () => {
  const columns = createTableColumns(DEFINITION, {
    title: { id: "displayTitle", header: "Record title", meta: { search: { quickFilter: false } } },
    status: { header: "Status", enumOptions: ENUM_OPTIONS, meta: { search: false } },
    enabled: { header: "Enabled", meta: { search: { advancedFilter: false } } },
    priority: {
      id: "score",
      header: "Priority",
      meta: { search: { quickFilter: true, advancedFilter: true } },
    },
    id: { header: "Identifier", meta: { search: { quickFilter: true, advancedFilter: true } } },
  });
  const fixture = await mountCard({
    columns,
    search: { status: "ready", enabled: false, priority: 0 },
  });
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const quick = (name: string) => page.getByRole("button", { name: new RegExp(`^Filter ${name}`) });
  await expect.element(quick("Record title")).not.toBeInTheDocument();
  await expect.element(quick("Status")).not.toBeInTheDocument();
  await expect.element(quick("Enabled")).toBeInTheDocument();
  await expect.element(quick("Priority")).toBeInTheDocument();
  await expect.element(quick("Identifier")).not.toBeInTheDocument();
  const sortable = sortButton("Record title");
  expect(sortable.element().closest("th")?.getAttribute("aria-sort")).toBe("ascending");
  await userEvent.click(sortable);
  await expect.poll(() => fixture.result().table.search.sort).toBe("-title");
  await userEvent.click(sortable);
  await expect.poll(() => fixture.result().table.search.sort).toBeUndefined();
  expect(header("Priority").hasAttribute("aria-sort")).toBe(false);
  await openFilters();
  const names = Array.from(filtersPanel.element().querySelectorAll("label"), (label) =>
    label.textContent?.replace(/:$/, ""),
  );
  expect(names).toContain("Record title");
  expect(names).toContain("Priority");
  expect(names).not.toContain("Status");
  expect(names).not.toContain("Enabled");
  expect(names).not.toContain("Identifier");
  await userEvent.fill(filtersPanel.getByRole("textbox", { name: "Record title" }), "Ada");
  await userEvent.click(filtersPanel.getByRole("button", { name: "Search", exact: true }));
  await expect
    .poll(() => fixture.result().table.search)
    .toMatchObject({
      title: "Ada",
      status: "ready",
      enabled: false,
      priority: 0,
    });
});
