import { useForm } from "@tanstack/react-form";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import {
  amount,
  blur,
  DEFAULTS,
  discount,
  harness,
  Harness,
  i18n,
  mount,
  quantity,
  readOnlyTexts,
  resetHarness,
  typeText,
  unmount,
} from "#test/number-input-form.tsx";
import type { Order } from "#test/number-input-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

beforeEach(() => {
  resetHarness();
});

it("writes finite edits at once and null on clear, and never rewrites a rounded, absent or zero value", async () => {
  await mount(<Harness />);
  // Display rounding keeps the model's precision through focus and blur.
  await expect.element(amount).toHaveValue("1.24");
  await expect.element(amount).toHaveAttribute("data-slot", "input");
  await expect.element(amount).toHaveAttribute("type", "text");
  await expect.element(amount).toHaveAttribute("placeholder", "0.00");
  await blur(amount);
  expect(harness.readValues().amount).toBe(1.239);
  // A format change reformats the model without writing it.
  await mount(<Harness decimalScale={1} />);
  await expect.element(amount).toHaveValue("1.2");
  expect(harness.readValues().amount).toBe(1.239);
  await mount(<Harness />);
  await expect.element(amount).toHaveValue("1.24");
  // A declared undefined shows empty and stays absent; zero is a value.
  await expect.element(discount).toHaveValue("");
  await blur(discount);
  expect(Object.hasOwn(harness.readValues(), "discount")).toBe(false);
  await expect.element(quantity).toHaveValue("0");
  expect(harness.readValues()).toStrictEqual(DEFAULTS);
  // Each finite edit writes its number at once; out-of-range numbers stay as typed.
  await typeText(amount, "12.5");
  expect(harness.readValues().amount).toBe(12.5);
  await typeText(quantity, "1000");
  expect(harness.readValues().quantity).toBe(1000);
  await typeText(discount, "0");
  await expect.element(discount).toHaveValue("0%");
  expect(harness.readValues().discount).toBe(0);
  // Deleting the text writes null.
  await typeText(amount, "");
  expect(harness.readValues().amount).toBeNull();
  // Programmatic values show without being written back.
  harness.setAmount(3.14159);
  await expect.element(amount).toHaveValue("3.14");
  expect(harness.readValues().amount).toBe(3.14159);
  harness.setAmount(null);
  await expect.element(amount).toHaveValue("");
  expect(harness.readValues().amount).toBeNull();
  harness.resetForm();
  await expect.element(amount).toHaveValue("1.24");
  expect(harness.readValues()).toStrictEqual(DEFAULTS);
});

it("passes slot props to the control and runs the caller's blur before the field's", async () => {
  const ref = createRef<HTMLInputElement>();
  const order: string[] = [];
  await mount(
    <Harness
      amountOnBlur={() => {
        order.push("field-blur");
        return undefined;
      }}
      control={{
        className: "caller-class",
        inputMode: "decimal",
        ref,
        // A caller may refuse a keystroke; the field keeps its value.
        isAllowed: (values) => values.value !== "13",
        onChange: () => order.push(`caller-change:${harness.readValues().amount}`),
        onBlur: () => order.push(`caller-blur:${harness.readValues().amount}`),
      }}
    />,
  );
  // The label names the input, so the association holds; its `for` is the input's id.
  const label = page.getByText("Amount", { exact: true }).element().closest("label");
  expect(label?.getAttribute("for")).toBe(amount.element().id);
  await expect.element(amount).toHaveAttribute("aria-invalid", "false");
  await expect.element(amount).toHaveClass("caller-class");
  await expect.element(amount).toHaveAttribute("inputmode", "decimal");
  expect(ref.current).toBe(amount.element());
  await typeText(amount, "13");
  expect(harness.readValues().amount).toBe(1.239);
  // react-number-format reports the value before its own change callback, so the edit is written
  // by then; Tenon composes only the blur, where the caller comes first.
  await typeText(amount, "7");
  await blur(amount);
  expect(order).toStrictEqual(["caller-change:7", "caller-blur:7", "field-blur"]);
  expect(harness.readValues().amount).toBe(7);
});

