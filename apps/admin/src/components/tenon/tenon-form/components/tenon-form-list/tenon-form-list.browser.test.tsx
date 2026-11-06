import { useForm } from "@tanstack/react-form";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  abc,
  Boundary,
  BusinessHarness,
  control,
  empty,
  fields,
  form,
  Harness,
  idsOf,
  keysOf,
  list,
  lists,
  mount,
  reported,
  resetHarness,
  row,
  rowsOf,
  state,
  unmount,
} from "#test/form-list.tsx";
import type { Model, Row, TestBinding } from "#test/form-list.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

// Rendered rows carry their key in `data-row-key`; no role reaches a row wrapper.
function renderedRows() {
  return document.querySelectorAll("[data-row-key]");
}

beforeEach(() => {
  resetHarness();
  vi.stubGlobal("reportError", reported);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("R4/R5: no-ID twins get distinct keys that never enter values; a removal keeps the survivor's key", async () => {
  await mount(<Harness initial={empty} />);
  const supplied: Row = { name: "same" };
  const first = list().add(supplied);
  const second = list().add({ name: "same" });
  expect(first).toStrictEqual({ key: first?.key, index: 0, value: supplied });
  expect(second?.index).toBe(1);
  expect(first?.value).toBe(supplied);
  expect(rowsOf()).toStrictEqual([{ name: "same" }, { name: "same" }]);
  await expect.poll(keysOf).toHaveLength(2);
  row(0).remove();
  await expect.poll(keysOf).toStrictEqual([second?.key]);
  expect(first?.key).not.toBe(second?.key);
});

it("R4: assigning an ID to a current row keeps its key", async () => {
  await mount(<Harness initial={{ items: [{ name: "a" }, { name: "b" }], lines: [] }} />);
  const before = keysOf();
  const binding = list();
  form().setFieldValue("items[0].id", 7);
  // The List has rendered the change once it publishes a new binding.
  await expect.poll(() => list()).not.toBe(binding);
  expect(keysOf()).toStrictEqual(before);
});

it("R4: known IDs keep keys across a different-length reset; unidentified rows get fresh keys", async () => {
  await mount(
    <Harness
      initial={{
        items: [{ id: 7, name: "a" }, { id: 9, name: "b" }, { name: "c" }],
        lines: [],
      }}
    />,
  );
  const [k7, k9, kc] = keysOf();
  form().reset({
    items: [
      { id: 9, name: "b2" },
      { id: 7, name: "a2" },
    ],
    lines: [],
  });
  await expect.poll(keysOf).toStrictEqual([k9, k7]);
  form().reset({ items: [{ name: "x" }], lines: [] });
  await expect.poll(keysOf).toHaveLength(1);
  expect(keysOf()).not.toContain(kc);
  expect([k7, k9]).not.toContain(keysOf()[0]);
});

it("R3: zero and numeric/string IDs are distinct valid identities that follow an external reorder", async () => {
  await mount(
    <Harness
      initial={{
        items: [
          { id: 0, name: "zero" },
          { id: 1, name: "n" },
          { id: "1", name: "s" },
        ],
        lines: [],
      }}
    />,
  );
  const [k0, k1, ks] = keysOf();
  expect(new Set([k0, k1, ks]).size).toBe(3);
  form().setFieldValue("items", [
    { id: "1", name: "s" },
    { id: 0, name: "zero" },
    { id: 1, name: "n" },
  ]);
  await expect.poll(keysOf).toStrictEqual([ks, k0, k1]);
  expect(reported).not.toHaveBeenCalled();
});

it("Q39: invalid and duplicate IDs are reported once and still render with distinct keys", async () => {
  await mount(
    <Harness
      initial={{
        items: [
          { id: "", name: "a" },
          { id: Number.NaN, name: "b" },
          { id: Number.POSITIVE_INFINITY, name: "c" },
          { id: "x", name: "d" },
          { id: "x", name: "e" },
        ],
        lines: [],
      }}
    />,
  );
  expect(reported.mock.calls.map(([error]) => String(error))).toStrictEqual([
    "Error: TenonFormList: items[0] has an invalid row key",
    "Error: TenonFormList: items[1] has an invalid row key",
    "Error: TenonFormList: items[2] has an invalid row key",
    "Error: TenonFormList: items[4] repeats row key x",
  ]);
  expect(new Set(keysOf()).size).toBe(5);
  expect(renderedRows()).toHaveLength(5);
  // An unrelated edit clones the array without a new problem, so nothing is reported again.
  form().setFieldValue("items[3].name", "d2");
  await expect.poll(() => renderedRows()[3]?.textContent).toMatch(/d2$/);
  expect(reported).toHaveBeenCalledTimes(4);
});

it("R3: a member rowKey and a resolver rowKey both drive identity", async () => {
  const initial: Model = {
    items: [
      { name: "a", sku: "S1" },
      { name: "b", sku: "S2" },
    ],
    lines: [],
  };
  const swapped = [
    { name: "b", sku: "S2" },
    { name: "a", sku: "S1" },
  ];
  await mount(<Harness initial={initial} rowKey="sku" />);
  const [s1, s2] = keysOf();
  form().setFieldValue("items", swapped);
  await expect.poll(keysOf).toStrictEqual([s2, s1]);
  await unmount();
  await mount(
    <Harness initial={initial} rowKey={(entry) => (entry.sku ? `sku:${entry.sku}` : undefined)} />,
  );
  const [f1, f2] = keysOf();
  form().setFieldValue("items", swapped);
  await expect.poll(keysOf).toStrictEqual([f2, f1]);
});

it("R6: stale helpers act on their live row by key or do nothing", async () => {
  await mount(<Harness initial={abc} />);
  const [a, b] = [row(0), row(1)];
  a.remove();
  await expect.poll(keysOf).toHaveLength(2);
  a.remove();
  expect(idsOf()).toStrictEqual(["B", "C"]);
  b.moveTo(1);
  expect(idsOf()).toStrictEqual(["C", "B"]);
  await expect.poll(() => list().rows[1]?.key).toBe(b.key);
  b.remove();
  expect(idsOf()).toStrictEqual(["C"]);
});

it("R6/R9: readOnly and disabled Lists ignore every structural action", async () => {
  const cases = [{ readOnly: true }, { disabled: true }];
  expect(cases).toHaveLength(2);
  for (const flags of cases) {
    await mount(<Harness initial={abc} {...flags} />);
    const before = rowsOf();
    let added: ReturnType<TestBinding["add"]> = { key: "unset", index: -1, value: { name: "x" } };
    added = list().add({ name: "d" });
    row(0).remove();
    row(0).moveTo(2);
    expect(added).toBeUndefined();
    expect(rowsOf()).toBe(before);
    await unmount();
  }
  expect(lists.size).toBe(1);
});

it("R6: invalid destinations throw before any write; a same-position move writes nothing", async () => {
  await mount(<Harness initial={abc} />);
  const before = rowsOf();
  const first = row(0);
  expect(() => first.moveTo(3)).toThrow(RangeError);
  expect(() => first.moveTo(-1)).toThrow(RangeError);
  expect(() => first.moveTo(0.5)).toThrow(RangeError);
  first.moveTo(0);
  expect(rowsOf()).toBe(before);
});

it("Q39: a second List on the same form and path throws a configuration error", async () => {
  await mount(
    <Boundary>
      <Harness initial={abc} second />
    </Boundary>,
  );
  await expect
    .poll(() => String(state.caughtError))
    .toBe('Error: TenonFormList: "items" already has a List on this form');
});

it("R7/Q37: under StrictMode one List registers once, and shifted rows keep their errors", async () => {
  await mount(
    <StrictMode>
      <Boundary>
        <Harness
          initial={{
            items: [
              { id: "A", name: "bad-a" },
              { id: "B", name: "ok" },
              { id: "C", name: "bad-c" },
            ],
            lines: [],
          }}
        />
      </Boundary>
    </StrictMode>,
  );
  expect(state.caughtError).toBeUndefined();
  const [ka, kb, kc] = keysOf();
  control(fields, ka).blur();
  control(fields, kc).blur();
  await expect.poll(() => control(fields, kc).snapshot().errors).toStrictEqual(["error-bad-c"]);
  row(0).moveTo(2);
  await expect.poll(keysOf).toStrictEqual([kb, kc, ka]);
  await expect
    .poll(() => [ka, kb, kc].map((key) => control(fields, key).snapshot().errors))
    .toStrictEqual([["error-bad-a"], [], ["error-bad-c"]]);
  expect(idsOf()).toStrictEqual(["B", "C", "A"]);
});

it("R7: a changed path starts a new lifetime; old helpers do nothing and keys are new", async () => {
  const initial: Model = { items: abc.items, lines: [{ id: "A", name: "line-a" }] };
  await mount(<Harness initial={initial} name="items" />);
  const oldKeys = keysOf();
  const oldFirst = row(0);
  await mount(<Harness initial={initial} name="lines" />);
  await expect.poll(keysOf).toHaveLength(1);
  oldFirst.remove();
  expect(rowsOf()).toHaveLength(3);
  expect(form().getFieldValue("lines")).toHaveLength(1);
  expect(oldKeys).not.toContain(keysOf()[0]);
});

it("R6: helpers from an unmounted List do nothing", async () => {
  await mount(<Harness initial={abc} />);
  const first = row(0);
  const owningForm = form();
  await unmount();
  first.remove();
  expect(owningForm.getFieldValue("items")).toHaveLength(3);
});

it("R9: a List without a label renders no label region and names no group", async () => {
  await mount(<BusinessHarness initial={{ items: [{ id: "A", name: "a" }] }} />);
  // The field wrapper, its label region and the rows' group are data-attribute and class
  // structures that no role reaches as a whole.
  const field = document.querySelector('[data-form-name="items"]');
  expect(field?.querySelector(":scope > .tenon-form-label-region")).toBeNull();
  expect(field?.querySelectorAll(":scope > *")).toHaveLength(1);
  expect(field?.querySelector('[role="group"]')?.hasAttribute("aria-labelledby")).toBe(false);
  await unmount();
  await mount(<BusinessHarness initial={{ items: [] }} label="Lines" />);
  // The empty rows' group has no height, so it is present rather than visible.
  await expect.element(page.getByRole("group", { name: "Lines", exact: true })).toBeInTheDocument();
});

it("R9: an ordinary field without a label keeps its label region", async () => {
  function Unlabelled() {
    const unlabelledForm = useForm({ defaultValues: { note: "" } });
    const { TenonFormItem } = useTenonFormFields(unlabelledForm);
    return (
      <TenonForm form={unlabelledForm}>
        <TenonFormItem name="note" label="">
          {({ controlProps }) => <input {...controlProps} />}
        </TenonFormItem>
      </TenonForm>
    );
  }
  await mount(<Unlabelled />);
  await expect.element(page.getByRole("textbox")).toBeVisible();
  const field = document.querySelector('[data-form-name="note"]');
  expect(field?.querySelector(":scope > .tenon-form-label-region")).not.toBeNull();
});

it("R9: the label names the rows' group, and array errors follow the rows and take focus", async () => {
  await mount(<Harness initial={empty} />);
  // The rows' group carries the form's invalid marker, which the form's focus order reads.
  const element = document.querySelector<HTMLElement>('[role="group"][data-form-invalid]');
  if (!element) {
    throw new Error("Missing rows group");
  }
  const group = page.elementLocator(element);
  await expect.element(group).toHaveAccessibleName(/Items/);
  await expect.element(group).toHaveAccessibleDescription("One row per item");
  await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));
  const error = page.getByText("At least one row", { exact: true });
  await expect.element(error).toBeVisible();
  // Description and array errors sit below the rows, in the control group's order.
  expect(element.compareDocumentPosition(error.element())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await expect.element(group).toHaveAttribute("data-form-invalid", "true");
  await expect.element(group).toHaveFocus();
});

it("R9: read-only still composes the row members, which inherit it unless they override", async () => {
  await mount(<Harness initial={abc} readOnly />);
  expect(renderedRows()).toHaveLength(3);
  expect(
    document.querySelectorAll('[data-form-name^="items["] .tenon-form-read-only'),
  ).toHaveLength(3);
  expect(list().readOnly).toBe(true);
});

it("Q27: hidden keeps the values, registration, keys and array rules without rendering rows", async () => {
  await mount(<Harness initial={abc} />);
  const keys = keysOf();
  await mount(<Harness initial={abc} hidden />);
  await expect.poll(() => renderedRows().length).toBe(0);
  expect(form().getFieldInfo("items").instance).not.toBeNull();
  form().setFieldValue("items", []);
  await form().handleSubmit();
  expect(form().getFieldMeta("items")?.errors).toStrictEqual(["At least one row"]);
  // Fresh objects with known IDs: the keys kept while hidden correlate them again.
  form().setFieldValue(
    "items",
    abc.items.map((entry) => ({ ...entry })),
  );
  await mount(<Harness initial={abc} />);
  await expect.poll(idsOf).toStrictEqual(["A", "B", "C"]);
  await expect.poll(keysOf).toStrictEqual(keys);
});
