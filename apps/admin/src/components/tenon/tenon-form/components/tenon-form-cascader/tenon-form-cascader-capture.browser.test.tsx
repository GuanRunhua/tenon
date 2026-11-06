import { beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  batch,
  button,
  changes,
  clear,
  columns,
  defaults,
  harness,
  main,
  mount,
  node,
  resetHarness,
} from "#test/cascader-form.tsx";
import type { CascaderPrimitive } from "#test/cascader-form.tsx";

beforeEach(() => {
  resetHarness();
});

// React runs a capture-phase handler in its own native listener, and Chromium renders its write
// before the target's handler of a trusted click or key. Base UI Checkbox toggles in the change
// event it dispatches from inside the click, so a checkbox's replacement is written in that event.

it("capture-phase native replacement cannot be dropped or bypass the current maximum", async () => {
  await mount({
    initial: { ...defaults, values: [] },
    options: [{ value: "a", label: "Alpha" }],
    max: 1,
    showSearch: false,
  });
  await userEvent.click(main);
  harness.captureValue = { value: ["legacy"] };
  await userEvent.click(node("Alpha"));
  expect(harness.read().values).toStrictEqual(["legacy"]);
  // Native setFieldValue reports its captured write; the blocked UI target adds none.
  expect(changes).toHaveBeenCalledExactlyOnceWith(["legacy"], "kept");
});

// Popup targets take their replacement through the leaf or branch checkbox's change event: a
// rendered click- or keydown-capture write retires the popup before the target handles it.
it.each(["chip-remove", "leaf-add", "leaf-remove", "branch-checkbox", "branch-cancel"] as const)(
  "%s preserves capture-updated unknown/disabled values in one complete native write",
  async (action) => {
    const start: CascaderPrimitive[] = {
      "chip-remove": [0],
      "leaf-add": [],
      "leaf-remove": [0],
      "branch-checkbox": [],
      "branch-cancel": [0, false, ""],
    }[action];
    await mount({ initial: { ...defaults, values: start }, max: 5 });
    if (action !== "chip-remove") {
      await userEvent.click(main);
      await userEvent.click(node("Asia"));
    }
    if (action === "leaf-add" || action === "leaf-remove") {
      await userEvent.click(node("China"));
    }
    const captured = [...start, "legacy", "disabled-child"];
    harness.captureValue =
      action === "chip-remove" ? { value: captured } : { value: captured, on: "change" };
    if (action === "chip-remove") {
      await userEvent.click(button("Remove Asia / China / Zero"));
    } else {
      await userEvent.click(batch(action.startsWith("leaf") ? "Zero" : "China"));
    }
    const expected: CascaderPrimitive[] = {
      "chip-remove": ["legacy", "disabled-child"],
      "leaf-add": ["legacy", "disabled-child", 0],
      "leaf-remove": ["legacy", "disabled-child"],
      "branch-checkbox": ["legacy", "disabled-child", 0, false, ""],
      "branch-cancel": ["legacy", "disabled-child"],
    }[action];
    expect(harness.read().values).toStrictEqual(expected);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([captured, expected]);
  },
);

it.each([null, undefined])(
  "capture-updated %s is current absence and never falls back to the old rendered array",
  async (value) => {
    // A maximum of 2 leaves Alpha addable to the rendered ["legacy"], so a fallback would write both.
    await mount({
      initial: { ...defaults, values: ["legacy"] },
      options: [{ value: "a", label: "Alpha" }],
      max: 2,
      showSearch: false,
    });
    await userEvent.click(main);
    harness.captureValue = { value, on: "change" };
    await userEvent.click(batch("Alpha"));
    expect(harness.read().values).toStrictEqual(["a"]);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([value, ["a"]]);
  },
);

it("explicit Clear corrects the complete capture-updated field in one UI write", async () => {
  await mount({ initial: { ...defaults, values: [0] }, allowClear: true });
  const captured: CascaderPrimitive[] = [0, "legacy", "disabled-child"];
  harness.captureValue = { value: captured };
  await userEvent.click(clear);
  expect(harness.read().values).toStrictEqual([]);
  expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([captured, []]);
});

// In Chromium the capture write commits before Clear's handler runs, and an empty value removes
// Clear, so the handler's own empty-value guard is never reached (D-675). This checks what users get.
it.each([null, undefined, []])(
  "a capture that empties the field to %s before Clear lands adds no selection write",
  async (value) => {
    await mount({ initial: { ...defaults, values: [0] }, allowClear: true });
    harness.captureValue = { value };
    await userEvent.click(clear);
    expect(harness.read().values).toStrictEqual(value);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([value]);
  },
);

it("single opening follows the capture-updated native leaf path and focus", async () => {
  await mount({ mode: "single", initial: { ...defaults, choice: 0 }, showSearch: false });
  harness.captureChoice = { value: 1 };
  await userEvent.click(main);
  // The popup moves focus to the captured leaf once it opens.
  await expect.element(node("Tokyo")).toHaveFocus();
  expect(harness.read().choice).toBe(1);
  expect(columns.elements().map((column) => column.textContent)).toStrictEqual([
    "AsiaDisabled region",
    "ChinaJapanNo enabled leaves",
    "TokyoOsaka",
  ]);
  expect(changes).toHaveBeenCalledExactlyOnceWith(1, "kept");
});
