import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateAsyncFn,
  FieldValidateFn,
  FieldValidateOrFn,
  ValidationErrorMap,
} from "@tanstack/react-form";

import type { FormFieldError } from "#/lib/utils/form-error.util.ts";

import { runFieldValidator, runFieldValidatorAsync } from "../utils/field-validator.util.ts";

// How a member's intrinsic check joins the caller's validators. The member's domain rules stay in
// its check; the preset fixes slot coverage, merging, activation and the errors its row shows.
export type FieldValidityPreset =
  // TimePicker and the date family: the intrinsic error alone replaces the caller's result.
  | { kind: "temporal"; checkValue: (value: unknown) => string | undefined; draftOnEdit: boolean }
  // Slider, CheckboxGroup, Cascader, TagInput and Upload: the intrinsic failure leads the caller's
  // errors in the submit slots, and only that exact result is retired.
  | {
      kind: "constraint";
      check: (value: unknown, draft: string) => string | undefined;
      activation: "touch" | "submit";
    }
  // NumberInput: an unfinished draft fails submit alone and hides the field's other errors.
  | { kind: "numberDraft"; message: string };

export type FieldValidityMeta = { isTouched: boolean; errorMap: { onSubmit?: unknown } };
export type FieldValidityBinding = {
  name: string;
  getValue: () => unknown;
  getMeta: () => FieldValidityMeta | undefined;
  setMeta: (updater: <Meta extends FieldValidityMeta>(previous: Meta) => Meta) => void;
  // Native submissionAttempts; any attempt activates a constraint.
  getAttempts: () => number;
  // The scope draft registry, the one source of probes.
  hasDraft: (name: string) => boolean;
  getDraftError: (name: string) => string | undefined;
  // Clearing touched retired the field; the member remounts its control.
  retire: () => void;
};

type SyncCaller<Model, Name extends DeepKeys<Model>> =
  | undefined
  | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>;
type AsyncCaller<Model, Name extends DeepKeys<Model>> =
  | undefined
  | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>;
type SyncSlot<Model, Name extends DeepKeys<Model>> = FieldValidateFn<
  Model,
  Name,
  DeepValue<Model, Name>
>;
type AsyncSlot<Model, Name extends DeepKeys<Model>> = FieldValidateAsyncFn<
  Model,
  Name,
  DeepValue<Model, Name>
>;
export type FieldCallerValidators<Model, Name extends DeepKeys<Model>> = {
  onChange?: SyncCaller<Model, Name>;
  onChangeAsync?: AsyncCaller<Model, Name>;
  onBlur?: SyncCaller<Model, Name>;
  onBlurAsync?: AsyncCaller<Model, Name>;
  onSubmit?: SyncCaller<Model, Name>;
  onSubmitAsync?: AsyncCaller<Model, Name>;
  onDynamic?: SyncCaller<Model, Name>;
  onDynamicAsync?: AsyncCaller<Model, Name>;
};
// The slots each preset replaces, typed as native functions so the Item infers its validator
// generics from them. A member spreads them over the caller's validators.
type PresetSlots<Model, Name extends DeepKeys<Model>> = {
  temporal: {
    onChange: SyncSlot<Model, Name>;
    onChangeAsync: AsyncSlot<Model, Name> | undefined;
    onBlur: SyncSlot<Model, Name>;
    onBlurAsync: AsyncSlot<Model, Name> | undefined;
    onSubmit: SyncSlot<Model, Name>;
    onSubmitAsync: AsyncSlot<Model, Name>;
    onDynamic: SyncSlot<Model, Name> | undefined;
    onDynamicAsync: AsyncSlot<Model, Name> | undefined;
  };
  constraint: { onSubmit: SyncSlot<Model, Name>; onSubmitAsync: AsyncSlot<Model, Name> };
  numberDraft: { onSubmit: SyncSlot<Model, Name> };
};
type SlotBuilders = {
  [Kind in FieldValidityPreset["kind"]]: <Model, Name extends DeepKeys<Model>>(
    caller: FieldCallerValidators<Model, Name> | undefined,
    policy?: FieldValidityPreset,
  ) => PresetSlots<Model, Name>[Kind];
};

const NO_SERVER_ERRORS: readonly FormFieldError[] = [];

// Native metadata owns validity, including changes during later form-level asynchronous work.
function getErrors(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value ? [value] : [];
}

