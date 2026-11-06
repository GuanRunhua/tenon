import { beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  button,
  changes,
  columns,
  harness,
  main,
  more,
  mount,
  node,
  overflowPopup,
  resetHarness,
  results,
  search,
  selectionPopup,
  update,
} from "#test/cascader-form.tsx";
import type { Model } from "#test/cascader-form.tsx";

beforeEach(() => {
  resetHarness();
});

async function openPath() {
  await userEvent.click(main);
  await userEvent.click(node("Asia"));
  await userEvent.click(node("China"));
}

it("repeated equal semantic reset clears actual query/navigation and preserves absent model", async () => {
  await mount({}, true);
  for (let repeat = 0; repeat < 3; repeat++) {
    await openPath();
    await userEvent.fill(search, "Zero");
    await userEvent.click(button("Reset"));
    await expect.element(selectionPopup).not.toBeInTheDocument();
    expect(Object.hasOwn(harness.read(), "values")).toBe(false);
    await userEvent.click(main);
    await expect.element(search).toHaveValue("");
    expect(columns.elements()).toHaveLength(1);
    await expect.element(search).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(selectionPopup).not.toBeInTheDocument();
  }
  expect(changes).not.toHaveBeenCalled();
});
it("observable direct native reset clears view and permitted silent reset may retain it", async () => {
  await mount();
  await openPath();
  await userEvent.click(node("Zero"));
  await userEvent.fill(search, "China");
  harness.reset();
  await expect.element(selectionPopup).not.toBeInTheDocument();
  expect(Object.hasOwn(harness.read(), "values")).toBe(false);
  await userEvent.click(main);
  await userEvent.fill(search, "Japan");
  harness.reset();
  // An unobservable reset changes nothing to render; the open view keeps its query.
  await expect.element(selectionPopup).toBeVisible();
  await expect.element(search).toHaveValue("Japan");
  expect(changes).toHaveBeenCalledTimes(1);
});
it("own selections, unrelated fields and legitimate target meta preserve active query", async () => {
  await mount();
  await userEvent.click(main);
  await userEvent.fill(search, "Japan");
  harness.unrelated();
  harness.meta();
  await expect.poll(() => harness.read().nested.notes).toBe("kept!");
  await expect.element(search).toHaveValue("Japan");
  await userEvent.click(results.first());
  await expect.element(search).toHaveValue("Japan");
  expect(harness.read().values).toStrictEqual([1]);
});
it("rebind/search flags/disabled close or clear local view without selection writes", async () => {
  await mount();
  await openPath();
  await userEvent.fill(search, "China");
  await update({ name: "secondValues" });
  await expect.element(selectionPopup).not.toBeInTheDocument();
  expect(Object.hasOwn(harness.read(), "secondValues")).toBe(false);
  await userEvent.click(main);
  await expect.element(search).toHaveValue("");
  await userEvent.fill(search, "Japan");
  await update({ name: "secondValues", showSearch: false });
  await expect.element(search).not.toBeInTheDocument();
  expect(columns.elements()).toHaveLength(1);
  await update({ name: "secondValues", disabled: true });
  await expect.element(selectionPopup).not.toBeInTheDocument();
  expect(changes).not.toHaveBeenCalled();
});
it("manual target touched clearing retires view without claiming reset-origin detection", async () => {
  await mount();
  await openPath();
  await userEvent.fill(search, "China");
  harness.meta();
  await expect.element(search).toHaveValue("China");
  harness.clearTouched();
  await expect.element(selectionPopup).not.toBeInTheDocument();
  expect(Object.hasOwn(harness.read(), "values")).toBe(false);
  expect(changes).not.toHaveBeenCalled();
});
it("readonly and disabled transitions close panels and readonly can reopen only viewing", async () => {
  const initial: Model = { nested: { notes: "kept" }, values: [0, false] };
  await mount({ initial, maxTagCount: 0 });
  await userEvent.click(main);
  await userEvent.fill(search, "China");
  await update({ initial, maxTagCount: 0, readOnly: true });
  await expect.element(selectionPopup).not.toBeInTheDocument();
  await userEvent.click(more(2));
  await expect.element(overflowPopup).toBeVisible();
  await update({ initial, maxTagCount: 0, readOnly: true, disabled: true });
  await expect.element(overflowPopup).not.toBeInTheDocument();
  await expect.element(more(2)).toBeDisabled();
  expect(changes).not.toHaveBeenCalled();
});
