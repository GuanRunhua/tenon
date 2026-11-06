import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  change,
  changed,
  checkbox,
  clear,
  composite,
  errorText,
  harness,
  i18n,
  mount,
  resetHarness,
  seed,
  submitted,
} from "#test/checkbox-group-form.tsx";

beforeEach(() => {
  resetHarness();
});

// Clicks a disabled control as a pointer does; Playwright would otherwise wait for it to enable.
async function forceClick(label: string) {
  await userEvent.click(checkbox(label), { force: true });
}

it("bulk coverage ignores retained values and duplicates, and writes complete arrays once", async () => {
  await mount();
  seed(["legacy", "a", "a", "d"]);
  await expect.element(checkbox("Select all")).toBePartiallyChecked();
  await userEvent.click(checkbox("Select all"));
  expect(harness.getValue()).toStrictEqual(["legacy", "a", "a", "d", "b", "c"]);
  expect(changed).toHaveBeenCalledTimes(1);
  await expect.element(checkbox("Select all")).toBeChecked();
  await userEvent.click(checkbox("Select all"));
  expect(harness.getValue()).toStrictEqual(["legacy", "d"]);
  expect(changed).toHaveBeenCalledTimes(2);
  await userEvent.click(checkbox("Select all"));
  expect(harness.getValue()).toStrictEqual(["legacy", "d", "a", "b", "c"]);
});
it("keeps semantic enabled scope when unchecked controls are quota-disabled", async () => {
  await mount({ max: 2 });
  seed(["a", "b"]);
  await expect.element(checkbox("Gamma")).toHaveAttribute("data-disabled");
  await expect.element(checkbox("Select all")).toBePartiallyChecked();
  await expect.element(checkbox("Select all")).toHaveAttribute("data-disabled");
  await forceClick("Select all");
  await expect.element(page.getByText(/Select all would exceed/)).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
  await userEvent.click(checkbox("Alpha"));
  expect(harness.getValue()).toStrictEqual(["b"]);
  await expect.element(checkbox("Gamma")).not.toHaveAttribute("data-disabled");
});
it("bulk maximum projects all retained distinct values atomically", async () => {
  await mount({ max: 3 });
  seed(["legacy", "legacy", "d"]);
  await expect.element(checkbox("Select all")).toHaveAttribute("data-disabled");
  await forceClick("Select all");
  expect(harness.getValue()).toStrictEqual(["legacy", "legacy", "d"]);
  expect(changed).not.toHaveBeenCalled();
  await change({ max: 5 });
  await userEvent.click(checkbox("Select all"));
  expect(harness.getValue()).toStrictEqual(["legacy", "legacy", "d", "a", "b", "c"]);
  expect(changed).toHaveBeenCalledTimes(1);
  await change({ max: 1 });
  await expect.element(checkbox("Select all")).toBeChecked();
  await expect.element(checkbox("Select all")).not.toHaveAttribute("data-disabled");
  await userEvent.click(checkbox("Select all"));
  expect(harness.getValue()).toStrictEqual(["legacy", "legacy", "d"]);
});
it("preserves values through option reorder/removal/disable without synthetic writes", async () => {
  await mount();
  seed(["a", "b", "legacy", "a"]);
  await change({
    options: [
      { value: "b", label: "Beta", disabled: true },
      { value: "a", label: "Alpha" },
    ],
  });
  expect(harness.getValue()).toStrictEqual(["a", "b", "legacy", "a"]);
  expect(changed).not.toHaveBeenCalled();
  await userEvent.click(checkbox("Alpha"));
  expect(harness.getValue()).toStrictEqual(["b", "legacy"]);
  await change({ options: [] });
  await expect.element(page.getByText(i18n.t("form.checkboxGroup.noOptions"))).toBeVisible();
  await expect.element(page.getByText(/legacy/)).toBeVisible();
  await expect.element(clear).toBeEnabled();
});
it("clear is an independent one-write action and minimum validates instead of preventing it", async () => {
  await mount({ min: 1 });
  await expect.element(clear).toHaveAttribute("type", "button");
  await expect.element(clear).toBeDisabled();
  seed(["d", "legacy", "a", "a"]);
  await userEvent.click(clear);
  expect(harness.getValue()).toStrictEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
  await harness.direct();
  expect(submitted).not.toHaveBeenCalled();
  expect(errorText()).toContain("at least 1");
  await userEvent.click(checkbox("Alpha"));
  await expect.poll(errorText).not.toContain("at least 1");
  await harness.direct();
  expect(submitted).toHaveBeenCalledTimes(1);
});
it("max zero forbids additions but preserves and reports external excess", async () => {
  await mount({ max: 0 });
  await expect.element(checkbox("Alpha")).toHaveAttribute("data-disabled");
  await forceClick("Alpha");
  expect(harness.getValue()).toBeUndefined();
  seed(["legacy", "legacy"]);
  expect(harness.getValue()).toStrictEqual(["legacy", "legacy"]);
  await harness.direct();
  expect(submitted).not.toHaveBeenCalled();
  expect(errorText()).toContain("no more than 0");
  await userEvent.click(clear);
  await harness.direct();
  expect(submitted).toHaveBeenCalledTimes(1);
});
it("does not show initial redness, and prop changes never touch or rewrite the model", async () => {
  await mount({ min: 1 });
  await expect.element(composite).toBeVisible();
  expect(harness.isTouched()).toBe(false);
  expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  await change({ min: 2 });
  expect(harness.isTouched()).toBe(false);
  expect(harness.getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
});
it("readonly keeps original React labels once, raw unmatched falsy values, duplicate feedback and custom raw model", async () => {
  await mount({ readOnly: true });
  seed(["b", "b", 0, false, "", "a"]);
  const beta = page.getByText("Beta", { exact: true });
  await expect.element(beta).toBeVisible();
  expect(beta.elements()).toHaveLength(1);
  expect(beta.element().tagName).toBe("STRONG");
  for (const value of ["0", "false", '""']) {
    await expect
      .element(page.getByText(i18n.t("form.unmatchedSelection", { value }), { exact: true }))
      .toBeVisible();
  }
  await expect
    .element(page.getByText(i18n.t("form.checkboxGroup.duplicates"), { exact: true }))
    .toBeVisible();
  expect(page.getByRole("checkbox").elements()).toHaveLength(0);
  expect(page.getByRole("button", { name: "Clear selection" }).elements()).toHaveLength(0);
  await change({ customReadonly: true });
  await expect.element(page.getByText('["b","b",0,false,"","a"]', { exact: true })).toBeVisible();
});
it("empty and all-disabled scopes are unchecked and nonoperable", async () => {
  await mount({ options: [] });
  await expect.element(checkbox("Select all")).not.toBeChecked();
  await expect.element(checkbox("Select all")).toHaveAttribute("data-disabled");
  await change({ options: [{ value: "d", label: "Disabled", disabled: true }] });
  seed(["d"]);
  await expect.element(checkbox("Disabled")).toBeChecked();
  await expect.element(checkbox("Select all")).not.toBeChecked();
  await expect.element(checkbox("Select all")).toHaveAttribute("data-disabled");
});
it("Provider/Form/field orientation merges leaves and explicit undefined inherits", async () => {
  await mount();
  // Options stack in a column when vertical and share a row when horizontal.
  async function expectOrientation(orientation: "horizontal" | "vertical") {
    await expect.element(composite).toHaveAttribute("data-orientation", orientation);
    const alpha = checkbox("Alpha").element().getBoundingClientRect();
    const beta = checkbox("Beta").element().getBoundingClientRect();
    const sharesRow = beta.top === alpha.top && beta.left > alpha.right;
    const stacks = beta.top > alpha.bottom;
    expect({ sharesRow, stacks }).toStrictEqual({
      sharesRow: orientation === "horizontal",
      stacks: orientation === "vertical",
    });
  }
  await expectOrientation("vertical");
  await change({ providerOrientation: "horizontal" });
  await expectOrientation("horizontal");
  await change({ formOrientation: "vertical" });
  await expectOrientation("vertical");
  await change({ orientation: "horizontal" });
  await expectOrientation("horizontal");
  await change({ orientation: undefined });
  await expectOrientation("vertical");
  await change({ formOrientation: undefined });
  await expectOrientation("horizontal");
  expect(document.querySelector("form")?.hasAttribute("checkboxGroup")).toBe(false);
  expect(harness.getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
});
it("unknown, disabled and duplicate feedback adds no membership or dedup submission rule", async () => {
  await mount();
  seed(["legacy", "a", "a", "d"]);
  await harness.direct();
  expect(submitted).toHaveBeenCalledTimes(1);
  expect(harness.getValue()).toStrictEqual(["legacy", "a", "a", "d"]);
  expect(changed).not.toHaveBeenCalled();
});
