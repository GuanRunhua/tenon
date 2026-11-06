import type { DeepKeys } from "@tanstack/react-form";
import { useLayoutEffect, useState } from "react";

import { createFieldValidity } from "../factories/field-validity.factory.ts";
import type {
  FieldCallerValidators,
  FieldValidityBinding,
  FieldValidityMeta,
  FieldValidityPreset,
} from "../factories/field-validity.factory.ts";
import { useTenonFormScope } from "./use-tenon-form-scope.ts";

// The native form calls one field's validity reads and writes.
export type FieldValidityForm<Name> = {
  store: { subscribe: (listener: () => void) => { unsubscribe: () => void } };
  state: { submissionAttempts: number };
  getFieldValue: (name: Name) => unknown;
  getFieldMeta: (name: Name) => FieldValidityMeta | undefined;
  setFieldMeta: (
    name: Name,
    updater: <Meta extends FieldValidityMeta>(previous: Meta) => Meta,
  ) => void;
};

// A member's field validity for its lifetime. The instance follows the form, the name and the
// preset kind; every commit updates its policy, so changed bounds, translations or allowances
// republish on the same instance. Wrappers and error selection take this render's preset, as the
// render's own closures did, since native validation can run a stored wrapper after later commits.
export function useFieldValidity<Name extends string, Preset extends FieldValidityPreset>(
  form: FieldValidityForm<Name>,
  name: Name,
  preset: Preset,
) {
  const { hasDraft, getDraftError } = useTenonFormScope(form.store);
  const [retirement, setRetirement] = useState(0);
  const binding: FieldValidityBinding = {
    name,
    getValue: () => form.getFieldValue(name),
    getMeta: () => form.getFieldMeta(name),
    setMeta: (updater) => form.setFieldMeta(name, updater),
    getAttempts: () => form.state.submissionAttempts,
    hasDraft,
    getDraftError,
    retire: () => setRetirement((value) => value + 1),
  };
  // The Item selects errors with the preset during the first render, so the instance starts with it.
  const [owner, setOwner] = useState(() => ({
    store: form.store,
    name,
    kind: preset.kind,
    validity: createFieldValidity(binding, preset),
  }));
  let current = owner;
  if (owner.store !== form.store || owner.name !== name || owner.kind !== preset.kind) {
    current = {
      store: form.store,
      name,
      kind: preset.kind,
      validity: createFieldValidity(binding, preset),
    };
    setOwner(current);
  }
  const { validity } = current;
  useLayoutEffect(() => {
    const subscription = form.store.subscribe(() => validity.publish());
    return () => {
      subscription.unsubscribe();
      validity.dispose();
    };
  }, [form.store, validity]);
  useLayoutEffect(() => validity.update(binding, preset));
  return {
    ...validity,
    retirement,
    validators: <Model, FieldName extends DeepKeys<Model>>(
      caller: FieldCallerValidators<Model, FieldName> | undefined,
    ) => validity.validators<Model, FieldName>(caller, preset),
    selectErrors: (...[errorMap, serverErrors]: Parameters<typeof validity.selectErrors>) =>
      validity.selectErrors(errorMap, serverErrors, preset),
  };
}
