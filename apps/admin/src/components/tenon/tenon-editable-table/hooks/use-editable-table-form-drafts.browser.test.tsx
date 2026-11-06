import { beforeEach, expect, it } from "vite-plus/test";

import {
  ENTRY,
  feedback,
  field,
  capture,
  input,
  OTHER,
  pressSaveKeepingFocus,
  renderRow,
  requestSave,
  resetHarness,
  save,
  summary,
  type,
} from "#test/editable-row-form.tsx";
import type { WriteModel } from "#test/editable-row-form.tsx";

beforeEach(() => {
  resetHarness();
});

it("uses native current values and equality to reject unchanged and reverted saves", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  await expect.element(save).toBeDisabled();
  await requestSave();
  await type("name", "Changed");
  await expect.element(save).toBeEnabled();
  await type("name", "Entry");
  await expect.element(save).toBeDisabled();
  await requestSave();
  expect(writes).toStrictEqual([]);
});

it("preserves actual field nodes, shown errors, entry baseline and local draft across same-ID refresh/retention/reappearance", async () => {
  await renderRow();
  await type("name", "Draft name");
  await type("budget", "-");
  const node = input("budget");
  // The blocked save shows the unfinished draft's error on its field.
  await requestSave();
  await expect.element(field("budget")).toHaveAttribute("aria-invalid", "true");
  const error = feedback("budget");
  expect(error).not.toBe("");
  await renderRow({ entry: { ...ENTRY, name: "Server changed", budget: 100 }, items: [OTHER] });
  await expect
    .poll(() => document.querySelector('[data-row="a"]')?.getAttribute("data-retained"))
    .toBe("true");
  expect(document.querySelector('[data-count="server"]')?.textContent).toBe("1");
  expect(input("budget")).toBe(node);
  expect(node.value).toBe("-");
  expect(node.getAttribute("aria-invalid")).toBe("true");
  expect(feedback("budget")).toBe(error);
  expect(input("name").value).toBe("Draft name");
  expect(capture().form.store.get().values.name).toBe("Draft name");
  await renderRow({
    entry: { ...ENTRY, name: "Latest read" },
    items: [OTHER, { ...ENTRY, name: "Latest read" }],
  });
  await expect
    .poll(() => document.querySelector('[data-row="a"]')?.getAttribute("data-retained"))
    .toBe("false");
  expect(document.querySelectorAll('[data-row="a"]')).toHaveLength(1);
  expect(input("budget")).toBe(node);
  expect(node.value).toBe("-");
  await type("budget", "7");
  await type("name", "Entry");
  // Back at the entry's values, not the newer reads', so there is nothing to save.
  await expect.element(save).toBeDisabled();
});

it("blocks actual unfinished NumberInput draft before native attempt or business write", async () => {
  const writes: WriteModel[] = [];
  let validations = 0;
  await renderRow({
    onWrite: (value) => writes.push(value),
    onValidate: () => {
      validations += 1;
    },
  });
  await type("budget", "-");
  await expect.element(field("budget")).toHaveValue("-");
  expect(capture().form.store.get().values.budget).toBe(7);
  await expect.element(save).toBeEnabled();
  await requestSave();
  expect(validations).toBe(0);
  expect(writes).toStrictEqual([]);
  await expect.element(field("budget")).toHaveAttribute("aria-invalid", "true");
});

it("enables Save for an already-touched reverted numeric draft and uses actual Form draft preflight", async () => {
  const writes: WriteModel[] = [];
  let validations = 0;
  await renderRow({
    onWrite: (value) => writes.push(value),
    onValidate: () => {
      validations += 1;
    },
  });
  await type("budget", "9");
  await type("budget", "7");
  await expect.element(save).toBeDisabled();
  const values = capture().form.store.get().values;
  await type("budget", "-");
  await expect.element(field("budget")).toHaveValue("-");
  expect(capture().form.store.get().values).toBe(values);
  await expect.element(save).toBeEnabled();
  await pressSaveKeepingFocus();
  await expect.element(field("budget")).toHaveAttribute("aria-invalid", "true");
  expect(validations).toBe(0);
  expect(writes).toStrictEqual([]);
  expect(feedback("budget")).not.toBe("");
});

it("observes further local-only numeric input and reversion to clean without a copied canonical value", async () => {
  await renderRow();
  await type("budget", "9");
  await type("budget", "7");
  await expect.element(save).toBeDisabled();
  const values = capture().form.store.get().values;
  await type("budget", "-");
  await type("budget", "-.");
  await expect.element(field("budget")).toHaveValue("-.");
  expect(capture().form.store.get().values).toBe(values);
  await expect.element(save).toBeEnabled();
  await type("budget", "7");
  await expect.element(save).toBeDisabled();
  await type("budget", ".");
  await expect.element(save).toBeEnabled();
  expect(capture().form.store.get().values.budget).toBe(7);
  await type("budget", "7");
  await expect.element(save).toBeDisabled();
});

it("keeps invalid values and actual generated field/error associations after a blocked submit", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  await type("name", "");
  await requestSave();
  expect(writes).toStrictEqual([]);
  await expect.element(field("name")).toHaveAttribute("aria-invalid", "true");
  await expect.element(field("name")).toHaveValue("");
  expect(feedback("name")).toMatch(/Name required/);
  expect(document.querySelector('[data-completed="true"]')).toBeNull();
  // The failure shows at its field, so the summary stays empty.
  expect(summary()).toBe("");
});
