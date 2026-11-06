import { FieldApi, FormApi } from "@tanstack/react-form";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { createFieldValidity } from "./field-validity.factory.ts";
import type {
  FieldCallerValidators,
  FieldValidityBinding,
  FieldValidityPreset,
} from "./field-validity.factory.ts";
import { createFormDraftOwner } from "./form-draft.factory.ts";

type Model = { value: string; other: string };
type PresetOf<Kind extends FieldValidityPreset["kind"]> = Extract<
  FieldValidityPreset,
  { kind: Kind }
>;
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
});

// A real native form, its draft registry built as FormScope builds it, and an instance wired as
// useFieldValidity wires it: subscribed to the form store and updated once its field mounts.
function setup<Preset extends FieldValidityPreset>(preset: Preset) {
  const defaultValues: Model = { value: "", other: "" };
  // A submit meta type lets the field pass as the props' generic FieldApi.
  const form = new FormApi({ defaultValues, onSubmitMeta: undefined });
  cleanups.push(form.mount());
  const drafts = createFormDraftOwner(form.store);
  const retirements = { count: 0 };
  const binding: FieldValidityBinding = {
    name: "value",
    getValue: () => form.getFieldValue("value"),
    getMeta: () => form.getFieldMeta("value"),
    setMeta: (updater) => form.setFieldMeta("value", updater),
    getAttempts: () => form.state.submissionAttempts,
    hasDraft: drafts.hasDraft,
    getDraftError: drafts.getDraftError,
    retire: () => {
      retirements.count += 1;
    },
  };
  const validity = createFieldValidity(binding, preset);
  const subscription = form.store.subscribe(() => validity.publish());
  cleanups.push(() => subscription.unsubscribe());
  // Writes the submit slot as caller validation or another control would.
  function writeSubmitError(error: unknown) {
    binding.setMeta((previous) => ({
      ...previous,
      errorMap: { ...previous.errorMap, onSubmit: error },
    }));
  }
  // Mounts the real field with the member's validators, then updates the instance as its first
  // commit does.
  function mount(validators: FieldCallerValidators<Model, "value">, asyncDebounceMs = 0) {
    const field = new FieldApi({ form, name: "value", validators, asyncDebounceMs });
    cleanups.push(field.mount());
    validity.update(binding, preset);
    return field;
  }
  return { form, drafts, binding, validity, retirements, mount, writeSubmitError };
}

const TEMPORAL: PresetOf<"temporal"> = {
  kind: "temporal",
  checkValue: (value) => (value === "bad" ? "Invalid" : undefined),
  draftOnEdit: false,
};
const TOUCH_CONSTRAINT: PresetOf<"constraint"> = {
  kind: "constraint",
  check: (value) => (typeof value === "string" && value.length < 2 ? "Too short" : undefined),
  activation: "touch",
};
const SUBMIT_CONSTRAINT: PresetOf<"constraint"> = { ...TOUCH_CONSTRAINT, activation: "submit" };
const NUMBER_DRAFT: PresetOf<"numberDraft"> = { kind: "numberDraft", message: "Incomplete" };
const SIGNAL = new AbortController().signal;

// Native field validation skips an untouched field.
function touch(field: { setMeta: FieldValidityBinding["setMeta"] }) {
  field.setMeta((previous) => ({ ...previous, isTouched: true }));
}

