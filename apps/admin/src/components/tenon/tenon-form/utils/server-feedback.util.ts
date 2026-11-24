import { makePathArray } from "@tanstack/react-form";

import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";
import type { TenonErrorCode } from "@tenon/exceptions";

import type { TenonServerFeedbackState } from "../types/tenon-form-feedback.types.ts";

// The native parts the feedback source reads: values for relevant edits and field registration
// for mapping. Values, validators and native error maps stay with the native form.
export type ServerFeedbackForm = {
  store: {
    get: () => { values: unknown };
    subscribe: (listener: () => void) => { unsubscribe: () => void };
  };
  fieldInfo: Record<string, unknown>;
};

// A code's field name, or a resolver that reads it from the failure; checked against registered
// fields when the failure arrives.
type ErrorFieldBindings = Partial<
  Record<TenonErrorCode, string | ((error: TenonRemoteException) => string | undefined)>
>;
// Segments of a model value path, array indices as numbers.
type ValuePath = readonly (string | number)[];

// The latest committed managed options of a form opted in through useTenonForm: its error bindings
// and a typed port that submits natively with one attempt's own metadata, built around the given
// reporter from the latest business onSubmitMeta.
export type ManagedSubmitPort = {
  errorFields: ErrorFieldBindings;
  submit: (reportFailure: (error: unknown) => void) => Promise<void>;
};

type ManagedInvocation = {
  // Binds the attempt to its business callback; false once a reset, feedback retirement or owner
  // end retired it.
  enter: () => boolean;
  report: (error: unknown) => void;
  hasCapturedFailure: () => boolean;
};

// One managed attempt as its semantic owner sees it: the native submission it started, whether it
// is still the live attempt and the kit-internal outcome of whether its failure entered feedback.
// It is not a persistence receipt; acknowledgement stays with business code.
export type ManagedAttempt = {
  submission: Promise<void>;
  isCurrent: () => boolean;
  hasCapturedFailure: () => boolean;
};

export type ServerFeedback = ReturnType<typeof createServerFeedback>;

const NO_FEEDBACK: TenonServerFeedbackState = { fields: new Map(), formErrors: [] };
// Keyed by each managed attempt's own reporter, which its fresh metadata object carries through
// native async validation, so a late callback still identifies its attempt.
const invocations = new WeakMap<object, ManagedInvocation>();
const sources = new WeakMap<object, ServerFeedback>();

// The managed attempt a native submission carries, or undefined for raw native metadata.
export function findManagedInvocation(meta: unknown) {
  if (typeof meta !== "object" || meta === null || !("reportFailure" in meta)) {
    return undefined;
  }
  const { reportFailure } = meta;
  return typeof reportFailure === "function" ? invocations.get(reportFailure) : undefined;
}

// Only plain objects and arrays are walked for changes; a Date, File or class instance is one value.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Appends each path at which two value snapshots differ, stopping at the first difference on a
// branch. Structural sharing keeps unchanged subtrees identical, so equal branches end at once. A
// missing key, an array length change or a shape change is a difference at that path, so every
// index-keyed issue under a resized array is affected.
function collectChanges(before: unknown, after: unknown, path: ValuePath, changes: ValuePath[]) {
  if (Object.is(before, after)) {
    return;
  }
  if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    for (const [index, item] of before.entries()) {
      collectChanges(item, after[index], [...path, index], changes);
    }
    return;
  }
  if (isPlainObject(before) && isPlainObject(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (Object.hasOwn(before, key) && Object.hasOwn(after, key)) {
        collectChanges(before[key], after[key], [...path, key], changes);
      } else {
        changes.push([...path, key]);
      }
    }
    return;
  }
  changes.push(path);
}

// A change affects a field's issue when it is at the field's path, inside it or at an ancestor,
// whichever field name format the form uses. A sibling or another array item is unrelated.
function isAffected(name: string, changes: readonly ValuePath[]) {
  const path = makePathArray(name);
  return changes.some((change) =>
    change.slice(0, path.length).every((segment, index) => String(segment) === String(path[index])),
  );
}

// One source per native store, shared by its owner and every reader.
export function getServerFeedback(form: ServerFeedbackForm): ServerFeedback {
  let feedback = sources.get(form.store);
  if (!feedback) {
    feedback = createServerFeedback(form);
    sources.set(form.store, feedback);
  }
  return feedback;
}

