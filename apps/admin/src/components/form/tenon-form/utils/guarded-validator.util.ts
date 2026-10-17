import type {
  DeepKeys,
  DeepValue,
  FieldValidateOrFn,
  FieldAsyncValidateOrFn,
  FieldValidateFn,
  FieldValidateAsyncFn,
} from "@tanstack/react-form";

import { runFieldValidator, runFieldValidatorAsync } from "./field-validator.util.ts";

// Preserve native callback/schema scheduling and let the mounted guard retain the caller result.
export function createGuardedValidator<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  merge: (business: unknown) => unknown,
): FieldValidateFn<Model, Name, DeepValue<Model, Name>> {
  return (props) => merge(runFieldValidator(validate, props));
}

// Both submit slots reread the mounted guard after awaiting, including asyncAlways success.
export function createGuardedAsyncValidator<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  merge: (business: unknown) => unknown,
): FieldValidateAsyncFn<Model, Name, DeepValue<Model, Name>> {
  return async (props) => merge(await runFieldValidatorAsync(validate, props));
}