it("shows grouping, prefix, suffix and rounding when read-only, zero as written and no value as a dash", async () => {
  await mount(<Harness readOnly />);
  await expect.element(page.getByText("$1,234.50", { exact: true })).toBeVisible();
  expect(page.getByRole("textbox").elements()).toHaveLength(0);
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["1.24", empty, "0", "$1,234.50"]);
  await unmount();
  // A page-supplied display receives the raw value; non-nullable and literal leaves show only.
  function ReadOnlyPage() {
    const form = useForm({ defaultValues: { ...DEFAULTS, amount: 0, total: 0 } });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          readOnly
          renderReadOnly={({ value, name }) => `${name}=${String(value)}`}
        />
        <TenonFormNumberInput
          name="total"
          label="Total"
          readOnly
          decimalScale={2}
          fixedDecimalScale
        />
        <TenonFormNumberInput name="level" label="Level" readOnly suffix=" / 2" />
        <TenonFormNumberInput name="code" label="Code" readOnly />
        <TenonFormNumberInput name="quantity" label="Quantity" disabled />
      </TenonForm>
    );
  }
  await mount(<ReadOnlyPage />);
  await expect.element(quantity).toBeDisabled();
  expect(readOnlyTexts()).toStrictEqual(["amount=0", "0.00", "2 / 2", empty]);
});

it("keeps the sign of a negative model value when typing a minus is not allowed", async () => {
  function NegativePage() {
    const defaultValues: Order = { ...DEFAULTS, total: -5, quantity: -3 };
    const form = useForm({ defaultValues });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormNumberInput name="total" label="Total" readOnly allowNegative={false} />
        <TenonFormNumberInput name="quantity" label="Quantity" allowNegative={false} />
      </TenonForm>
    );
  }
  await mount(<NegativePage />);
  await expect.element(quantity).toHaveValue("-3");
  expect(readOnlyTexts()).toStrictEqual(["-5"]);
});

const groupingCases = [
  { separator: ".", decimal: ",", grouping: "thousand", text: "1.234.567,90" },
  { separator: ",", decimal: ".", grouping: "lakh", text: "12,34,567.90" },
  { separator: ",", decimal: ".", grouping: "wan", text: "123,4567.90" },
  // RNF 5.4.5 formats "none" like "thousand"; both modes keep the library's behaviour.
  { separator: ",", decimal: ".", grouping: "none", text: "1,234,567.90" },
] as const;
it("covers each grouping case", () => {
  expect(groupingCases).toHaveLength(4);
});
it.each(groupingCases)(
  "keeps the $grouping grouping and $decimal decimal separator across read-only toggles without changing the model",
  async ({ separator, decimal, grouping, text }) => {
    const ref = createRef<HTMLInputElement>();
    const onChange = vi.fn<() => void>();
    const onBlur = vi.fn<() => void>();
    const control = {
      decimalSeparator: decimal,
      thousandsGroupStyle: grouping,
      ref,
      onChange,
      onBlur,
    };
    await mount(<Harness thousandSeparator={separator} control={control} />);
    harness.setAmount(1234567.899);
    const values = { ...DEFAULTS, amount: 1234567.899 };
    await expect.element(amount).toHaveValue(text);
    expect(ref.current).toBe(amount.element());
    expect(harness.readValues()).toStrictEqual(values);

    await mount(<Harness thousandSeparator={separator} control={control} readOnly />);
    await expect.element(page.getByText(text, { exact: true })).toBeVisible();
    expect(readOnlyTexts()[0]).toBe(text);
    expect(ref.current).toBeNull();
    expect(harness.readValues()).toStrictEqual(values);

    await mount(<Harness thousandSeparator={separator} control={control} />);
    await expect.element(amount).toHaveValue(text);
    expect(ref.current).toBe(amount.element());
    expect(harness.readValues()).toStrictEqual(values);
    expect(onChange).not.toHaveBeenCalled();
    expect(onBlur).not.toHaveBeenCalled();
  },
);

