import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  activeText,
  assignment,
  AssignmentHarness,
  chipTexts,
  closeMenu,
  combobox,
  createPageReads,
  createRoleReads,
  emptyText,
  i18n,
  isShown,
  listEndStatus,
  listEndStatusText,
  loadingSpinner,
  LONG_PAGE,
  menuStatuses,
  mount,
  openMenu,
  option,
  optionTexts,
  resetSelectHarness,
  ROLES,
  scrollList,
  spinner,
  statusText,
  waitForElement,
} from "#test/select-form.tsx";
import type { RolePage } from "#test/select-form.tsx";

afterEach(resetSelectHarness);

it("shows a terminal refine-search hint without requesting a fake next page", async () => {
  const read = vi.fn<(search: string, page: number) => Promise<RolePage>>(async () => ({
    items: ROLES,
    truncated: true,
  }));
  await mount(<AssignmentHarness read={read} />);
  await openMenu("Role");
  await expect.poll(optionTexts).toHaveLength(3);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsTruncated"));
  await userEvent.keyboard("{Enter}");
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0]).toStrictEqual(["", 1]);
});

it("reads the first page when the menu first opens and returns to it after closing", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  expect(roles.reads).toHaveLength(0);
  await openMenu("Role");
  expect(roles.searches()).toStrictEqual([""]);
  await expect.poll(statusText).toBe(i18n.t("form.loadingOptions"));
  expect(spinner()).toBeTruthy();
  expect(optionTexts()).toHaveLength(0);
  // Enter while the first page loads neither submits the form nor closes the menu.
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  expect(statusText()).toBe("");
  // Re-rendering with a rebuilt inline source keeps the same observer and reads nothing new.
  assignment.setNote("rerender");
  await expect.poll(() => assignment.read().note).toBe("rerender");
  expect(roles.reads).toHaveLength(1);
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(roles.searches).toStrictEqual(["", "edi"]);
  roles.answer();
  await userEvent.click(option("Editor"));
  await expect.poll(() => assignment.read().roleId).toBe("r-editor");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "false");
  // The chosen name outlives its search page. Reopening shows the cached unsearched page at once;
  // whether it reads again is the source's freshness policy, here Query's default stale time.
  await expect.element(combobox("Role")).toHaveValue("Editor");
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await openMenu("Role");
  expect(optionTexts()).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  await expect.poll(roles.searches).toStrictEqual(["", "edi", ""]);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("waits for typing to pause, hides old rows at once and never shows placeholder rows", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  await openMenu("Reviewers");
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
  await userEvent.fill(combobox("Reviewers"), "a");
  await userEvent.fill(combobox("Reviewers"), "au");
  // Typing shows text without a spinner and no rows from the earlier search.
  await expect.poll(optionTexts).toHaveLength(0);
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(spinner()).toBeFalsy();
  expect(roles.searches()).toStrictEqual([""]);
  // Enter while the search waits for typing to pause keeps the menu and submits nothing.
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(roles.searches).toStrictEqual(["", "au"]);
  // The request shows a spinner; keepPreviousData's rows from "" never become current.
  await expect.poll(spinner).toBeTruthy();
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Auditor"]);
  // An answer for an older search never replaces the current rows.
  await userEvent.fill(combobox("Reviewers"), "ad");
  await expect.poll(roles.searches).toStrictEqual(["", "au", "ad"]);
  await userEvent.fill(combobox("Reviewers"), "zz");
  await expect.poll(roles.searches).toStrictEqual(["", "au", "ad", "zz"]);
  roles.answer(2);
  await expect.poll(statusText).toBe(i18n.t("form.searching"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(emptyText).toBe(i18n.t("form.noMatchingOptions"));
  expect(onSubmit).not.toHaveBeenCalled();
});

it("starts an async search 300ms after the last keystroke", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  // The wait runs on the test clock, so neither a slow keystroke nor a busy machine moves it.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(combobox("Role"), "a");
  await vi.advanceTimersByTimeAsync(299);
  // Each keystroke restarts the wait, so the earlier text is never read.
  await userEvent.fill(combobox("Role"), "ad");
  await vi.advanceTimersByTimeAsync(299);
  expect(roles.searches()).toStrictEqual([""]);
  await vi.advanceTimersByTimeAsync(1);
  // A poll advances a fake clock, so the read is awaited on the real one.
  vi.useRealTimers();
  await expect.poll(roles.searches).toStrictEqual(["", "ad"]);
});