// One field's validity: it wraps the caller's validators for its preset, publishes and retires the
// errors it owns, and writes the draft errors its control reports.
export function createFieldValidity<Preset extends FieldValidityPreset>(
  initialBinding: FieldValidityBinding,
  initialPreset: Preset,
) {
  let binding = initialBinding;
  let preset: FieldValidityPreset = initialPreset;
  let draft = "";
  let owned: readonly unknown[] | undefined;
  let retained: unknown;
  const ownedResults = new WeakMap<readonly unknown[], unknown>();
  let wasTouched = false;
  let kept: { value: unknown; business: unknown } | undefined;

  // The handoff: an async pass without a caller async validator reuses the sync pass's caller
  // result while the value is unchanged.
  function readKept(value: unknown) {
    return kept && Object.is(kept.value, value) ? kept.business : undefined;
  }
  // Edit slots of a showTime date leave the draft to its separate submit blocker. The draft error is
  // read live; the policy is the one the wrapper was built with.
  function checkTemporal(value: unknown, isEdit: boolean, policy: FieldValidityPreset) {
    if (policy.kind !== "temporal") {
      return undefined;
    }
    const draftError =
      isEdit && !policy.draftOnEdit ? undefined : binding.getDraftError(binding.name);
    return draftError ?? policy.checkValue(value);
  }
  // Writes the field's submit slot, keeping its other errors.
  function writeSubmitSlot(value: unknown) {
    binding.setMeta((previous) => ({
      ...previous,
      errorMap: { ...previous.errorMap, onSubmit: value },
    }));
  }
  // Only an exact owned slot may be retired; a newer business failure always survives.
  function retireOwned() {
    const slot = binding.getMeta()?.errorMap.onSubmit;
    if (Array.isArray(slot) && ownedResults.has(slot)) {
      const replacement = ownedResults.get(slot);
      owned = undefined;
      retained = undefined;
      writeSubmitSlot(replacement);
    }
  }
  // Retain the exact caller portion so recovery removes only the intrinsic failure.
  function mergeConstraint(business: unknown): unknown {
    const failure =
      preset.kind === "constraint" ? preset.check(binding.getValue(), draft) : undefined;
    if (!failure) {
      return business;
    }
    retained = business;
    owned = [failure, ...getErrors(business)];
    ownedResults.set(owned, business);
    return owned;
  }
  // Native store notifications enforce current policy during later form-level async work.
  function publish(isForced = false) {
    if (preset.kind !== "constraint") {
      return;
    }
    const meta = binding.getMeta();
    if (!meta) {
      return;
    }
    // shortcut: clearing touched also retires edits; prefer a dedicated native reset event if provided.
    if (wasTouched && !meta.isTouched) {
      draft = "";
      owned = undefined;
      retained = undefined;
      binding.retire();
    }
    wasTouched = meta.isTouched;
    // A submit-mode field stays active while it owns a result, such as a forced preflight report
    // made before the native attempt counts itself.
    const isActive =
      isForced ||
      binding.getAttempts() > 0 ||
      (preset.activation === "touch" ? meta.isTouched : owned !== undefined);
    if (!isActive) {
      retireOwned();
      owned = undefined;
      retained = undefined;
      return;
    }
    const failure = preset.check(binding.getValue(), draft);
    if (!failure) {
      retireOwned();
      return;
    }
    const slot = meta.errorMap.onSubmit;
    if (slot === owned && owned?.[0] === failure) {
      return;
    }
    if (slot !== owned) {
      retained = Array.isArray(slot) && ownedResults.has(slot) ? ownedResults.get(slot) : slot;
    }
    const result = [failure, ...getErrors(retained)];
    owned = result;
    ownedResults.set(result, retained);
    binding.setMeta((previous) => ({
      ...previous,
      isTouched: isForced || previous.isTouched,
      errorMap: { ...previous.errorMap, onSubmit: result },
    }));
  }
  // Temporal slots read the live field value, which a pending native change may already hold.
  function createTemporalValidator<Model, Name extends DeepKeys<Model>>(
    validate: SyncCaller<Model, Name>,
    policy: FieldValidityPreset,
    isEdit: boolean,
    isSubmitSlot = false,
  ): SyncSlot<Model, Name> {
    return (props) => {
      const business = runFieldValidator(validate, props);
      if (isSubmitSlot) {
        kept = { value: props.value, business };
      }
      return checkTemporal(props.fieldApi.state.value, isEdit, policy) ?? business;
    };
  }
  // Async validators share native slots; recheck the live value after waiting to prevent stale
  // submits.
  function createTemporalAsyncValidator<Model, Name extends DeepKeys<Model>>(
    validate: AsyncCaller<Model, Name>,
    policy: FieldValidityPreset,
    isEdit: boolean,
  ): AsyncSlot<Model, Name> {
    return async (props) => {
      const business =
        validate === undefined
          ? readKept(props.fieldApi.state.value)
          : await runFieldValidatorAsync(validate, props);
      return checkTemporal(props.fieldApi.state.value, isEdit, policy) ?? business;
    };
  }
  // Every slot but onMount; optional slots only when the caller gave them, as the date members did.
  // Native validation may run a stored wrapper after later commits, so each keeps the policy it was
  // built with, as a render's own wrapper did.
  function buildTemporal<Model, Name extends DeepKeys<Model>>(
    caller: FieldCallerValidators<Model, Name> | undefined,
    policy: FieldValidityPreset = preset,
  ): PresetSlots<Model, Name>["temporal"] {
    return {
      onChange: createTemporalValidator(caller?.onChange, policy, true),
      onChangeAsync: caller?.onChangeAsync
        ? createTemporalAsyncValidator(caller.onChangeAsync, policy, true)
        : undefined,
      onBlur: createTemporalValidator(caller?.onBlur, policy, true),
      onBlurAsync: caller?.onBlurAsync
        ? createTemporalAsyncValidator(caller.onBlurAsync, policy, true)
        : undefined,
      onSubmit: createTemporalValidator(caller?.onSubmit, policy, false, true),
      onSubmitAsync: createTemporalAsyncValidator(caller?.onSubmitAsync, policy, false),
      onDynamic: caller?.onDynamic
        ? createTemporalValidator(caller.onDynamic, policy, false)
        : undefined,
      onDynamicAsync: caller?.onDynamicAsync
        ? createTemporalAsyncValidator(caller.onDynamicAsync, policy, false)
        : undefined,
    };
  }
  // Both submit slots reread the current check after the caller answers, including asyncAlways.
  function buildConstraint<Model, Name extends DeepKeys<Model>>(
    caller: FieldCallerValidators<Model, Name> | undefined,
  ): PresetSlots<Model, Name>["constraint"] {
    const validateAsync = caller?.onSubmitAsync;
    return {
      onSubmit: (props) => {
        const business = runFieldValidator(caller?.onSubmit, props);
        kept = { value: props.value, business };
        return mergeConstraint(business);
      },
      onSubmitAsync: async (props) => {
        const business = await runFieldValidatorAsync(validateAsync, props);
        return mergeConstraint(
          validateAsync === undefined ? readKept(props.fieldApi.state.value) : business,
        );
      },
    };
  }
  // While drafted, submit fails with the draft's message instead of judging the unchanged model.
  function buildNumberDraft<Model, Name extends DeepKeys<Model>>(
    caller: FieldCallerValidators<Model, Name> | undefined,
    policy: FieldValidityPreset = preset,
  ): PresetSlots<Model, Name>["numberDraft"] {
    return {
      onSubmit: (props) =>
        policy.kind === "numberDraft" && binding.hasDraft(binding.name)
          ? policy.message
          : runFieldValidator(caller?.onSubmit, props),
    };
  }
  const builders: SlotBuilders = {
    temporal: buildTemporal,
    constraint: buildConstraint,
    numberDraft: buildNumberDraft,
  };
  // Typed by the member's own preset kind, so a member sees only its preset's slots.
  const kind: Preset["kind"] = initialPreset.kind;
  return {
    // Changed bounds, translations and allowances take effect and republish on the same instance.
    update: (nextBinding: FieldValidityBinding, nextPreset: Preset) => {
      binding = nextBinding;
      preset = nextPreset;
      publish();
    },
    validators: builders[kind],
    // While NumberInput's draft message shows it alone describes the field; the other errors are
    // about the value behind the draft and show again once the draft resolves.
    selectErrors: (
      errorMap: ValidationErrorMap,
      serverErrors: readonly FormFieldError[],
      policy: FieldValidityPreset = preset,
    ): { errorMap: ValidationErrorMap; serverErrors: readonly FormFieldError[] } =>
      policy.kind === "numberDraft" && errorMap.onSubmit === policy.message
        ? { errorMap: { onSubmit: policy.message }, serverErrors: NO_SERVER_ERRORS }
        : { errorMap, serverErrors },
    publish,
    // A control's draft write: unconditional, undefined included, over whatever the slot held.
    setDraftError: (message: string | undefined) => writeSubmitSlot(message),
    // Removes a draft error only while the slot still holds that message, keeping later feedback.
    retireDraftError: (message: string | undefined) => {
      if (message && binding.getMeta()?.errorMap.onSubmit === message) {
        writeSubmitSlot(undefined);
      }
    },
    // TagInput's raw text: any non-empty text, whitespace included, touches the field.
    getDraft: () => draft,
    setDraft: (value: string) => {
      draft = value;
      if (value !== "") {
        binding.setMeta((previous) => ({ ...previous, isTouched: true }));
      }
      publish();
    },
    dispose: () => {
      draft = "";
      retireOwned();
    },
  };
}

export type FieldValidity<Preset extends FieldValidityPreset = FieldValidityPreset> = ReturnType<
  typeof createFieldValidity<Preset>
>;
