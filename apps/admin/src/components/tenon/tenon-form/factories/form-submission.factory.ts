import { deepEqual } from "@tanstack/react-router";

import { getServerFeedback } from "../utils/server-feedback.util.ts";
import type { ManagedAttempt } from "../utils/server-feedback.util.ts";

// Identifies one submission the module started; compared by identity only.
export type FormSubmissionToken = symbol;
// What one submission came to. completed, kept-open and retired apply to managed forms, settled
// to plain native forms, and blocked to a start refused while another was pending or by an adapter.
export type FormSubmitResult =
  | "completed"
  | "kept-open"
  | "failed"
  | "blocked"
  | "retired"
  | "settled";
// A started submission: its token (absent when blocked) and its result, which rejects only when an
// exception escaped uncaptured.
export type FormSubmission = {
  token: FormSubmissionToken | undefined;
  result: Promise<FormSubmitResult>;
};
type BusinessOutcome = "completed" | "kept-open";
// The native form the module reads; structurally the ServerFeedback form, plus submit state.
type SubmissionForm = {
  store: {
    get: () => {
      values: unknown;
      submissionAttempts: number;
      isSubmitting: boolean;
      isSubmitSuccessful: boolean;
    };
    subscribe: (listener: () => void) => { unsubscribe: () => void };
  };
  fieldInfo: Record<string, unknown>;
  handleSubmit: () => Promise<void>;
};
type SubmissionRecord = {
  token: FormSubmissionToken;
  attempt: ManagedAttempt | undefined;
  outcome: BusinessOutcome | undefined;
  hasBusinessInvocation: boolean;
  isTokenValid: boolean;
};
export type FormSubmissionModule = ReturnType<typeof createFormSubmissionModule>;

const modules = new WeakMap<object, FormSubmissionModule>();

// One module per native store, shared by both adapters and the managed onSubmit wrapper.
export function getFormSubmissionModule(form: SubmissionForm): FormSubmissionModule {
  let submission = modules.get(form.store);
  if (!submission) {
    submission = createFormSubmissionModule(form);
    modules.set(form.store, submission);
  }
  return submission;
}

// Owns submission tokens, business outcomes and the action key. ServerFeedback decides managed
// liveness; only the latest submission can retire the action key when it settles.
function createFormSubmissionModule(form: SubmissionForm) {
  const serverFeedback = getServerFeedback(form);
  let current: SubmissionRecord | undefined;
  // The latest record whose managed attempt was live when it started; outcomes go only there.
  let managed: SubmissionRecord | undefined;
  let key: string | undefined;
  let isUnconfirmed = false;
  let previousValues = form.store.get().values;
  let owning = 0;
  let lastCount = form.store.get().submissionAttempts;
  // The last started submission until its result settles; a semantic start waits for it.
  let pending: SubmissionRecord | undefined;
  const pendingListeners = new Set<() => void>();
  function notifyPending() {
    for (const listener of pendingListeners) {
      listener();
    }
  }
  // A managed attempt that a reset, feedback retirement or owner end retired holds the form no
  // longer, so a new action can start while its old request is outstanding. Native isSubmitting is
  // not read: a throwing submit-time validator leaves it true.
  function isPending() {
    return pending !== undefined && (pending.attempt?.isCurrent() ?? true);
  }
  serverFeedback.onRetire(notifyPending);
  // Delivered counts can coalesce, so start() attributes its own window by count. Outside it, a
  // native submit the module did not start invalidates the token; a reset does not. The
  // subscription lives as long as the store.
  form.store.subscribe(() => {
    const state = form.store.get();
    if (!state.isSubmitting && !deepEqual(previousValues, state.values, false, true)) {
      key = undefined;
    }
    previousValues = state.values;
    if (owning > 0) {
      return;
    }
    const count = form.store.get().submissionAttempts;
    if (count > lastCount && current) {
      current.isTokenValid = false;
    }
    lastCount = count;
  });

  async function classify(
    record: SubmissionRecord,
    submission: Promise<void>,
  ): Promise<FormSubmitResult> {
    await submission;
    const { attempt } = record;
    if (!attempt) {
      return form.store.get().isSubmitSuccessful ? "settled" : "failed";
    }
    // Retirement before completion: an attempt a reset or owner end retired claims nothing, even
    // when its business callback finished.
    if (!attempt.isCurrent()) {
      return "retired";
    }
    if (!form.store.get().isSubmitSuccessful || attempt.hasCapturedFailure()) {
      return "failed";
    }
    if (!record.outcome) {
      throw new Error("A live managed submission finished without its business outcome");
    }
    return record.outcome;
  }

  return {
    // The unchanged action keeps one key only after an unconfirmed managed attempt.
    idempotencyKey() {
      key ??= crypto.randomUUID();
      if (current) {
        current.hasBusinessInvocation = true;
      }
      return key;
    },
    // Starts a submission and returns its token before business onSubmit can run. While an earlier
    // one is pending it starts nothing, so a second Enter or click cannot send a second request.
    start(): FormSubmission {
      if (isPending()) {
        return { token: undefined, result: Promise.resolve("blocked") };
      }
      const token = Symbol("form submission");
      const record: SubmissionRecord = {
        token,
        attempt: undefined,
        outcome: undefined,
        hasBusinessInvocation: false,
        isTokenValid: true,
      };
      current = record;
      pending = record;
      notifyPending();
      isUnconfirmed = false;
      const before = form.store.get().submissionAttempts;
      let attempt: ManagedAttempt | undefined;
      let submission: Promise<void>;
      owning += 1;
      try {
        attempt = serverFeedback.begin();
        submission = attempt ? attempt.submission : form.handleSubmit();
      } finally {
        owning -= 1;
      }
      // Native submission counts its attempt synchronously. Any other change in the window, such
      // as a subscriber submitting reentrantly, means this is no longer the latest submission.
      const after = form.store.get().submissionAttempts;
      if (after !== before + 1) {
        record.isTokenValid = false;
      }
      // A semantic start inside this window is refused, so this is still the current record.
      lastCount = after;
      record.attempt = attempt;
      if (attempt?.isCurrent()) {
        managed = record;
      }
      return {
        token,
        result: classify(record, submission).finally(() => {
          // A retired completion cannot retire a newer action's key.
          if (current === record && record.hasBusinessInvocation && !isUnconfirmed) {
            key = undefined;
          }
          if (pending === record) {
            pending = undefined;
            notifyPending();
          }
        }),
      };
    },
    // Whether a started submission holds the form; form.Submit subscribes to show it as busy.
    isPending,
    subscribe(this: void, listener: () => void) {
      pendingListeners.add(listener);
      return () => {
        pendingListeners.delete(listener);
      };
    },
    isCurrent: (token: FormSubmissionToken | undefined) =>
      current !== undefined && current.token === token && current.isTokenValid,
    // Only the managed onSubmit wrapper records, after it confirmed its invocation is the live one.
    record(outcome: BusinessOutcome | "unconfirmed") {
      if (managed?.attempt?.isCurrent()) {
        if (outcome === "unconfirmed") {
          isUnconfirmed = true;
          return;
        }
        managed.outcome = outcome;
      }
    },
  };
}