it("offers a failed first page's Retry as a list row that arrow keys reach and Enter presses", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  roles.fail();
  await expect.poll(statusText).toBe(i18n.t("form.optionsFailed"));
  // A list failure is not a successful empty result.
  expect(emptyText()).toBe("");
  expect(optionTexts()).toStrictEqual([i18n.t("form.retry")]);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("Role")).toBe(i18n.t("form.retry"));
  await userEvent.keyboard("{Enter}");
  await expect.poll(roles.searches).toStrictEqual(["", ""]);
  // Pressing Retry writes nothing and keeps the menu open while the row gives way to progress.
  expect(assignment.read().roleId).toBeNull();
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  await expect.element(combobox("Role")).toHaveValue("");
  await expect.poll(statusText).toBe(i18n.t("form.loadingOptions"));
  expect(optionTexts()).toHaveLength(0);
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
});

it("reveals a first or later page's loading after Loading's delay, and a Retry's or typed search's at once", async () => {
  const roles = createRoleReads();
  const { unmount } = await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  // The first page loads on its own: its spinner keeps its place but stays hidden for 300ms, and
  // the menu's live region above the rows is the only one that holds its text.
  const firstLoading = await waitForElement(spinner);
  expect(isShown(firstLoading)).toBe(false);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  await expect.poll(() => isShown(spinner())).toBe(true);
  // Progress after a Retry press shows at once.
  roles.fail();
  await expect.poll(spinner).toBeFalsy();
  await userEvent.click(option(i18n.t("form.retry")));
  expect(isShown(await waitForElement(spinner))).toBe(true);
  expect(roles.searches()).toStrictEqual(["", ""]);
  expect(statusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  roles.answer();
  await expect.poll(spinner).toBeFalsy();
  // A typed search shows "Searching…" while typing pauses, then its request's spinner at once.
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(statusText).toBe(i18n.t("form.searching"));
  expect(spinner()).toBeFalsy();
  expect(isShown(await waitForElement(spinner))).toBe(true);
  // Query starts the settled search's read in an effect after the commit that shows its spinner.
  await expect.poll(roles.searches).toStrictEqual(["", "", "edi"]);
  expect(statusText()).toBe(i18n.t("form.searching"));
  roles.answer();
  await expect.poll(optionTexts).toStrictEqual(["Editor"]);
  await unmount();
  // A later page loads on its own below the rows, hidden for the same delay; a Retry's shows at
  // once.
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  const listEndSpinner = () => loadingSpinner(listEndStatus());
  expect(isShown(await waitForElement(listEndSpinner))).toBe(false);
  expect(listEndStatusText()).toBe(i18n.t("form.loadingOptions"));
  expect(menuStatuses()).toHaveLength(3);
  await expect.poll(() => isShown(listEndSpinner())).toBe(true);
  pages.fail();
  await userEvent.click(option(i18n.t("form.retry")));
  expect(isShown(await waitForElement(listEndSpinner))).toBe(true);
  expect(pages.pages()).toStrictEqual([1, 2, 2]);
  // The page after the retried one loads on its own again, at the end the list still shows.
  pages.answer(["Owner"], 3);
  await expect.poll(pages.pages).toStrictEqual([1, 2, 2, 3]);
  expect(isShown(await waitForElement(listEndSpinner))).toBe(false);
});

it("highlights an async search's first row only once the rows of its settled search arrive", async () => {
  const onSubmit = vi.fn<() => void>();
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} onSubmit={onSubmit} />);
  await openMenu("Role");
  roles.answer();
  await expect.poll(optionTexts).toHaveLength(3);
  expect(activeText("Role")).toBeUndefined();
  // Neither the wait for typing to pause nor the request highlights a row.
  await userEvent.fill(combobox("Role"), "ad");
  expect(activeText("Role")).toBeUndefined();
  await expect.poll(roles.searches).toStrictEqual(["", "ad"]);
  expect(statusText()).toBe(i18n.t("form.searching"));
  expect(activeText("Role")).toBeUndefined();
  roles.answer();
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => assignment.read().roleId).toBe("r-admin");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "false");
  // A failed search offers only its Retry row, which is never highlighted for it.
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
  await openMenu("Role");
  await userEvent.fill(combobox("Role"), "edi");
  await expect.poll(() => roles.searches().at(-1)).toBe("edi");
  roles.fail();
  await expect.poll(optionTexts).toStrictEqual([i18n.t("form.retry")]);
  expect(activeText("Role")).toBeUndefined();
  await userEvent.keyboard("{Enter}");
  await expect.element(combobox("Role")).toHaveAttribute("aria-expanded", "true");
  expect(roles.reads.filter((read) => read.search === "edi")).toHaveLength(1);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("highlights a settled async search again when its text is typed away and back before the wait ends", async () => {
  const roles = createRoleReads();
  await mount(<AssignmentHarness read={roles.read} />);
  await openMenu("Role");
  roles.answer();
  await userEvent.fill(combobox("Role"), "i");
  await expect.poll(roles.searches).toStrictEqual(["", "i"]);
  roles.answer();
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(() => activeText("Role")).toBe("Editor");
  // The edit hides the rows while it waits; typing back returns the settled rows at once, and
  // their first row is highlighted again rather than left without a highlight. The wait runs on
  // the test clock, so a slow keystroke cannot end it.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.fill(combobox("Role"), "ix");
  await vi.advanceTimersByTimeAsync(299);
  expect(optionTexts()).toHaveLength(0);
  await userEvent.fill(combobox("Role"), "i");
  // A poll advances a fake clock, so the rows are awaited on the real one.
  vi.useRealTimers();
  await expect.poll(optionTexts).toStrictEqual(["Administrator", "Editor", "Auditor"]);
  await expect.poll(() => activeText("Role")).toBe("Administrator");
  expect(roles.searches()).toStrictEqual(["", "i"]);
});