it("wraps every temporal slot but onMount, the optional ones only when the caller gave them", () => {
  const { validity } = setup(TEMPORAL);
  const bare = validity.validators<Model, "value">(undefined);
  expect(Object.keys(bare).toSorted()).toEqual([
    "onBlur",
    "onBlurAsync",
    "onChange",
    "onChangeAsync",
    "onDynamic",
    "onDynamicAsync",
    "onSubmit",
    "onSubmitAsync",
  ]);
  expect([bare.onChangeAsync, bare.onBlurAsync, bare.onDynamic, bare.onDynamicAsync]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  const given = validity.validators<Model, "value">({
    onChangeAsync: async () => undefined,
    onBlurAsync: async () => undefined,
    onDynamic: () => undefined,
    onDynamicAsync: async () => undefined,
  });
  for (const slot of Object.values(given)) {
    expect(slot).toBeTypeOf("function");
  }
});

it("lets a temporal intrinsic error alone replace the caller's result", () => {
  const { validity, mount } = setup(TEMPORAL);
  const caller = { onChange: () => "Caller" };
  const field = mount({ ...caller, ...validity.validators<Model, "value">(caller) });
  field.setValue("bad");
  expect(field.getMeta().errorMap.onChange).toBe("Invalid");
  field.setValue("good");
  expect(field.getMeta().errorMap.onChange).toBe("Caller");
});

it("reads a temporal draft on edit slots only with draftOnEdit, per the render that built them", () => {
  const { form, validity, drafts, mount } = setup(TEMPORAL);
  const field = mount(validity.validators<Model, "value">(undefined));
  drafts.register("value", { hasDraft: () => true, getError: () => "Draft", reportDraft() {} });
  touch(field);
  void field.validate("change");
  void field.validate("submit");
  expect(field.getMeta().errorMap.onChange).toBeUndefined();
  expect(field.getMeta().errorMap.onSubmit).toBe("Draft");
  // A later render builds wrappers with its own preset and the native field installs them.
  const validators = validity.validators<Model, "value">(undefined, {
    ...TEMPORAL,
    draftOnEdit: true,
  });
  field.update({ form, name: "value", validators });
  void field.validate("change");
  expect(field.getMeta().errorMap.onChange).toBe("Draft");
});

it("never publishes a quiet temporal draft on its own", () => {
  const { form, validity, drafts, mount } = setup(TEMPORAL);
  const field = mount(validity.validators<Model, "value">(undefined));
  drafts.register("value", { hasDraft: () => true, getError: () => "Draft", reportDraft() {} });
  touch(field);
  form.setFieldValue("other", "changed");
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
});

it("wraps only the submit slots for a constraint and leads the caller's errors with its failure", () => {
  const { validity, mount } = setup(SUBMIT_CONSTRAINT);
  expect(Object.keys(validity.validators<Model, "value">(undefined)).toSorted()).toEqual([
    "onSubmit",
    "onSubmitAsync",
  ]);
  const caller = { onSubmit: () => "Business" };
  const field = mount({ ...caller, ...validity.validators<Model, "value">(caller) });
  touch(field);
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  const slots = validity.validators<Model, "value">(caller);
  expect(slots.onSubmit({ value: "", fieldApi: field })).toEqual(["Too short", "Business"]);
  void field.validate("submit");
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Too short", "Business"]);
});

it("activates a touch constraint once the field is touched", () => {
  const { validity, mount } = setup(TOUCH_CONSTRAINT);
  const field = mount(validity.validators<Model, "value">(undefined));
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  touch(field);
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Too short"]);
});

it("activates a submit constraint after a submit attempt rather than on touch", async () => {
  const { form, validity, mount } = setup(SUBMIT_CONSTRAINT);
  const field = mount(validity.validators<Model, "value">(undefined));
  touch(field);
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  await form.handleSubmit();
  field.setValue("ok");
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  field.setValue("a");
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Too short"]);
});

it("keeps a forced preflight report at zero attempts through the next store notification", () => {
  const { form, validity, mount } = setup(SUBMIT_CONSTRAINT);
  const field = mount(validity.validators<Model, "value">(undefined));
  validity.publish(true);
  const reported = field.getMeta().errorMap.onSubmit;
  expect(reported).toEqual(["Too short"]);
  expect(field.getMeta().isTouched).toBe(true);
  form.setFieldValue("other", "changed");
  expect(form.state.submissionAttempts).toBe(0);
  expect(field.getMeta().errorMap.onSubmit).toBe(reported);
});

it("retires only its exact result, restoring the caller's part and keeping a newer failure", () => {
  const { validity, mount, writeSubmitError } = setup(TOUCH_CONSTRAINT);
  const caller = { onSubmit: () => "Business" };
  const field = mount({ ...caller, ...validity.validators<Model, "value">(caller) });
  touch(field);
  void field.validate("submit");
  const stale = field.getMeta().errorMap.onSubmit;
  expect(stale).toEqual(["Too short", "Business"]);
  // Without native change validation, which clears a submit slot on its own.
  field.setValue("ok", { dontValidate: true });
  expect(field.getMeta().errorMap.onSubmit).toBe("Business");
  // A late write of the retired array, as from slow async validation, is still recognised.
  writeSubmitError(stale);
  expect(field.getMeta().errorMap.onSubmit).toBe("Business");
  field.setValue("a", { dontValidate: true });
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Too short", "Business"]);
  writeSubmitError("Newer");
  field.setValue("ok", { dontValidate: true });
  expect(field.getMeta().errorMap.onSubmit).toBe("Newer");
  writeSubmitError("Latest");
  expect(field.getMeta().errorMap.onSubmit).toBe("Latest");
});

it("retires the field when touched clears, emptying its draft before anything reads it", () => {
  const { form, validity, retirements, mount } = setup({
    kind: "constraint",
    check: (_value, draft) => (draft.trim() ? "Pending" : undefined),
    activation: "submit",
  });
  const field = mount(validity.validators<Model, "value">(undefined));
  validity.setDraft(" ");
  expect(field.getMeta().isTouched).toBe(true);
  validity.setDraft("tag");
  validity.publish(true);
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Pending"]);
  form.resetField("value");
  expect(validity.getDraft()).toBe("");
  expect(retirements.count).toBe(1);
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
});

it("applies a changed check on update and republishes without a new instance", () => {
  const { validity, binding, mount } = setup(TOUCH_CONSTRAINT);
  const field = mount(validity.validators<Model, "value">(undefined));
  touch(field);
  validity.update(binding, { ...TOUCH_CONSTRAINT, check: () => "Changed" });
  expect(field.getMeta().errorMap.onSubmit).toEqual(["Changed"]);
});

it.each([
  ["temporal", TEMPORAL],
  ["constraint", TOUCH_CONSTRAINT],
] as const)(
  "hands the sync caller result only to an async pass without a caller async validator (%s)",
  async (_kind, preset) => {
    const { validity, form, mount } = setup(preset);
    const field = mount({});
    form.setFieldValue("value", "fine");
    const slots = validity.validators<Model, "value">({ onSubmit: () => "Business" });
    slots.onSubmit({ value: "fine", fieldApi: field });
    const props = { value: "fine", fieldApi: field, signal: SIGNAL } as const;
    await expect(slots.onSubmitAsync(props)).resolves.toBe("Business");
    form.setFieldValue("value", "changed");
    await expect(slots.onSubmitAsync({ ...props, value: "changed" })).resolves.toBeUndefined();
    const explicit = validity.validators<Model, "value">({
      onSubmit: () => "Business",
      onSubmitAsync: async () => "Async",
    });
    explicit.onSubmit({ value: "changed", fieldApi: field });
    await expect(explicit.onSubmitAsync({ ...props, value: "changed" })).resolves.toBe("Async");
    // An explicit async success never falls back to the kept sync failure.
    const succeeding = validity.validators<Model, "value">({
      onSubmit: () => "Business",
      onSubmitAsync: async () => undefined,
    });
    succeeding.onSubmit({ value: "changed", fieldApi: field });
    await expect(succeeding.onSubmitAsync({ ...props, value: "changed" })).resolves.toBeUndefined();
  },
);

it("keeps the policy a temporal wrapper was built with through native async scheduling", async () => {
  const { validity, binding, mount } = setup(TEMPORAL);
  const caller = { onBlurAsync: async () => undefined };
  // Native validation stores the wrappers, then waits for form validation and the debounce.
  const field = mount({ ...caller, ...validity.validators<Model, "value">(caller) }, 20);
  touch(field);
  const pending = field.validate("blur");
  validity.update(binding, { ...TEMPORAL, checkValue: () => "Changed" });
  await pending;
  expect(field.getMeta().errorMap.onBlur).toBeUndefined();
  const rebuilt = validity.validators<Model, "value">(caller);
  await expect(rebuilt.onBlurAsync?.({ value: "", fieldApi: field, signal: SIGNAL })).resolves.toBe(
    "Changed",
  );
});

it("fails submit with a number draft's message alone, skipping the caller, while drafted", () => {
  const { validity, drafts, mount } = setup(NUMBER_DRAFT);
  expect(Object.keys(validity.validators<Model, "value">(undefined))).toEqual(["onSubmit"]);
  const onSubmit = vi.fn<() => string>(() => "Business");
  const field = mount(validity.validators<Model, "value">({ onSubmit }));
  let isDrafted = true;
  drafts.register("value", { hasDraft: () => isDrafted, reportDraft() {} });
  touch(field);
  void field.validate("submit");
  expect(field.getMeta().errorMap.onSubmit).toBe("Incomplete");
  expect(onSubmit).not.toHaveBeenCalled();
  isDrafted = false;
  void field.validate("submit");
  expect(field.getMeta().errorMap.onSubmit).toBe("Business");
});

it("shows only a number draft's message while it holds the submit slot", () => {
  const server = [new TenonRemoteException(TENON_ERRORS.CONFLICT)];
  const { validity } = setup(NUMBER_DRAFT);
  expect(validity.selectErrors({ onSubmit: "Incomplete", onChange: "Other" }, server)).toEqual({
    errorMap: { onSubmit: "Incomplete" },
    serverErrors: [],
  });
  const errorMap = { onSubmit: "Business", onChange: "Other" };
  expect(validity.selectErrors(errorMap, server)).toEqual({ errorMap, serverErrors: server });
  const { validity: constraint } = setup(TOUCH_CONSTRAINT);
  const shown = constraint.selectErrors({ onSubmit: "Incomplete" }, server);
  expect(shown.serverErrors).toBe(server);
});

it("writes a draft error unconditionally and retires only the message it names", () => {
  const { validity, mount, writeSubmitError } = setup(TEMPORAL);
  const field = mount(validity.validators<Model, "value">(undefined));
  writeSubmitError("Caller");
  validity.setDraftError(undefined);
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  validity.setDraftError("Draft");
  validity.retireDraftError("Other draft");
  expect(field.getMeta().errorMap.onSubmit).toBe("Draft");
  validity.retireDraftError("Draft");
  expect(field.getMeta().errorMap.onSubmit).toBeUndefined();
  writeSubmitError("Foreign");
  validity.retireDraftError(undefined);
  expect(field.getMeta().errorMap.onSubmit).toBe("Foreign");
});
