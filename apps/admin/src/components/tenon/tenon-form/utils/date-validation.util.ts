import type {
  DeepKeys,
  DeepValue,
  FieldValidateAsyncFn,
  FieldAsyncValidateOrFn,
  FieldValidateFn,
  FieldValidateOrFn,
} from "@tanstack/react-form";

import { runFieldValidator, runFieldValidatorAsync } from "./field-validator.util.ts";

// Preserve native callbacks/schemas while giving intrinsic editing errors precedence.
export function createDateValidator<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  check: (value: unknown) => string | undefined,
  retainBusiness?: (business: unknown, value: unknown) => void,
): FieldValidateFn<Model, Name, DeepValue<Model, Name>> {
  return (props) => {
    const business = runFieldValidator(validate, props);
    retainBusiness?.(business, props.value);
    return check(props.fieldApi.state.value) ?? business;
  };
}

// Async validators share native slots; recheck live state after waiting to prevent stale submits.
export function createDateAsyncValidator<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  check: (value: unknown) => string | undefined,
  getSyncBusiness?: (value: unknown) => unknown,
): FieldValidateAsyncFn<Model, Name, DeepValue<Model, Name>> {
  return async (props) => {
    const business =
      validate === undefined
        ? getSyncBusiness?.(props.fieldApi.state.value)
        : await runFieldValidatorAsync(validate, props);
    return check(props.fieldApi.state.value) ?? business;
  };
}