it("reads a source only while its menu is open and its own enabled allows it", async () => {
  const roles = createRoleReads();
  const { unmount } = await mount(<AssignmentHarness read={roles.read} enabled={false} />);
  await openMenu("Role");
  await expect.poll(statusText).toBe(i18n.t("form.optionsNotLoaded"));
  expect(roles.reads).toHaveLength(0);
  expect(spinner()).toBeFalsy();
  expect(optionTexts()).toHaveLength(0);
  expect(emptyText()).toBe("");
  await unmount();
  // TanStack's function form passes through unchanged.
  const disabled = await mount(<AssignmentHarness read={roles.read} enabled={() => false} />);
  await openMenu("Reviewers");
  await expect.poll(statusText).toBe(i18n.t("form.optionsNotLoaded"));
  expect(roles.reads).toHaveLength(0);
  expect(spinner()).toBeFalsy();
  disabled.queryClient.setQueryData(["select-test-roles", "", 1], { items: [], next: null });
  await expect.poll(emptyText).toBe(i18n.t("form.noMatchingOptions"));
  expect(statusText()).not.toContain(i18n.t("form.optionsNotLoaded"));
  // A cached first page shows; the page after it cannot load, so no later-page progress shows
  // although its one row leaves the list short.
  disabled.queryClient.setQueryData(["select-test-roles", "", 1], {
    items: [{ id: "cached", name: "Cached" }],
    next: 2,
  });
  await expect.poll(optionTexts).toStrictEqual(["Cached"]);
  expect(listEndStatusText()).toBe("");
  expect(loadingSpinner(listEndStatus())).toBeFalsy();
  expect(roles.reads).toHaveLength(0);
  await disabled.unmount();
  await mount(<AssignmentHarness read={roles.read} enabled={() => true} />);
  expect(roles.reads).toHaveLength(0);
  await openMenu("Reviewers");
  expect(roles.searches()).toStrictEqual([""]);
});

it("leaves out async rows without text instead of failing", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Role");
  pages.answer(["Admin", "  ", "Editor"], null);
  await expect.poll(optionTexts).toStrictEqual(["Admin", "Editor"]);
});

it("loads the next page near the list's end and keeps every loaded page, each value once", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toStrictEqual(LONG_PAGE);
  expect(listEndStatusText()).toBe("");
  // Far from the end, scrolling reads nothing; within reach of it, the next page loads once.
  await scrollList(100);
  expect(pages.pages()).toStrictEqual([1]);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.loadingOptions"));
  expect(loadingSpinner(listEndStatus())).toBeTruthy();
  // Loaded rows stay selectable while it loads.
  await userEvent.click(option("Role 18"));
  await expect.poll(() => assignment.read().reviewerIds).toStrictEqual(["r-role 18"]);
  pages.answer(["Role 19", "Owner"], null);
  // A value repeated on a later page keeps its first position, and the end shows below the rows.
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
  expect(loadingSpinner(listEndStatus())).toBeFalsy();
  await scrollList(0);
  await scrollList("end");
  expect(pages.pages()).toStrictEqual([1, 2]);
});

