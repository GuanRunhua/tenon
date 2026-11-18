import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { cleanupCard, filtersToggle, mountCard, PAGE, setUpCard } from "#test/tenon-table.tsx";

beforeEach(setUpCard);
afterEach(() => {
  vi.useRealTimers();
  cleanupCard();
});

// How long useDebouncedValue waits after typing stops before the keyword applies.
const KEYWORD_DEBOUNCE_MS = 300;
// The collapsed keyword field stays mounted (inert), so it is reached by its placeholder role.
const keyword = page.getByRole("searchbox", { includeHidden: true });
const showSearch = page.getByRole("button", { name: /^(Show|Hide) search/ });

it.each([false, { search: false, quickFilters: false, advancedFilter: false }] as const)(
  "hides configured controls while retaining the committed filters",
  async (toolbar) => {
    const fixture = await mountCard({
      toolbar,
      search: {
        q: "First",
        filter: {
          combinator: "and",
          rules: [{ field: "title", operator: "contains", value: "First" }],
        },
      },
    });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    await expect.element(keyword).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: /^Filter Status/ }))
      .not.toBeInTheDocument();
    // No disclosure of any kind (keyword or advanced filters) remains in the card.
    expect(fixture.container.querySelector("button[aria-controls]")).toBeNull();
    expect(fixture.request.mock.calls[0]?.[0]).toMatchObject({
      q: "First",
      filter: { combinator: "and" },
    });
  },
);

