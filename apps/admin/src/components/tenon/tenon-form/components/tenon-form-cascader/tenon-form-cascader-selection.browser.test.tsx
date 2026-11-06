import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  batch,
  button,
  changes,
  clear,
  columns,
  defaults,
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
  submits,
  update,
} from "#test/cascader-form.tsx";
import type { CascaderNode } from "#test/cascader-form.tsx";

beforeEach(() => {
  resetHarness();
});

async function openPath() {
  await userEvent.click(main);
  await userEvent.click(node("Asia"));
  await userEvent.click(node("China"));
}

it("positions a tall chip group from the main action vertically while retaining field width", async () => {
  await mount({ initial: { ...defaults, values: [0, false, "", 1] } });
  await userEvent.click(main);
  await expect.element(selectionPopup).toBeVisible();
  // The chip group and the anchor variables have no role; Base UI's positioner carries the
  // variables it computed from the virtual anchor.
  const control = document.querySelector<HTMLElement>(".tenon-cascader-control");
  const positioner = selectionPopup.element().parentElement;
  function anchor() {
    return {
      width: positioner?.style.getPropertyValue("--anchor-width"),
      height: positioner?.style.getPropertyValue("--anchor-height"),
    };
  }
  function expected() {
    return {
      width: `${control?.getBoundingClientRect().width}px`,
      height: `${main.element().getBoundingClientRect().height}px`,
    };
  }
  await expect.poll(anchor).toStrictEqual(expected());
  expect(control?.getBoundingClientRect().height).toBeGreaterThan(
    main.element().getBoundingClientRect().height,
  );
  await expect.element(main).toHaveAttribute("aria-controls", selectionPopup.element().id);
  await expect
    .element(selectionPopup)
    .toHaveAttribute("aria-labelledby", main.element().getAttribute("aria-labelledby") ?? "");
  // A narrower viewport resizes the field; the popup follows the field's new width.
  const before = anchor().width;
  await page.viewport(360, 896);
  await expect.poll(() => anchor().width).not.toBe(before);
  await expect.poll(anchor).toStrictEqual(expected());
  expect(changes).not.toHaveBeenCalled();
});
it("writes mixed primitives exactly once per full operation and retains multiple query", async () => {
  await mount();
  await userEvent.click(main);
  await userEvent.fill(search, "China");
  for (const text of ["Zero", "False", "Empty"]) {
    await userEvent.click(results.filter({ hasText: text }));
  }
  expect(harness.read().values).toStrictEqual([0, false, ""]);
  expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([
    [0],
    [0, false],
    [0, false, ""],
  ]);
  await expect.element(search).toHaveValue("China");
  expect(submits).not.toHaveBeenCalled();
});
it("single selection stores original scalar and displays complete original React paths", async () => {
  await mount({ mode: "single" });
  await openPath();
  await userEvent.click(node("Zero"));
  expect(harness.read().choice).toBe(0);
  expect(changes).toHaveBeenCalledTimes(1);
  // The path keeps the options' own React label elements.
  expect(main.element().querySelector("strong")?.textContent).toBe("Asia");
  expect(main.element().querySelector("em")?.textContent).toBe("Zero");
  await expect.element(selectionPopup).not.toBeInTheDocument();
});
it("branch expansion is separate from atomic quota-limited batch", async () => {
  await mount({ max: 2 });
  await userEvent.click(main);
  await userEvent.click(node("Asia"));
  await expect.element(batch("China")).toHaveAttribute("data-disabled");
  // A pointer press on the quota-disabled checkbox; Playwright would otherwise wait for it.
  await userEvent.click(batch("China"), { force: true });
  expect(changes).not.toHaveBeenCalled();
  await userEvent.click(node("China"));
  await expect.poll(() => columns.elements()).toHaveLength(3);
  await update({ max: 3 });
  await userEvent.click(batch("China"));
  expect(harness.read().values).toStrictEqual([0, false, ""]);
  expect(changes).toHaveBeenCalledTimes(1);
  await userEvent.click(batch("China"));
  expect(harness.read().values).toStrictEqual([]);
  expect(changes).toHaveBeenCalledTimes(2);
});
it("protects disabled ancestry through summary and explicitly removes all anomaly copies only", async () => {
  await mount({
    initial: { ...defaults, values: ["disabled-child", "missing", "missing", "Asia", 0] },
    maxTagCount: 1,
    allowClear: true,
  });
  await expect.element(more(3)).toBeVisible();
  expect(page.getByRole("button", { name: /^Remove .*Disabled child/ }).elements()).toHaveLength(0);
  await userEvent.click(more(3));
  await expect.element(overflowPopup.getByText(/Not in current options/)).toBeVisible();
  await expect.element(overflowPopup.getByText(/No longer a leaf/)).toBeVisible();
  await userEvent.click(button("Remove missing"));
  expect(harness.read().values).toStrictEqual(["disabled-child", "Asia", 0]);
  expect(changes).toHaveBeenCalledTimes(1);
  await userEvent.click(clear);
  expect(harness.read().values).toStrictEqual([]);
  expect(changes).toHaveBeenCalledTimes(2);
});
it("tree replacement updates rich paths without writes and repairs valid browse prefix", async () => {
  await mount({ initial: { ...defaults, values: [0] } });
  await openPath();
  changes.mockClear();
  const replacement: readonly CascaderNode[] = [
    {
      value: "Asia",
      label: "Asia renamed",
      children: [{ value: "JP", label: "Japan", children: [{ value: 0, label: "Zero moved" }] }],
    },
  ];
  await update({ options: replacement });
  await expect.element(page.getByText(/Asia renamed \/ Japan \/ Zero moved/).first()).toBeVisible();
  expect(columns.elements()).toHaveLength(2);
  expect(harness.read().values).toStrictEqual([0]);
  expect(changes).not.toHaveBeenCalled();
});
it("readonly overflow remains viewable with original paths and no removal controls", async () => {
  await mount({
    initial: { ...defaults, values: [0, false, ""] },
    readOnly: true,
    maxTagCount: 0,
    allowClear: true,
  });
  expect(document.querySelector("[data-form-composite]")).toBeNull();
  await userEvent.click(more(3));
  await expect.element(overflowPopup).toBeVisible();
  expect(overflowPopup.element().querySelector("strong")?.textContent).toBe("Asia");
  expect(overflowPopup.element().querySelector("em")?.textContent).toBe("Zero");
  expect(page.getByRole("button", { name: /^Remove / }).elements()).toHaveLength(0);
  expect(changes).not.toHaveBeenCalled();
});
it("ordinary search renders every matching leaf without truncation at measured bounded scale", async () => {
  const options: readonly CascaderNode[] = Array.from({ length: 10 }, (_, branch) => ({
    value: `branch-${branch}`,
    label: `Group ${branch}`,
    children: Array.from({ length: 20 }, (_, leaf) => ({
      value: `leaf-${branch}-${leaf}`,
      label: `Leaf ${branch} ${leaf}`,
    })),
  }));
  await mount({ options });
  await userEvent.click(main);
  await userEvent.fill(search, "Leaf");
  await expect.poll(() => results.elements()).toHaveLength(200);
  expect(Object.hasOwn(harness.read(), "values")).toBe(false);
  expect(changes).not.toHaveBeenCalled();
});
