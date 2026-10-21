import { expect, it } from "vite-plus/test";

import { getFormSubmitOutcomes, runFormSubmit } from "./form-submit-outcome.util.ts";

it("shares one opt-in neutral owner across native views and consumes each outcome once", () => {
  const form = { store: {} };
  const outcomes = getFormSubmitOutcomes(form);
  expect(getFormSubmitOutcomes({ store: form.store })).toBe(outcomes);
  expect(getFormSubmitOutcomes({ store: {} })).not.toBe(outcomes);
  outcomes.record(1, "completed");
  outcomes.record(2, "kept-open");
  expect(outcomes.take(2)).toBe("kept-open");
  expect(outcomes.take(2)).toBeUndefined();
  outcomes.clear();
  expect(outcomes.take(1)).toBeUndefined();
});

it("captures the native attempt before business reset and preserves raw rejection", async () => {
  const formApi = { store: {}, state: { submissionAttempts: 3 } };
  const outcomes = getFormSubmitOutcomes(formApi);
  const meta = {
    reportFailure: (error: unknown): never => {
      throw error;
    },
  };
  await runFormSubmit(
    () => {
      formApi.state.submissionAttempts = 0;
      return false;
    },
    { formApi, meta },
  );
  expect(outcomes.take(3)).toBe("kept-open");
  expect(outcomes.take(0)).toBeUndefined();
  const failure = new Error("Business failed");
  await expect(
    runFormSubmit(
      () => {
        throw failure;
      },
      { formApi, meta },
    ),
  ).rejects.toBe(failure);
  expect(outcomes.take(0)).toBe("escaped");
});
