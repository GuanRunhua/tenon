import { getServerFeedback } from "../utils/server-feedback.util.ts";
import type { ManagedAttempt } from "../utils/server-feedback.util.ts";

// Identifies one submission the module started; compared by identity only.
export type FormSubmissionToken = symbol;
// What one submission came to. completed, kept-open and retired apply to managed forms, settled
// to plain native forms, and blocked only to an adapter that refused to start one.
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
    get: () => { values: unknown; submissionAttempts: number; isSubmitSuccessful: boolean };
    subscribe: (listener: () => void) => { unsubscribe: () => void };
  };
  fieldInfo: Record<string, unknown>;
  handleSubmit: () => Promise<void>;
};
type SubmissionRecord = {
  token: FormSubmissionToken;
  attempt: ManagedAttempt | undefined;
  outcome: BusinessOutcome | undefined;
  isTokenValid: boolean;
};
export type FormSubmissionModule = ReturnType<typeof createFormSubmission>;

const modules = new WeakMap<object, FormSubmissionModule>();

// One module per native store, shared by both adapters and the managed onSubmit wrapper.
export function getFormSubmission(form: SubmissionForm): FormSubmissionModule {
  let submission = modules.get(form.store);
  if (!submission) {
    submission = createFormSubmission(form);
    modules.set(form.store, submission);
  }
  return submission;
}

// Owns the current submission's token and business outcome. ServerFeedback decides whether a
// managed attempt is still live; the token only answers whether the submission is still the
// latest native one, for an owner that checks its identity mid-callback.
function createFormSubmission(form: SubmissionForm) {
  const serverFeedback = getServerFeedback(form);
  let current: SubmissionRecord | undefined;
  // The latest record whose managed attempt was live when it started; outcomes go only there.
  let managed: SubmissionRecord | undefined;
  let owning = 0;
  let lastCount = form.store.get().submissionAttempts;
  // Delivered counts can coalesce, so start() attributes its own window by count. Outside it, a
  // native submit the module did not start invalidates the token; a reset does not. The
  // subscription lives as long as the store.
  form.store.subscribe(() => {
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
    // Retirement before completion: an attempt a reset, a newer attempt or owner end overtook
    // claims nothing, even when its business callback finished.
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
    // Starts a submission and returns its token before business onSubmit can run.
    start(): { token: FormSubmissionToken; result: Promise<FormSubmitResult> } {
      const token = Symbol("form submission");
      const record: SubmissionRecord = {
        token,
        attempt: undefined,
        outcome: undefined,
        isTokenValid: true,
      };
      current = record;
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
      // A submission started reentrantly inside this window has already recorded its own count, so
      // only a native submit above that count, also unseen while the window was open, retires it.
      if (current === record) {
        lastCount = after;
      } else if (current && after > lastCount) {
        current.isTokenValid = false;
        lastCount = after;
      }
      record.attempt = attempt;
      if (attempt?.isCurrent()) {
        managed = record;
      }
      return { token, result: classify(record, submission) };
    },
    isCurrent: (token: FormSubmissionToken | undefined) =>
      current !== undefined && current.token === token && current.isTokenValid,
    // Only the managed onSubmit wrapper records, after it confirmed its invocation is the live one.
    record(outcome: BusinessOutcome) {
      if (managed?.attempt?.isCurrent()) {
        managed.outcome = outcome;
      }
    },
  };
}
