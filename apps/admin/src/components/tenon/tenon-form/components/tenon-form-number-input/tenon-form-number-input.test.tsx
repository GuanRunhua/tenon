// @vitest-environment jsdom
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { act, createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormNumberInputProps } from "../../types/tenon-form-fields.types.ts";

type Order = {
  amount: number | null;
  discount?: number | null;
  quantity: number | null;
  total: number;
  level?: 1 | 2 | null;
  code?: (number & { readonly brand: "code" }) | null;
  title: string;
  isPaid: boolean;
};
const DEFAULTS: Order = {
  amount: 1.239,
  quantity: 0,
  total: 1234.5,
  level: 2,
  title: "Order",
  isPaid: false,
};
const i18n = createI18n();
const submitted: Order[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let readValues: () => Order;
let resetForm: () => void;
let setAmount: (value: number | null) => void;
let submitDirectly: () => Promise<void>;
let setServerError: () => void;

// Amount validators a test supplies; their value is the field's number or null.
type AmountValidator = (props: { value: number | null }) => string | undefined;
type HarnessProps = {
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
function Harness({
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
    readValues = () => form.state.values;
    resetForm = () => form.reset();
    setAmount = (value) => form.setFieldValue("amount", value);
    submitDirectly = () => form.handleSubmit();
    setServerError = () =>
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

// Mount with the real translation owner instead of mocking strings.
async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(element);
}
async function render(element: ReactNode) {
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Fail clearly if an editable control unexpectedly disappears.
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
// Use the native setter, a caret at the end and a real input event, so react-number-format runs.
async function typeText(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native value setter missing");
  }
  await act(async () => {
    element.focus();
    descriptor.set?.call(element, value);
    element.setSelectionRange(value.length, value.length);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function blur(element: HTMLInputElement) {
  await act(async () => element.blur());
}
// Runs an action and lets React commit what it caused. A submit without async validators settles
// in microtasks, which the act drains.
async function run(action: () => void | Promise<void>) {
  await act(async () => {
    await action();
  });
}
// Lets async validators, which the native form starts on timers, run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
// Enter in a text field submits its form; jsdom has no implicit submission, so request it.
async function pressEnter(element: HTMLInputElement) {
  await run(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    element.form?.requestSubmit();
  });
}
function saveButton() {
  const button = document.querySelector('button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("Save missing");
  }
  return button;
}
// The visible error of the field that owns an input.
function fieldError(element: HTMLInputElement) {
  return element.closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  submitted.length = 0;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("writes finite edits at once and null on clear, and never rewrites a rounded, absent or zero value", async () => {
  await mount(<Harness />);
  const amount = input("amount");
  // Display rounding keeps the model's precision through focus and blur.
  expect(amount.value).toBe("1.24");
  expect(amount.dataset.slot).toBe("input");
  expect(amount.type).toBe("text");
  expect(amount.placeholder).toBe("0.00");
  await act(async () => {
    amount.focus();
    amount.blur();
  });
  expect(readValues().amount).toBe(1.239);
  // A format change reformats the model without writing it.
  await render(<Harness decimalScale={1} />);
  expect(amount.value).toBe("1.2");
  expect(readValues().amount).toBe(1.239);
  await render(<Harness />);
  // A declared undefined shows empty and stays absent; zero is a value.
  expect(input("discount").value).toBe("");
  await act(async () => {
    input("discount").focus();
    input("discount").blur();
  });
  expect(Object.hasOwn(readValues(), "discount")).toBe(false);
  expect(input("quantity").value).toBe("0");
  expect(readValues()).toStrictEqual(DEFAULTS);
  // Each finite edit writes its number at once; out-of-range numbers stay as typed.
  await typeText(amount, "12.5");
  expect(readValues().amount).toBe(12.5);
  await typeText(input("quantity"), "1000");
  expect(readValues().quantity).toBe(1000);
  await typeText(input("discount"), "0");
  expect(input("discount").value).toBe("0%");
  expect(readValues().discount).toBe(0);
  // Deleting the text writes null.
  await typeText(amount, "");
  expect(readValues().amount).toBeNull();
  // Programmatic values show without being written back.
  await act(async () => setAmount(3.14159));
  expect(amount.value).toBe("3.14");
  expect(readValues().amount).toBe(3.14159);
  await act(async () => setAmount(null));
  expect(amount.value).toBe("");
  expect(readValues().amount).toBeNull();
  await act(async () => resetForm());
  expect(readValues()).toStrictEqual(DEFAULTS);
  expect(amount.value).toBe("1.24");
});

it.each(["-", ".", "-."])(
  "keeps the unfinished draft %s as text with the model unchanged, then clears it to null on blur",
  async (draft) => {
    const heard: (number | null)[] = [];
    await mount(
      <Harness
        amountOnBlur={({ value }) => {
          heard.push(value);
          return value === null ? "Amount required" : undefined;
        }}
      />,
    );
    const amount = input("amount");
    await typeText(amount, draft);
    expect(amount.value).toBe(draft);
    expect(readValues().amount).toBe(1.239);
    // The message waits for a submit attempt.
    expect(fieldError(amount)).toBeUndefined();
    await blur(amount);
    expect(amount.value).toBe("");
    expect(readValues().amount).toBeNull();
    // Normal blur validation runs on the cleared value.
    expect(heard).toStrictEqual([null]);
    expect(fieldError(amount)).toBe("Amount required");
  },
);

it("blocks Enter and a submit button while a draft is unfinished, and submits once it is resolved", async () => {
  await mount(<Harness />);
  const amount = input("amount");
  await typeText(amount, "-");
  await pressEnter(amount);
  expect(submitted).toHaveLength(0);
  expect(amount.value).toBe("-");
  expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
  expect(amount.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(amount);
  // A button press that leaves focus in the field is blocked too.
  await run(() => saveButton().click());
  expect(submitted).toHaveLength(0);
  expect(amount.value).toBe("-");
  // Completing the number removes the message and the next submit goes through.
  await typeText(amount, "-3");
  expect(readValues().amount).toBe(-3);
  expect(fieldError(amount)).toBeUndefined();
  await pressEnter(amount);
  expect(submitted).toHaveLength(1);
  expect(submitted[0]?.amount).toBe(-3);
});

it("keeps focus and the draft in the field that blocked Enter, even below an earlier invalid field", async () => {
  await mount(
    <Harness amountOnBlur={({ value }) => (value === null ? "Amount required" : undefined)} />,
  );
  const amount = input("amount");
  await typeText(amount, "");
  await blur(amount);
  expect(amount.getAttribute("aria-invalid")).toBe("true");
  const quantity = input("quantity");
  await typeText(quantity, ".");
  await pressEnter(quantity);
  expect(submitted).toHaveLength(0);
  // Focusing the earlier invalid field would blur the draft away and write null.
  expect(document.activeElement).toBe(quantity);
  expect(quantity.value).toBe(".");
  expect(readValues().quantity).toBe(0);
  expect(fieldError(quantity)).toBe(i18n.t("form.incompleteNumber"));
  expect(fieldError(amount)).toBe("Amount required");
});

it.each(["default", "revalidate"] as const)(
  "blocks page code that calls handleSubmit() with the field's own check under the %s strategy",
  async (strategy) => {
    await mount(<Harness strategy={strategy} />);
    const amount = input("amount");
    await typeText(amount, ".");
    await run(() => submitDirectly());
    expect(submitted).toHaveLength(0);
    expect(amount.value).toBe(".");
    expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
    // Clearing the draft also removes its message.
    await typeText(amount, "");
    expect(fieldError(amount)).toBeUndefined();
    await run(() => submitDirectly());
    expect(submitted).toHaveLength(1);
    expect(submitted[0]?.amount).toBeNull();
  },
);

it("keeps a submit through the form blocked when an async submit validator always runs", async () => {
  await mount(<Harness isAsyncAlways amountOnSubmitAsync={async () => undefined} />);
  const amount = input("amount");
  await typeText(amount, "-");
  await pressEnter(amount);
  await run(() => saveButton().click());
  await settle(() => expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber")));
  expect(submitted).toHaveLength(0);
});

it("removes the draft's message once it is resolved, even while other validation of the new value fails", async () => {
  await mount(
    <Harness
      strategy="revalidate"
      amountOnChange={({ value }) => (value === null ? "Amount required" : undefined)}
    />,
  );
  const amount = input("amount");
  await typeText(amount, "-.");
  await pressEnter(amount);
  expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
  // The blur clears the draft to null, which fails change validation; only that error remains.
  await blur(amount);
  expect(amount.value).toBe("");
  expect(fieldError(amount)).toBe("Amount required");
  // While a new draft's message shows it stands alone: "required" describes the null behind the
  // draft, not the visible "-". Clearing the draft shows the change error TanStack kept.
  await typeText(amount, "-");
  await pressEnter(amount);
  expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
  expect(amount.getAttribute("aria-invalid")).toBe("true");
  await typeText(amount, "");
  expect(fieldError(amount)).toBe("Amount required");
  // Completing the draft shows the new value's own result.
  await typeText(amount, "-");
  await pressEnter(amount);
  await typeText(amount, "-5");
  expect(fieldError(amount)).toBeUndefined();
  expect(submitted).toHaveLength(0);
});

it("drops a blocked draft's message with its control, so turning read-only or hidden leaves submit open", async () => {
  await mount(<Harness />);
  await typeText(input("amount"), "-");
  await pressEnter(input("amount"));
  expect(fieldError(input("amount"))).toBe(i18n.t("form.incompleteNumber"));
  // Read-only unmounts the control with its draft; the message goes too.
  await render(<Harness readOnly />);
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
  await render(<Harness />);
  const amount = input("amount");
  expect(amount.value).toBe("1.24");
  expect(fieldError(amount)).toBeUndefined();
  expect(amount.getAttribute("aria-invalid")).toBe("false");
  await pressEnter(amount);
  expect(submitted.map((order) => order.amount)).toStrictEqual([1.239]);
  // A hidden field's message would otherwise stay in the summary with no field to fix.
  await typeText(amount, ".");
  await pressEnter(amount);
  expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
  await render(<Harness isAmountHidden />);
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
  await pressEnter(input("quantity"));
  expect(submitted.map((order) => order.amount)).toStrictEqual([1.239, 1.239]);
  await render(<Harness />);
  expect(fieldError(input("amount"))).toBeUndefined();
});

it("keeps caller sync, Standard Schema and async submit validators working beside the draft check", async () => {
  const seen: (number | null)[] = [];
  await mount(
    <Harness
      amountOnSubmit={({ value }) => {
        seen.push(value);
        return value === null ? "Amount required" : undefined;
      }}
      amountOnSubmitAsync={async ({ value }) => (value === 13 ? "Unlucky amount" : undefined)}
    />,
  );
  const amount = input("amount");
  // While a draft is unfinished the check answers instead of judging the unchanged model.
  await typeText(amount, "-");
  await pressEnter(amount);
  await run(() => submitDirectly());
  expect(seen).toStrictEqual([]);
  await typeText(amount, "");
  await pressEnter(amount);
  expect(seen).toStrictEqual([null]);
  expect(fieldError(amount)).toBe("Amount required");
  await typeText(amount, "13");
  await pressEnter(amount);
  await settle(() => expect(fieldError(amount)).toBe("Unlucky amount"));
  expect(submitted).toHaveLength(0);
  await typeText(amount, "14");
  await pressEnter(amount);
  await settle(() => expect(submitted.map((order) => order.amount)).toStrictEqual([14]));
  await act(async () => root?.unmount());
  // A Standard Schema validator composes the same way.
  function SchemaPage() {
    const form = useForm({
      defaultValues: DEFAULTS,
      onSubmit: ({ value }) => {
        submitted.push(value);
      },
    });
    const { TenonFormNumberInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormNumberInput
          name="amount"
          label="Amount"
          validators={{ onSubmit: z.number().min(0).nullable() }}
        />
      </TenonForm>
    );
  }
  await mount(<SchemaPage />);
  await typeText(input("amount"), "-5");
  await pressEnter(input("amount"));
  expect(fieldError(input("amount"))).toBe(i18n.t("validation.minValue", { min: 0 }));
  await typeText(input("amount"), "5");
  await pressEnter(input("amount"));
  expect(submitted.map((order) => order.amount)).toStrictEqual([14, 5]);
});

it("keeps a server error through drafts and formatting, and clears it on a new number", async () => {
  await mount(<Harness />);
  const amount = input("amount");
  await act(async () => setServerError());
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await render(<Harness decimalScale={3} />);
  expect(amount.value).toBe("1.239");
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await typeText(amount, "-");
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await typeText(amount, "-2");
  expect(fieldError(amount)).toBeUndefined();
});

it("discards a draft on reset and when the control unmounts", async () => {
  await mount(<Harness />);
  await typeText(input("amount"), "-");
  // Reset restores the unchanged model value to the text.
  await act(async () => resetForm());
  expect(input("amount").value).toBe("1.24");
  await pressEnter(input("quantity"));
  expect(submitted.map((order) => order.amount)).toStrictEqual([1.239]);
  await typeText(input("amount"), ".");
  // Hiding the field unmounts its control and its draft; the model keeps its number.
  await render(<Harness isAmountHidden />);
  await pressEnter(input("quantity"));
  expect(submitted.map((order) => order.amount)).toStrictEqual([1.239, 1.239]);
  await render(<Harness />);
  expect(input("amount").value).toBe("1.24");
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
        onChange: () => order.push(`caller-change:${readValues().amount}`),
        onBlur: () => order.push(`caller-blur:${readValues().amount}`),
      }}
    />,
  );
  const amount = input("amount");
  const label = document.getElementById(amount.getAttribute("aria-labelledby") ?? "");
  expect(label?.textContent).toBe("Amount");
  expect(label?.getAttribute("for")).toBe(amount.id);
  expect(amount.getAttribute("aria-invalid")).toBe("false");
  expect(amount.className).toContain("caller-class");
  expect(amount.inputMode).toBe("decimal");
  expect(ref.current).toBe(amount);
  await typeText(amount, "13");
  expect(readValues().amount).toBe(1.239);
  // react-number-format reports the value before its own change callback, so the edit is written
  // by then; Tenon composes only the blur, where the caller comes first.
  await typeText(amount, "7");
  await blur(amount);
  expect(order).toStrictEqual(["caller-change:7", "caller-blur:7", "field-blur"]);
  expect(readValues().amount).toBe(7);
});

it("shows grouping, prefix, suffix and rounding when read-only, zero as written and no value as a dash", async () => {
  await mount(<Harness readOnly />);
  expect(document.querySelector("input")).toBeNull();
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual(["1.24", empty, "0", "$1,234.50"]);
  await act(async () => root?.unmount());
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
  expect(readOnlyTexts()).toStrictEqual(["amount=0", "0.00", "2 / 2", empty]);
  expect(input("quantity").disabled).toBe(true);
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
  expect(readOnlyTexts()).toStrictEqual(["-5"]);
  expect(input("quantity").value).toBe("-3");
});

it.each([
  { separator: ".", decimal: ",", grouping: "thousand", text: "1.234.567,90" },
  { separator: ",", decimal: ".", grouping: "lakh", text: "12,34,567.90" },
  { separator: ",", decimal: ".", grouping: "wan", text: "123,4567.90" },
  // RNF 5.4.5 formats "none" like "thousand"; both modes keep the library's behaviour.
  { separator: ",", decimal: ".", grouping: "none", text: "1,234,567.90" },
] as const)(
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
    await act(async () => setAmount(1234567.899));
    const values = { ...DEFAULTS, amount: 1234567.899 };
    expect(input("amount").value).toBe(text);
    expect(ref.current).toBe(input("amount"));
    expect(readValues()).toStrictEqual(values);

    await render(<Harness thousandSeparator={separator} control={control} readOnly />);
    expect(readOnlyTexts()[0]).toBe(text);
    expect(ref.current).toBeNull();
    expect(readValues()).toStrictEqual(values);

    await render(<Harness thousandSeparator={separator} control={control} />);
    expect(input("amount").value).toBe(text);
    expect(ref.current).toBe(input("amount"));
    expect(readValues()).toStrictEqual(values);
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
  expect(typeCases).toBeDefined();
});

it.each(["-", ".", "-."])(
  "preserves opted-in unfinished %s across blur, guards submission, then allows correction and semantic reset",
  async (draft) => {
    const blurListener = vi.fn<() => void>();
    await mount(<Harness preserveDraftOnBlur control={{ onBlur: blurListener }} />);
    const amount = input("amount");
    await typeText(amount, draft);
    await blur(amount);
    expect(amount.value).toBe(draft);
    expect(readValues().amount).toBe(DEFAULTS.amount);
    expect(blurListener).toHaveBeenCalledOnce();
    expect(amount.hasAttribute("preserveDraftOnBlur")).toBe(false);
    await run(() => saveButton().click());
    await run(() => submitDirectly());
    expect(submitted).toHaveLength(0);
    expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
    await typeText(amount, "-5");
    await blur(amount);
    expect(readValues().amount).toBe(-5);
    await run(() => submitDirectly());
    expect(submitted.at(-1)?.amount).toBe(-5);
    await typeText(amount, draft);
    await blur(amount);
    await act(async () => document.querySelector("form")?.reset());
    const reset = input("amount");
    expect(reset.value).toBe("1.24");
    expect(readValues().amount).toBe(DEFAULTS.amount);
    await run(() => submitDirectly());
    expect(submitted.at(-1)?.amount).toBe(DEFAULTS.amount);
  },
);
