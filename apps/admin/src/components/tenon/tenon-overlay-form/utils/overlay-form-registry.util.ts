import type {
  TenonOverlayBrand,
  TenonOverlayKind,
  TenonOverlayOutcome,
} from "../types/tenon-overlay-form.types.ts";

// The outcomes of one overlay form's native invocations, keyed by native submission attempt. Its
// container clears them before an owned submission and takes that attempt's own entry afterwards,
// so a raw native call or a retired attempt never stands in for it.
export type OverlayOutcomes = ReturnType<typeof createOverlayOutcomes>;

// What a creation hook registered for its native form: the container kind, whether the form was
// created with onSubmit, and where its invocations record their outcomes.
export type OverlayFormRegistration = {
  kind: TenonOverlayKind;
  hasSubmit: boolean;
  outcomes: OverlayOutcomes;
};

// Keyed by the native store, which the form and every FormApi view of it share.
const registrations = new WeakMap<object, OverlayFormRegistration>();

function createOverlayOutcomes() {
  const outcomes = new Map<number, TenonOverlayOutcome>();
  return {
    record(submissionAttempt: number, outcome: TenonOverlayOutcome) {
      outcomes.set(submissionAttempt, outcome);
    },
    clear() {
      outcomes.clear();
    },
    // Reads an attempt's outcome once; undefined when no business callback ran for it.
    take(submissionAttempt: number) {
      const outcome = outcomes.get(submissionAttempt);
      outcomes.delete(submissionAttempt);
      return outcome;
    },
  };
}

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
    registrations.set(form.store, { kind, hasSubmit, outcomes: createOverlayOutcomes() });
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
