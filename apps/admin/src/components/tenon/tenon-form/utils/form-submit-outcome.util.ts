import type { TenonFormSubmitOutcome } from "../types/tenon-form-outcome.types.ts";
import { findManagedInvocation } from "./server-feedback.util.ts";

type FormSubmission = {
  formApi: { store: object; state: { submissionAttempts: number } };
  meta: { reportFailure: (error: unknown) => void };
};
export type FormSubmitOutcomes = ReturnType<typeof createFormSubmitOutcomes>;
const owners = new WeakMap<object, FormSubmitOutcomes>();

// Only workflows that consume business outcomes opt in; ordinary managed Forms keep no outcome log.
function createFormSubmitOutcomes() {
  const outcomes = new Map<number, TenonFormSubmitOutcome>();
  return {
    record(submissionAttempt: number, outcome: TenonFormSubmitOutcome) {
      outcomes.set(submissionAttempt, outcome);
    },
    clear() {
      outcomes.clear();
    },
    take(submissionAttempt: number) {
      const outcome = outcomes.get(submissionAttempt);
      outcomes.delete(submissionAttempt);
      return outcome;
    },
  };
}

// All views of one native Form share the same store and the same workflow outcome owner.
export function getFormSubmitOutcomes(form: { store: object }): FormSubmitOutcomes {
  let outcomes = owners.get(form.store);
  if (!outcomes) {
    outcomes = createFormSubmitOutcomes();
    owners.set(form.store, outcomes);
  }
  return outcomes;
}

// Capture the attempt before business reset can restart native numbering; feedback still owns liveness.
export async function runFormSubmit<Submission extends FormSubmission>(
  onSubmit: ((submission: Submission) => unknown) | undefined,
  submission: Submission,
): Promise<void> {
  const outcomes = owners.get(submission.formApi.store);
  if (!outcomes) {
    throw new Error("Tenon form submit outcome owner is missing");
  }
  const submissionAttempt = submission.formApi.state.submissionAttempts;
  const invocation = findManagedInvocation(submission.meta);
  let outcome: TenonFormSubmitOutcome;
  try {
    outcome = (await onSubmit?.(submission)) === false ? "kept-open" : "completed";
  } catch (error) {
    try {
      submission.meta.reportFailure(error);
    } catch (escaped) {
      outcomes.record(submissionAttempt, "escaped");
      throw escaped;
    }
    outcome = "captured-failure";
  }
  if (invocation && !invocation.enter()) {
    return;
  }
  outcomes.record(
    submissionAttempt,
    invocation?.hasCapturedFailure() ? "captured-failure" : outcome,
  );
}