// Owns structured server issues, their applicability and the live attempt. Relevant edits are
// observed while an owner is attached, so an edit followed by a revert still retires an issue.
function createServerFeedback(form: ServerFeedbackForm) {
  let state = NO_FEEDBACK;
  let port: ManagedSubmitPort | undefined;
  let current: ManagedInvocation | undefined;
  // Value paths changed since the live attempt entered its business callback, recorded whether or
  // not a field was registered there at the time.
  let edited: ValuePath[] | undefined;
  let owners = 0;
  let subscription: { unsubscribe: () => void } | undefined;
  let previousValues: unknown;
  const listeners = new Set<(state: TenonServerFeedbackState) => void>();
  const retirements = new Set<() => void>();

  // Every change replaces the snapshot, so selector readers compare by identity.
  function publish(next: TenonServerFeedbackState) {
    state = next;
    for (const listener of listeners) {
      listener(state);
    }
  }
  // Retiring the live attempt also discards its feedback; a later report then has no target.
  function retire() {
    current = undefined;
    edited = undefined;
    if (state.fields.size > 0 || state.formErrors.length > 0) {
      publish(NO_FEEDBACK);
    }
    for (const listener of retirements) {
      listener();
    }
  }
  // Registration, not visibility: a hidden Item keeps its native field mounted.
  function isRegistered(name: string) {
    const info = form.fieldInfo[name];
    return typeof info === "object" && info !== null && "instance" in info && !!info.instance;
  }
  // A value change retires the displayed issues it affects and is recorded for the live attempt;
  // form-level feedback survives unrelated edits.
  function observe() {
    const values = form.store.get().values;
    if (values === previousValues) {
      return;
    }
    const before = previousValues;
    previousValues = values;
    if (!edited && state.fields.size === 0) {
      return;
    }
    const changes: ValuePath[] = [];
    collectChanges(before, values, [], changes);
    edited?.push(...changes);
    let fields: Map<string, readonly FormFieldError[]> | undefined;
    for (const name of state.fields.keys()) {
      if (isAffected(name, changes)) {
        fields ??= new Map(state.fields);
        fields.delete(name);
      }
    }
    if (fields) {
      publish({ ...state, fields });
    }
  }
  // Classifies each issue once: exact registered paths and registered semantic bindings, resolved
  // from the failure where a resolver binds the code, become field issues; everything else stays
  // form-level. Issues of fields whose values changed during the request are dropped rather than
  // relabelled as form errors. Only a remote error can be absorbed by its fields; any other
  // captured value, undefined included, stays form-level, where the error helpers give it their
  // generic communication or local-error copy.
  function publishFailure(
    error: unknown,
    errorFields: ErrorFieldBindings,
    changes: readonly ValuePath[],
  ) {
    const registered = Object.keys(form.fieldInfo).filter(isRegistered);
    const bindings: Partial<Record<TenonErrorCode, string>> = {};
    if (error instanceof TenonRemoteException) {
      const binding = errorFields[error.code];
      const target = typeof binding === "function" ? binding(error) : binding;
      if (target !== undefined && registered.includes(target)) {
        bindings[error.code] = target;
      }
    }
    const mapped = getFormErrors(
      error,
      Object.fromEntries(registered.map((name) => [name, Array<FormFieldError>()])),
      bindings,
    );
    const fields = new Map(state.fields);
    for (const [name, issues] of Object.entries(mapped.fields)) {
      if (issues.length > 0 && !isAffected(name, changes)) {
        fields.set(name, [...(fields.get(name) ?? []), ...issues]);
      }
    }
    const isAbsorbed = error instanceof TenonRemoteException && mapped.formError === undefined;
    publish({
      fields,
      formErrors: isAbsorbed ? state.formErrors : [...state.formErrors, mapped.formError],
    });
  }
  // One attempt's continuation: it publishes only while it is still the live attempt.
  function createInvocation(errorFields: ErrorFieldBindings): ManagedInvocation {
    let isCaptured = false;
    const invocation: ManagedInvocation = {
      enter() {
        if (current !== invocation) {
          return false;
        }
        // The baseline is the submitted values: native reads them only once validation finished.
        if (!edited) {
          edited = [];
          previousValues = form.store.get().values;
        }
        return true;
      },
      report(error) {
        if (!invocation.enter() || !edited) {
          return;
        }
        isCaptured = true;
        publishFailure(error, errorFields, edited);
      },
      hasCapturedFailure: () => isCaptured,
    };
    return invocation;
  }

  return {
    get: () => state,
    subscribe(listener: (state: TenonServerFeedbackState) => void) {
      listeners.add(listener);
      return {
        unsubscribe: () => {
          listeners.delete(listener);
        },
      };
    },
    // An owner keeps edit observation alive; the last owner's end retires its continuations.
    attach() {
      let isAttached = true;
      owners += 1;
      if (owners === 1) {
        previousValues = form.store.get().values;
        subscription = form.store.subscribe(observe);
      }
      return () => {
        if (!isAttached) {
          return;
        }
        isAttached = false;
        owners -= 1;
        if (owners === 0) {
          subscription?.unsubscribe();
          subscription = undefined;
          retire();
        }
      };
    },
    // useTenonForm keeps its latest committed options here; its cleanup removes only its own port.
    manage(next: ManagedSubmitPort) {
      port = next;
      return () => {
        if (port === next) {
          port = undefined;
        }
      };
    },
    isManaged: () => port !== undefined,
    // Starts a managed attempt with the latest committed options: older continuations retire and
    // prior feedback clears before native validation. A plain native form starts nothing.
    begin(): ManagedAttempt | undefined {
      if (!port) {
        return undefined;
      }
      retire();
      const invocation = createInvocation(port.errorFields);
      current = invocation;
      invocations.set(invocation.report, invocation);
      return {
        submission: port.submit(invocation.report),
        isCurrent: () => current === invocation,
        hasCapturedFailure: invocation.hasCapturedFailure,
      };
    },
    // A real reset or discard retires the live attempt and its feedback, even for equal values.
    retire,
    // The submission module hears every retirement, which frees a form held by its pending attempt;
    // like the module, the listener lives as long as the store.
    onRetire(listener: () => void) {
      retirements.add(listener);
    },
  };
}