it("accepts number leaves holding null, and others only with a literal readOnly", async () => {
  let typeCases: ReactNode;
  const isReadOnly: boolean = Math.random() > 2;
  const spread = { decimalSeparator: ",", value: 9 };
  const spreadCallback = { onValueChange: () => undefined };
  // Each invalid element exists only for the compiler; none of them renders.
  function TypeCases() {
    const form = useForm({ defaultValues: DEFAULTS });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    const editableName = isReadOnly ? "amount" : "discount";
    const nonNullableName = isReadOnly ? "amount" : "total";
    const literalName = isReadOnly ? "amount" : "level";
    const brandedName = isReadOnly ? "amount" : "code";
    const cases = (
      <>
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          readOnly={isReadOnly}
          validators={{ onChange: ({ value }) => (value === null ? "Required" : undefined) }}
          slotProps={{ control: { decimalSeparator: ",", isAllowed: () => true } }}
        />
        <TenonFormNumberInput name="discount" label="Discount" />
        <TenonFormNumberInput name="total" label="Total" readOnly />
        <TenonFormNumberInput name="level" label="Level" readOnly />
        <TenonFormNumberInput name="code" label="Code" readOnly />
        <TenonFormNumberInput name={editableName} label="Editable union" />
        <TenonFormNumberInput name={editableName} label="Editable union" readOnly={isReadOnly} />
        <TenonFormNumberInput name={nonNullableName} label="Non-nullable union" readOnly />
        <TenonFormNumberInput name={literalName} label="Literal union" readOnly />
        <TenonFormNumberInput name={brandedName} label="Branded union" readOnly />
        {/* @ts-expect-error -- Every possible name must accept a cleared null value. */}
        <TenonFormNumberInput name={nonNullableName} label="Non-nullable union" />
        {/* @ts-expect-error -- False cannot keep a mixed union read-only. */}
        <TenonFormNumberInput name={nonNullableName} label="Non-nullable union" readOnly={false} />
        <TenonFormNumberInput
          name={nonNullableName}
          label="Non-nullable union"
          // @ts-expect-error -- A runtime boolean cannot keep a mixed union read-only.
          readOnly={isReadOnly}
        />
        {/* @ts-expect-error -- Every possible name must accept every typed number. */}
        <TenonFormNumberInput name={literalName} label="Literal union" />
        {/* @ts-expect-error -- A nullable name cannot make a branded name editable. */}
        <TenonFormNumberInput name={brandedName} label="Branded union" />
        {/* @ts-expect-error -- A string leaf is not a number name. */}
        <TenonFormNumberInput name="title" label="Title" />
        {/* @ts-expect-error -- A boolean leaf is not a number name, even read-only. */}
        <TenonFormNumberInput name="isPaid" label="Paid" readOnly />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormNumberInput name="missing" label="Missing" />
        {/* @ts-expect-error -- A leaf without null cannot be cleared, so it needs a literal readOnly. */}
        <TenonFormNumberInput name="total" label="Total" />
        {/* @ts-expect-error -- A boolean readOnly could make the non-nullable leaf editable. */}
        <TenonFormNumberInput name="total" label="Total" readOnly={isReadOnly} />
        {/* @ts-expect-error -- A literal union cannot take every typed number. */}
        <TenonFormNumberInput name="level" label="Level" />
        {/* @ts-expect-error -- A branded number cannot take every typed number. */}
        <TenonFormNumberInput name="code" label="Code" />
        {/* @ts-expect-error -- Ranges belong to validators: no min. */}
        <TenonFormNumberInput name="amount" label="Amount" min={0} />
        {/* @ts-expect-error -- Ranges belong to validators: no max. */}
        <TenonFormNumberInput name="amount" label="Amount" max={10} />
        {/* @ts-expect-error -- Ranges belong to validators, in the slot too. */}
        <TenonFormNumberInput name="amount" label="Amount" slotProps={{ control: { min: 0 } }} />
        {/* @ts-expect-error -- Tenon owns the value. */}
        <TenonFormNumberInput name="amount" label="Amount" slotProps={{ control: { value: 1 } }} />
        {/* @ts-expect-error -- A predeclared object cannot carry an owned key either. */}
        <TenonFormNumberInput name="amount" label="Amount" slotProps={{ control: spread }} />
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          // @ts-expect-error -- Tenon owns the value channel, even through a spread object.
          slotProps={{ control: spreadCallback }}
        />
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          // @ts-expect-error -- The slot's ref replaces react-number-format's broad getInputRef.
          slotProps={{ control: { getInputRef: () => undefined } }}
        />
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          // @ts-expect-error -- Format props are top-level, not slot props.
          slotProps={{ control: { decimalScale: 2 } }}
        />
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          // @ts-expect-error -- A validator receives the number leaf, not a string.
          validators={{ onChange: ({ value }: { value: string }) => value }}
        />
      </>
    );
    useEffect(() => {
      typeCases = cases;
    });
    return <TenonForm form={form}>{null}</TenonForm>;
  }
  await mount(<TypeCases />);
  await expect.poll(() => typeCases).toBeDefined();
});
