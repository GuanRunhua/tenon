import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormNumberInputProps } from "#/components/tenon/tenon-form/types/tenon-form-fields.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonFormNumberInput tests: an order form with an editable
// Amount whose validators a test supplies, three more number fields and a Save button.

export type Order = {
  amount: number | null;
  discount?: number | null;
  quantity: number | null;
  total: number;
  level?: 1 | 2 | null;
  code?: (number & { readonly brand: "code" }) | null;
  title: string;
  isPaid: boolean;
};
export const DEFAULTS: Order = {
  amount: 1.239,
  quantity: 0,
  total: 1234.5,
  level: 2,
  title: "Order",
  isPaid: false,
};
export const i18n = createI18n();
export const submitted: Order[] = [];
export const harness: {
  readValues: () => Order;
  resetForm: () => void;
  setAmount: (value: number | null) => void;
  submitDirectly: () => Promise<void>;
  setServerError: () => void;
  screen: RenderResult | undefined;
} = {
  readValues: () => DEFAULTS,
  resetForm: () => undefined,
  setAmount: () => undefined,
  submitDirectly: async () => undefined,
  setServerError: () => undefined,
  screen: undefined,
};

// Amount validators a test supplies; their value is the field's number or null.
type AmountValidator = (props: { value: number | null }) => string | undefined;
export type HarnessProps = {
  preserveDraftOnBlur?: boolean;
  readOnly?: boolean;
  isAmountHidden?: boolean;
  decimalScale?: number;
  thousandSeparator?: TenonFormNumberInputProps["thousandSeparator"];
  strategy?: "default" | "revalidate";
  amountOnChange?: AmountValidator;
  amountOnBlur?: AmountValidator;
  amountOnSubmit?: AmountValidator;
  amountOnSubmitAsync?: (props: { value: number | null }) => Promise<string | undefined>;
  isAsyncAlways?: boolean;
  control?: NonNullable<TenonFormNumberInputProps["slotProps"]>["control"];
};

// Drive the public member on a real native form, capturing only its own public API.
export function Harness({
  preserveDraftOnBlur,
  readOnly,
  isAmountHidden = false,
  decimalScale = 2,
  thousandSeparator,
  strategy = "default",
  amountOnChange,
  amountOnBlur,
  amountOnSubmit,
  amountOnSubmitAsync,
  isAsyncAlways,
  control,
}: HarnessProps) {
  const form = useForm({
    defaultValues: DEFAULTS,
    validationLogic: strategy === "revalidate" ? revalidateLogic() : undefined,
    onSubmit: ({ value }) => {
      submitted.push(value);
    },
  });
  useEffect(() => {
    harness.readValues = () => form.state.values;
    harness.resetForm = () => form.reset();
    harness.setAmount = (value) => form.setFieldValue("amount", value);
    harness.submitDirectly = () => form.handleSubmit();
    harness.setServerError = () =>
      form.setFieldMeta("amount", (before) => ({
        ...before,
        isTouched: true,
        errorMap: { ...before.errorMap, onServer: { message: "secret remote diagnostic" } },
      }));
  }, [form]);
  const { TenonFormNumberInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormNumberInput
        name="amount"
        label="Amount"
        preserveDraftOnBlur={preserveDraftOnBlur}
        hidden={isAmountHidden}
        asyncAlways={isAsyncAlways}
        decimalScale={decimalScale}
        thousandSeparator={thousandSeparator}
        placeholder="0.00"
        validators={{
          onChange: amountOnChange,
          onBlur: amountOnBlur,
          onSubmit: amountOnSubmit,
          onSubmitAsync: amountOnSubmitAsync,
        }}
        slotProps={{ control }}
      />
      <TenonFormNumberInput name="discount" label="Discount" suffix="%" />
      <TenonFormNumberInput name="quantity" label="Quantity" allowNegative={false} />
      <TenonFormNumberInput
        name="total"
        label="Total"
        readOnly
        prefix="$"
        thousandSeparator
        decimalScale={2}
        fixedDecimalScale
      />
      <button type="submit">Save</button>
    </TenonForm>
  );
}

export function resetHarness() {
  submitted.length = 0;
  harness.screen = undefined;
}
// Mount with the real translation owner, then rerender the same root so form state carries over.
export async function mount(element: ReactNode) {
  const wrapped = <I18nextProvider i18n={i18n}>{element}</I18nextProvider>;
  if (harness.screen) {
    await harness.screen.rerender(wrapped);
  } else {
    harness.screen = await render(wrapped);
  }
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
}
// Unmount before a test mounts a different page.
export async function unmount() {
  await harness.screen?.unmount();
  harness.screen = undefined;
}

export const amount = page.getByRole("textbox", { name: "Amount", exact: true });
export const discount = page.getByRole("textbox", { name: "Discount", exact: true });
export const quantity = page.getByRole("textbox", { name: "Quantity", exact: true });
export const save = page.getByRole("button", { name: "Save", exact: true });
export type Field = typeof amount;
function inputOf(field: Field) {
  const element = field.element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing number input");
  }
  return element;
}
// Replace a field's whole text in one edit, as a paste or an input method would. `fill` is flaky on
// react-number-format (pilot item 5); select-all plus one inserted text is not.
export async function typeText(field: Field, value: string) {
  const element = inputOf(field);
  if (document.activeElement !== element) {
    await userEvent.click(field);
  }
  element.select();
  if (value === "") {
    await userEvent.keyboard("{Backspace}");
  } else {
    await cdp().send("Input.insertText", { text: value });
  }
}
// Leave the field by keyboard.
export async function blur(field: Field) {
  if (document.activeElement !== inputOf(field)) {
    await userEvent.click(field);
  }
  await userEvent.tab();
}
// Enter in a text field submits its form (implicit submission), with focus kept in the field.
export async function pressEnter(field: Field) {
  if (document.activeElement !== inputOf(field)) {
    await userEvent.click(field);
  }
  await userEvent.keyboard("{Enter}");
}
// Press Save without moving focus out of the field, as a press that leaves focus in place does: a
// normal press would blur the field first and settle its draft (pilot item 5).
export async function pressSaveKeepingFocus() {
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  document.addEventListener("mousedown", keepFocus, { capture: true });
  await userEvent.click(save);
  document.removeEventListener("mousedown", keepFocus, { capture: true });
}
// The visible error of the field that owns an input; the error region has no role of its own.
export function fieldError(field: Field) {
  return inputOf(field).closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
// Read every read-only display in field order; the display has no role, so only its class reaches it.
export function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
}
