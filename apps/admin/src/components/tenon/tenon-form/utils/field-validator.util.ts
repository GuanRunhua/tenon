import { isStandardSchemaValidator, standardSchemaValidators } from "@tanstack/react-form";
import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateAsyncFn,
  FieldValidateFn,
  FieldValidateOrFn,
} from "@tanstack/react-form";

// Runs a caller's field validator, function or Standard Schema, as TanStack would on its own.
export function runFieldValidator<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  props: Parameters<FieldValidateFn<Model, Name, DeepValue<Model, Name>>>[0],
): unknown {
  if (validate === undefined) {
    return undefined;
  }
  return isStandardSchemaValidator(validate)
    ? standardSchemaValidators.validate({ value: props.value, validationSource: "field" }, validate)
    : validate(props);
}

// The asynchronous counterpart; members compose its result after awaiting it.
export async function runFieldValidatorAsync<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  props: Parameters<FieldValidateAsyncFn<Model, Name, DeepValue<Model, Name>>>[0],
): Promise<unknown> {
  if (validate === undefined) {
    return undefined;
  }
  return isStandardSchemaValidator(validate)
    ? standardSchemaValidators.validateAsync(
        { value: props.value, validationSource: "field" },
        validate,
      )
    : validate(props);
}
