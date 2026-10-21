import { getFormSubmitOutcomes } from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";
import type { FormSubmitOutcomes } from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";

import type { TenonOverlayBrand, TenonOverlayKind } from "../types/tenon-overlay-form.types.ts";

// What a creation hook registered for its native form: the container kind, whether the form was
// created with onSubmit, and where its invocations record their outcomes.
export type OverlayFormRegistration = {
  kind: TenonOverlayKind;
  hasSubmit: boolean;
  outcomes: FormSubmitOutcomes;
};

// Keyed by the native store, which the form and every FormApi view of it share.
const registrations = new WeakMap<object, OverlayFormRegistration>();

// Registers the form on its first render and checks every later one against it, so the type brand
// always matches the registration. A form keeps its kind, and onSubmit is never added or removed.
export function registerOverlayForm<
  Form extends { store: object },
  Kind extends TenonOverlayKind,
  HasSubmit extends boolean,
>(
  form: Form,
  kind: Kind,
  hasSubmit: HasSubmit,
): asserts form is Form & TenonOverlayBrand<Kind, HasSubmit> {
  const registration = registrations.get(form.store);
  if (!registration) {
    registrations.set(form.store, { kind, hasSubmit, outcomes: getFormSubmitOutcomes(form) });
    return;
  }
  if (registration.kind !== kind || registration.hasSubmit !== hasSubmit) {
    throw new Error(
      "A Tenon overlay form keeps its kind and its onSubmit for its whole interaction",
    );
  }
}

// The registration of a form created by an overlay hook; undefined for any other native form.
export function findOverlayForm(form: { store: object }) {
  return registrations.get(form.store);
}
