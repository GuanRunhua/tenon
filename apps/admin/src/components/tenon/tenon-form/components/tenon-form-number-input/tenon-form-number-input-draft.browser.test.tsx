import { useForm } from "@tanstack/react-form";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { z } from "zod";

import {
  amount,
  blur,
  DEFAULTS,
  fieldError,
  harness,
  Harness,
  i18n,
  mount,
  pressEnter,
  pressSaveKeepingFocus,
  quantity,
  resetHarness,
  save,
  submitted,
  typeText,
  unmount,
} from "#test/number-input-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

const incomplete = i18n.t("form.incompleteNumber");

beforeEach(() => {
  resetHarness();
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
    await typeText(amount, draft);
    await expect.element(amount).toHaveValue(draft);
    expect(harness.readValues().amount).toBe(1.239);
    // The message waits for a submit attempt.
    expect(fieldError(amount)).toBeUndefined();
    await blur(amount);
    await expect.element(amount).toHaveValue("");
    expect(harness.readValues().amount).toBeNull();
    // Normal blur validation runs on the cleared value.
    expect(heard).toStrictEqual([null]);
    await expect.poll(() => fieldError(amount)).toBe("Amount required");
  },
);

it("blocks Enter and a submit button while a draft is unfinished, and submits once it is resolved", async () => {
  await mount(<Harness />);
  await typeText(amount, "-");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  expect(submitted).toHaveLength(0);
  await expect.element(amount).toHaveValue("-");
  await expect.element(amount).toHaveAttribute("aria-invalid", "true");
  await expect.element(amount).toHaveFocus();
  // A button press that leaves focus in the field is blocked too.
  await pressSaveKeepingFocus();
  await expect.element(amount).toHaveFocus();
  expect(submitted).toHaveLength(0);
  await expect.element(amount).toHaveValue("-");
  // Completing the number removes the message and the next submit goes through.
  await typeText(amount, "-3");
  expect(harness.readValues().amount).toBe(-3);
  await expect.poll(() => fieldError(amount)).toBeUndefined();
  await pressEnter(amount);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([-3]);
});

it("keeps focus and the draft in the field that blocked Enter, even below an earlier invalid field", async () => {
  await mount(
    <Harness amountOnBlur={({ value }) => (value === null ? "Amount required" : undefined)} />,
  );
  await typeText(amount, "");
  await blur(amount);
  await expect.element(amount).toHaveAttribute("aria-invalid", "true");
  await typeText(quantity, ".");
  await pressEnter(quantity);
  await expect.poll(() => fieldError(quantity)).toBe(incomplete);
  expect(submitted).toHaveLength(0);
  // Focusing the earlier invalid field would blur the draft away and write null.
  await expect.element(quantity).toHaveFocus();
  await expect.element(quantity).toHaveValue(".");
  expect(harness.readValues().quantity).toBe(0);
  expect(fieldError(amount)).toBe("Amount required");
});

it.each(["default", "revalidate"] as const)(
  "blocks page code that calls handleSubmit() with the field's own check under the %s strategy",
  async (strategy) => {
    await mount(<Harness strategy={strategy} />);
    await typeText(amount, ".");
    await harness.submitDirectly();
    expect(submitted).toHaveLength(0);
    await expect.element(amount).toHaveValue(".");
    await expect.poll(() => fieldError(amount)).toBe(incomplete);
    // Clearing the draft also removes its message.
    await typeText(amount, "");
    await expect.poll(() => fieldError(amount)).toBeUndefined();
    await harness.submitDirectly();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]?.amount).toBeNull();
  },
);

it("keeps a submit through the form blocked when an async submit validator always runs", async () => {
  await mount(<Harness isAsyncAlways amountOnSubmitAsync={async () => undefined} />);
  await typeText(amount, "-");
  await pressEnter(amount);
  await pressSaveKeepingFocus();
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  expect(submitted).toHaveLength(0);
});

it("removes the draft's message once it is resolved, even while other validation of the new value fails", async () => {
  await mount(
    <Harness
      strategy="revalidate"
      amountOnChange={({ value }) => (value === null ? "Amount required" : undefined)}
    />,
  );
  await typeText(amount, "-.");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  // The blur clears the draft to null, which fails change validation; only that error remains.
  await blur(amount);
  await expect.element(amount).toHaveValue("");
  await expect.poll(() => fieldError(amount)).toBe("Amount required");
  // While a new draft's message shows it stands alone: "required" describes the null behind the
  // draft, not the visible "-". Clearing the draft shows the change error TanStack kept.
  await typeText(amount, "-");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  await expect.element(amount).toHaveAttribute("aria-invalid", "true");
  await typeText(amount, "");
  await expect.poll(() => fieldError(amount)).toBe("Amount required");
  // Completing the draft shows the new value's own result.
  await typeText(amount, "-");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  await typeText(amount, "-5");
  await expect.poll(() => fieldError(amount)).toBeUndefined();
  expect(submitted).toHaveLength(0);
});