it("keeps loading while rows do not fill the list, and as arrow keys reach its end", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Role");
  // One row leaves the list without a scrollbar, so the next page loads at once.
  pages.answer(["Admin"], 2);
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  const secondPage = LONG_PAGE.slice(0, 9);
  pages.answer(secondPage, 3);
  await expect.poll(optionTexts).toStrictEqual(["Admin", ...secondPage]);
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.keyboard("{ArrowDown}".repeat(3));
  await expect.poll(() => activeText("Role")).toBe("Role 1");
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.keyboard("{ArrowDown}".repeat(7));
  await expect.poll(() => activeText("Role")).toBe("Role 8");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 3]);
});

it("keeps rows selectable when a later page fails and retries only that page from its row", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.fail();
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(optionTexts()).toStrictEqual([...LONG_PAGE, i18n.t("form.retry")]);
  // Scrolling never retries on its own.
  await scrollList(0);
  await scrollList("end");
  expect(pages.pages()).toStrictEqual([1, 2]);
  await userEvent.click(option("Role 19"));
  await expect.poll(() => assignment.read().reviewerIds).toStrictEqual(["r-role 19"]);
  // Retry reads the failed page alone, adds no tag and keeps the menu open.
  await userEvent.click(option(i18n.t("form.retry")));
  await expect.poll(pages.pages).toStrictEqual([1, 2, 2]);
  expect(assignment.read().reviewerIds).toStrictEqual(["r-role 19"]);
  expect(chipTexts()).toStrictEqual(["Role 19"]);
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(listEndStatusText).toBe(i18n.t("form.loadingOptions"));
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.endOfOptions"));
});

it("stops with a source error, not the end, when a page leads back to one already read", async () => {
  const pages = createPageReads();
  const { unmount } = await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  // One row leaves the list short, so the next page loads on its own.
  pages.answer(["Admin"], 2);
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.answer(["Editor"], 2);
  await expect.poll(optionTexts).toStrictEqual(["Admin", "Editor"]);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(pages.pages()).toStrictEqual([1, 2]);
  await unmount();
  // A token back to the first page, whose null token the source reads as page 1, also stops.
  const cycle = createPageReads();
  await mount(<AssignmentHarness read={cycle.read} />);
  await openMenu("Reviewers");
  cycle.answer(["Admin"], 2);
  await expect.poll(cycle.pages).toStrictEqual([1, 2]);
  cycle.answer(["Editor"], 1);
  await expect.poll(listEndStatusText).toBe(i18n.t("form.optionsFailed"));
  expect(cycle.pages()).toStrictEqual([1, 2]);
  // Retrying cannot repair the source, so no Retry row is offered.
  expect(optionTexts()).toStrictEqual(["Admin", "Editor"]);
});

it("starts again from the first page on a new opening or a search typed back, never the later pages", async () => {
  const pages = createPageReads();
  await mount(<AssignmentHarness read={pages.read} />);
  await openMenu("Reviewers");
  pages.answer(LONG_PAGE, 2);
  await expect.poll(optionTexts).toHaveLength(LONG_PAGE.length);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2]);
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  await closeMenu("Reviewers");
  // The cached first page shows at once without the later one; Query's default freshness reads
  // the first page again, never the second.
  await openMenu("Reviewers");
  expect(optionTexts()).toStrictEqual(LONG_PAGE);
  expect(listEndStatusText()).toBe("");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1]);
  pages.answer(LONG_PAGE, 2);
  await scrollList("end");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2]);
  pages.answer(["Owner"], null);
  await expect.poll(optionTexts).toStrictEqual([...LONG_PAGE, "Owner"]);
  // A search typed back to the earlier one starts again from its cached first page.
  await userEvent.fill(combobox("Reviewers"), "x");
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2, 1]);
  pages.answer(["Auditor"], null);
  await expect.poll(optionTexts).toStrictEqual(["Auditor"]);
  await userEvent.fill(combobox("Reviewers"), "");
  await expect.poll(optionTexts).toStrictEqual(LONG_PAGE);
  await expect.poll(pages.pages).toStrictEqual([1, 2, 1, 2, 1, 1]);
  pages.answer(LONG_PAGE, 2);
  await expect.poll(listEndStatusText).toBe("");
  expect(optionTexts()).toStrictEqual(LONG_PAGE);
  expect(pages.pages()).toStrictEqual([1, 2, 1, 2, 1, 1]);
});
