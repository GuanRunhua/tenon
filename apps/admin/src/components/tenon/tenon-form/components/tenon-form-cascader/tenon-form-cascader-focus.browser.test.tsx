import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  blurs,
  button,
  changes,
  columns,
  defaults,
  fieldLabel,
  harness,
  i18n,
  main,
  more,
  mount,
  node,
  overflowPopup,
  resetHarness,
  results,
  search,
  selectionPopup,
  submits,
  update,
} from "#test/cascader-form.tsx";

beforeEach(() => {
  resetHarness();
});

async function openPath() {
  await userEvent.click(main);
  await userEvent.click(node("Asia"));
  await userEvent.click(node("China"));
}

it("one actual full-model field preserves absence and real common label focus does not open", async () => {
  await mount();
  expect(Object.hasOwn(harness.read(), "values")).toBe(false);
  expect(document.querySelectorAll('[name="values"]')).toHaveLength(1);
  await userEvent.click(fieldLabel);
  await expect.element(main).toHaveFocus();
  await expect.element(main).toHaveAttribute("aria-expanded", "false");
  expect(selectionPopup.elements()).toHaveLength(0);
  expect(changes).not.toHaveBeenCalled();
});
it("search input editing and flat result keys do not drill columns", async () => {
  await mount();
  await userEvent.click(main);
  await userEvent.fill(search, "Japan");
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  const first = results.first();
  await expect.element(first).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(first).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(results.filter({ hasText: "Osaka" })).toHaveFocus();
  expect(page.getByRole("checkbox").elements()).toHaveLength(0);
});
it("browse arrows and multiple Space keep expansion and batching independent", async () => {
  await mount();
  await userEvent.click(fieldLabel);
  await expect.element(main).toHaveFocus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(node("Asia")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(node("China")).toHaveFocus();
  await userEvent.keyboard(" ");
  expect(harness.read().values).toStrictEqual([0, false, ""]);
  expect(columns.elements()).toHaveLength(2);
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(node("Zero")).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(node("False")).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(node("China")).toHaveFocus();
});
it("no-search opens an available node, and all-disabled or empty options open a focusable explanation", async () => {
  await mount({ showSearch: false });
  await userEvent.click(main);
  await expect.element(node("Asia")).toHaveFocus();
  await update({
    options: [{ value: "disabled", label: "Disabled", disabled: true }],
    showSearch: false,
    generation: 1,
  });
  await userEvent.click(main);
  await expect.element(selectionPopup).toHaveFocus();
  await expect.element(selectionPopup.getByText(/All options are disabled/)).toBeVisible();
  await update({ options: [], showSearch: false, generation: 2 });
  await userEvent.click(main);
  await expect.element(selectionPopup).toHaveFocus();
  await expect.element(selectionPopup.getByText(/No options available/)).toBeVisible();
  await expect
    .element(selectionPopup.getByText(/All options are disabled/))
    .not.toBeInTheDocument();
});
it.each(["pointer", "keyboard"] as const)(
  "%s single opening skips the stored disabled choice and focuses an available node",
  async (opening) => {
    await mount({
      mode: "single",
      initial: { ...defaults, choice: "locked" },
      showSearch: opening === "keyboard",
      options: [
        { value: "allowed", label: "Available" },
        { value: "locked", label: "Disabled", disabled: true },
      ],
    });
    if (opening === "keyboard") {
      // The field label focuses the trigger without opening it.
      await userEvent.click(fieldLabel);
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    } else {
      await userEvent.click(main);
    }
    await expect.element(node("Available")).toHaveFocus();
    expect(harness.read().choice).toBe("locked");
    expect(changes).not.toHaveBeenCalled();
  },
);
it("a stored disabled single choice falls back to the all-disabled panel explanation", async () => {
  await mount({
    mode: "single",
    initial: { ...defaults, choice: "locked" },
    showSearch: false,
    options: [{ value: "locked", label: "Disabled", disabled: true }],
  });
  await userEvent.click(main);
  await expect.element(selectionPopup).toHaveFocus();
  await expect.element(selectionPopup.getByText(/All options are disabled/)).toBeVisible();
  expect(harness.read().choice).toBe("locked");
});
it("unique IDs and common field associations survive real popup portals", async () => {
  await mount({ max: 2 });
  await openPath();
  await expect.poll(() => columns.elements()).toHaveLength(3);
  const ids = [...document.querySelectorAll("[id]")].map((value) => value.id);
  expect(new Set(ids).size).toBe(ids.length);
  await expect.element(main).toHaveAccessibleName(/Categories/);
  const label = main.element().getAttribute("aria-labelledby") ?? "";
  await expect.element(selectionPopup).toHaveAttribute("aria-labelledby", label);
  await expect
    .element(selectionPopup)
    .toHaveAttribute("aria-describedby", main.element().getAttribute("aria-describedby") ?? "");
});
it("panels exclude each other, clear discarded query and restore appropriate Escape trigger", async () => {
  await mount({ initial: { ...defaults, values: [0, false, ""] }, maxTagCount: 1 });
  await userEvent.click(main);
  await userEvent.fill(search, "China");
  await userEvent.click(more(2));
  await expect.element(selectionPopup).not.toBeInTheDocument();
  await expect
    .poll(() => overflowPopup.query()?.contains(document.activeElement) ?? false)
    .toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.element(more(2)).toHaveFocus();
  await userEvent.click(main);
  await expect.element(search).toHaveValue("");
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(main).toHaveFocus();
});
it("outside focus stays external when popup closes", async () => {
  await mount();
  await userEvent.click(main);
  await expect.element(selectionPopup).toBeVisible();
  await userEvent.click(button("Outside"));
  await expect.element(button("Outside")).toHaveFocus();
  await expect.element(selectionPopup).not.toBeInTheDocument();
  await expect.element(button("Outside")).toHaveFocus();
});
it("trigger/search/selection/overflow form one logical blur boundary", async () => {
  await mount({ initial: { ...defaults, values: [0, false, ""] }, maxTagCount: 1 });
  await userEvent.click(fieldLabel);
  await expect.element(main).toHaveFocus();
  await userEvent.click(main);
  await expect.element(search).toHaveFocus();
  await userEvent.click(search);
  expect(blurs).not.toHaveBeenCalled();
  await userEvent.click(node("Asia"));
  await expect.element(node("Asia")).toHaveFocus();
  expect(blurs).not.toHaveBeenCalled();
  await userEvent.click(node("China"));
  await expect.element(node("China")).toHaveFocus();
  expect(blurs).not.toHaveBeenCalled();
  await userEvent.click(more(2));
  await expect.poll(() => overflowPopup.element().contains(document.activeElement)).toBe(true);
  expect(blurs).not.toHaveBeenCalled();
  await userEvent.click(button("Outside"));
  await expect.element(overflowPopup).not.toBeInTheDocument();
  await expect.element(button("Outside")).toHaveFocus();
  expect(blurs).toHaveBeenCalledTimes(1);
});
it("real semantic invalid-submit focuses the associated main control without opening it", async () => {
  await mount({ min: 1 });
  await userEvent.click(button("Submit"));
  await expect.element(main).toHaveFocus();
  expect(submits).not.toHaveBeenCalled();
  expect(selectionPopup.elements()).toHaveLength(0);
  await expect.element(main).toHaveAttribute("aria-invalid", "true");
  await expect.element(main).toHaveAttribute("aria-required", "true");
  const minimum = i18n.t("form.cascader.minimum", { count: 1 });
  await expect.element(main).toHaveAccessibleDescription(new RegExp(minimum));
});
it("single keyboard reopening follows current matched leaf and manual query clear restores browse", async () => {
  await mount({ mode: "single" });
  await openPath();
  await userEvent.click(node("Zero"));
  await expect.element(selectionPopup).not.toBeInTheDocument();
  await expect.element(main).toHaveFocus();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(node("Zero")).toHaveFocus();
  expect(columns.elements()).toHaveLength(3);
  await userEvent.fill(search, "Japan");
  await expect.poll(() => columns.elements()).toHaveLength(0);
  await userEvent.fill(search, " ");
  await expect.poll(() => columns.elements()).toHaveLength(3);
  expect(harness.read().choice).toBe(0);
  expect(changes).toHaveBeenCalledTimes(1);
});
it("mouse expansion reveals the newly rendered column without selecting a value", async () => {
  await mount();
  await userEvent.click(main);
  await userEvent.click(node("Asia"));
  // The columns row scrolls sideways inside the popup; it has no role of its own.
  const scroller = selectionPopup.element().querySelector<HTMLElement>("[data-columns]");
  const before = scroller?.scrollLeft ?? 0;
  await userEvent.click(node("China"));
  const third = page.getByRole("group", { name: "Level 3", exact: true });
  await expect.element(third).toBeVisible();
  await expect.poll(() => scroller?.scrollLeft ?? 0).toBeGreaterThan(before);
  await expect
    .poll(() => {
      const view = scroller?.getBoundingClientRect();
      const column = third.element().getBoundingClientRect();
      return view !== undefined && column.left >= view.left - 1 && column.right <= view.right + 1;
    })
    .toBe(true);
  expect(changes).not.toHaveBeenCalled();
});