it("drops a blocked draft's message with its control, so turning read-only or hidden leaves submit open", async () => {
  await mount(<Harness />);
  await typeText(amount, "-");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  // Read-only unmounts the control with its draft; the message goes too.
  await mount(<Harness readOnly />);
  await expect.element(amount).not.toBeInTheDocument();
  expect(document.querySelector('[data-slot="field-error"]')).toBeNull();
  await mount(<Harness />);
  await expect.element(amount).toHaveValue("1.24");
  expect(fieldError(amount)).toBeUndefined();
  await expect.element(amount).toHaveAttribute("aria-invalid", "false");
  await pressEnter(amount);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([1.239]);
  // A hidden field's message would otherwise stay in the summary with no field to fix.
  await typeText(amount, ".");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  await mount(<Harness isAmountHidden />);
  await expect.element(amount).not.toBeInTheDocument();
  // The form summary is a data-slot region without a role.
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
  await pressEnter(quantity);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([1.239, 1.239]);
  await mount(<Harness />);
  await expect.element(amount).toBeVisible();
  expect(fieldError(amount)).toBeUndefined();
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
  // While a draft is unfinished the check answers instead of judging the unchanged model.
  await typeText(amount, "-");
  await pressEnter(amount);
  await harness.submitDirectly();
  await expect.poll(() => fieldError(amount)).toBe(incomplete);
  expect(seen).toStrictEqual([]);
  await typeText(amount, "");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe("Amount required");
  expect(seen).toStrictEqual([null]);
  await typeText(amount, "13");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe("Unlucky amount");
  expect(submitted).toHaveLength(0);
  await typeText(amount, "14");
  await pressEnter(amount);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([14]);
  await unmount();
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
  await typeText(amount, "-5");
  await pressEnter(amount);
  await expect.poll(() => fieldError(amount)).toBe(i18n.t("validation.minValue", { min: 0 }));
  await typeText(amount, "5");
  await pressEnter(amount);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([14, 5]);
});

it("keeps a server error through drafts and formatting, and clears it on a new number", async () => {
  await mount(<Harness />);
  harness.setServerError();
  await expect.poll(() => fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await mount(<Harness decimalScale={3} />);
  await expect.element(amount).toHaveValue("1.239");
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await typeText(amount, "-");
  await expect.element(amount).toHaveValue("-");
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await typeText(amount, "-2");
  await expect.poll(() => fieldError(amount)).toBeUndefined();
});

it("discards a draft on reset and when the control unmounts", async () => {
  await mount(<Harness />);
  await typeText(amount, "-");
  // Reset restores the unchanged model value to the text, while focus stays in the field.
  harness.resetForm();
  await expect.element(amount).toHaveValue("1.24");
  await pressEnter(quantity);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([1.239]);
  await typeText(amount, ".");
  // Hiding the field unmounts its control and its draft; the model keeps its number.
  await mount(<Harness isAmountHidden />);
  await expect.element(amount).not.toBeInTheDocument();
  await pressEnter(quantity);
  await expect.poll(() => submitted.map((order) => order.amount)).toStrictEqual([1.239, 1.239]);
  await mount(<Harness />);
  await expect.element(amount).toHaveValue("1.24");
});

it.each(["-", ".", "-."])(
  "preserves opted-in unfinished %s across blur, guards submission, then allows correction and semantic reset",
  async (draft) => {
    const blurListener = vi.fn<() => void>();
    await mount(<Harness preserveDraftOnBlur control={{ onBlur: blurListener }} />);
    await typeText(amount, draft);
    await blur(amount);
    await expect.element(amount).toHaveValue(draft);
    expect(harness.readValues().amount).toBe(DEFAULTS.amount);
    expect(blurListener).toHaveBeenCalledOnce();
    await expect.element(amount).not.toHaveAttribute("preserveDraftOnBlur");
    // With the draft kept across blur, a real press on Save is guarded as well.
    await userEvent.click(save);
    await harness.submitDirectly();
    expect(submitted).toHaveLength(0);
    await expect.poll(() => fieldError(amount)).toBe(incomplete);
    await typeText(amount, "-5");
    await blur(amount);
    expect(harness.readValues().amount).toBe(-5);
    await harness.submitDirectly();
    expect(submitted.at(-1)?.amount).toBe(-5);
    await typeText(amount, draft);
    await blur(amount);
    // A native form reset is the semantic reset.
    amount.element().closest("form")?.reset();
    await expect.element(amount).toHaveValue("1.24");
    expect(harness.readValues().amount).toBe(DEFAULTS.amount);
    await harness.submitDirectly();
    expect(submitted.at(-1)?.amount).toBe(DEFAULTS.amount);
  },
);