it("accepts custom empty content and an interactive toolbar component", async () => {
  // Module-owned toolbar content keeps its local state through built-in disclosures.
  function LocalAction() {
    const [count, setCount] = useState(0);
    return (
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        Local action {count}
      </button>
    );
  }
  const fixture = await mountCard({
    search: { status: "ready", enabled: false },
    response: Promise.resolve({ ...PAGE, items: [] }),
    empty: <p>Custom empty</p>,
    toolbar: {
      extra: <LocalAction />,
      search: { placeholder: "Find a record" },
      tools: { settings: false, fullscreen: true },
    },
  });
  await expect.element(page.getByText("Custom empty", { exact: true })).toBeVisible();
  const extra = page.getByRole("button", { name: /^Local action/ });
  await expect.element(extra).toHaveTextContent("Local action 0");
  await expect.element(keyword).toHaveAttribute("placeholder", "Find a record");
  const start = [
    extra,
    page.getByRole("button", { name: "Remove Status: Done", exact: true }),
    page.getByRole("button", { name: "Remove Enabled: No", exact: true }),
    page.getByRole("button", { name: "Clear all", exact: true }),
  ].map((locator) => locator.element());
  const end = [
    showSearch,
    filtersToggle,
    page.getByRole("button", { name: "Refresh", exact: true }),
    page.getByRole("button", { name: "Full screen", exact: true }),
  ].map((locator) => locator.element());
  const order = [...start, ...end];
  for (const [index, element] of order.slice(1).entries()) {
    expect(order[index]?.compareDocumentPosition(element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  }
  // `toolbar.extra` and the chips share the start group; Search, Filters and tools the end group.
  const startGroup = extra.element().parentElement;
  const endGroup = filtersToggle.element().parentElement;
  expect(start.every((element) => startGroup?.contains(element))).toBe(true);
  expect(end.every((element) => endGroup?.contains(element))).toBe(true);
  expect(startGroup?.contains(endGroup ?? null)).toBe(false);
  expect(startGroup?.getBoundingClientRect().right).toBeLessThanOrEqual(
    endGroup?.getBoundingClientRect().left ?? 0,
  );
  // The 16px count pill sits inside the Filters button.
  const filters = filtersToggle.element().getBoundingClientRect();
  const pill = filtersToggle.element().querySelector("span")?.getBoundingClientRect();
  expect(filtersToggle.element()).toHaveTextContent("2");
  expect(pill?.height).toBe(16);
  expect(pill?.top).toBeGreaterThanOrEqual(filters.top);
  expect(pill?.right).toBeLessThanOrEqual(filters.right);
  expect(pill?.bottom).toBeLessThanOrEqual(filters.bottom);
  expect(pill?.left).toBeGreaterThanOrEqual(filters.left);
  await expect
    .element(page.getByRole("button", { name: "Settings", exact: true }))
    .not.toBeInTheDocument();
  await userEvent.click(extra);
  await expect.element(extra).toHaveTextContent("Local action 1");
  await userEvent.click(showSearch);
  await expect.element(keyword).toHaveFocus();
  await expect.element(showSearch).not.toBeInTheDocument();
  await expect.element(extra).toHaveTextContent("Local action 1");
  await userEvent.click(extra);
  await expect.element(extra).toHaveTextContent("Local action 2");
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

it.each([false, true])(
  "scopes pending keywords to URL or local state (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    await userEvent.click(showSearch);
    // The draft's debounce runs on the test clock, so its deadline passes exactly once.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await userEvent.fill(keyword, "Draft");
    await fixture.router.navigate({
      to: ".",
      unsafeRelative: "path",
      search: true,
      hash: "another",
      resetScroll: false,
    });
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    vi.useRealTimers();
    await expect.poll(() => fixture.result().table.search.q).toBe(memory ? "Draft" : undefined);
    await expect.element(keyword).toHaveValue(memory ? "Draft" : "");
    if (memory) {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await userEvent.fill(keyword, "Retired draft");
      await fixture.result().table.setSearch({ status: "ready" });
      await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
      vi.useRealTimers();
    }
    await expect
      .poll(() => fixture.result().table.search.status)
      .toBe(memory ? "ready" : undefined);
    await expect.element(keyword).toHaveValue(memory ? "Draft" : "");
    expect(fixture.result().table.search.q).toBe(memory ? "Draft" : undefined);
  },
);

it.each([false, true])(
  "commits a keyword draft and its Clear without disclosure navigation (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    const input = keyword.element();
    expect(showSearch.element().getAttribute("aria-controls")).toBe(input.id);
    const originalHref = fixture.router.state.location.href;
    await userEvent.click(showSearch);
    await expect.poll(() => document.activeElement).toBe(input);
    expect(fixture.navigate).not.toHaveBeenCalled();
    expect(fixture.request).toHaveBeenCalledOnce();
    // Hold the debounce on the test clock so the blur lands before it, however slow the run.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await userEvent.fill(keyword, "Disclosure");
    await userEvent.click(page.getByText("First record", { exact: true }));
    // A draft keeps the field open when focus leaves it.
    expect(input.closest("[inert]")).toBeNull();
    expect(fixture.result().table.search.q).toBeUndefined();
    expect(fixture.router.state.location.href).toBe(originalHref);
    // The keyword applies once typing has paused for the debounce.
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    vi.useRealTimers();
    await expect.poll(() => fixture.result().table.search.q).toBe("Disclosure");
    await expect.poll(() => fixture.request.mock.calls.length).toBe(2);
    expect(fixture.history.length).toBe(1);
    expect(fixture.router.state.location.search).toEqual(memory ? {} : { q: "Disclosure" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await userEvent.click(page.getByRole("button", { name: "Clear search", exact: true }));
    await expect.poll(() => document.activeElement).toBe(showSearch.element());
    await expect
      .element(showSearch)
      .toHaveAttribute("aria-label", "Show search (active: Disclosure)");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    vi.useRealTimers();
    await expect.poll(() => fixture.result().table.search.q).toBeUndefined();
    await expect.element(showSearch).toHaveAttribute("aria-label", "Show search");
    expect(fixture.history.length).toBe(1);
    await userEvent.click(showSearch);
    await expect.element(input).toHaveValue("");
    await expect.poll(() => document.activeElement).toBe(input);
  },
);

it("moves focus to Filters when a chip action removes the focused chip", async () => {
  const fixture = await mountCard({ search: { status: "ready", enabled: false, rank: 0 } });
  const remove = page.getByRole("button", { name: "Remove Status: Done", exact: true });
  await expect.element(remove).toBeVisible();
  remove.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => fixture.result().table.filterValues.status).toBeUndefined();
  await expect.element(filtersToggle).toHaveFocus();
  const clearAll = page.getByRole("button", { name: "Clear all", exact: true });
  clearAll.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => fixture.result().table.filterValues.enabled).toBeUndefined();
  await expect.element(filtersToggle).toHaveFocus();
});
