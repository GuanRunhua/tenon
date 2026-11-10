import { FieldApi, FormApi } from "@tanstack/react-form";
import { afterEach, expect, it } from "vite-plus/test";

import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import type { TenonManagedSubmitMeta } from "../types/tenon-form-feedback.types.ts";
import { createManagedFormOptions } from "../utils/form-options.util.ts";
import { getServerFeedback } from "../utils/server-feedback.util.ts";
import type { ManagedSubmitPort } from "../utils/server-feedback.util.ts";
import { getFormSubmission } from "./form-submission.factory.ts";
import type { FormSubmission } from "./form-submission.factory.ts";

type Model = { name: string };
type Submission = { value: Model; meta: TenonManagedSubmitMeta<undefined>; idempotencyKey: string };
const nameFailure = new TenonRemoteException({
  ...TENON_ERRORS.BAD_REQUEST,
  data: { issues: [{ path: ["name"], code: "MIN_LENGTH", params: { min: 1 } }] },
});
const conflict = new TenonRemoteException(TENON_ERRORS.CONFLICT);
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
});

// A real native form opted into managed options, its port and owner registered the way
// useTenonForm and the semantic Form register them.
function createManagedForm({
  write,
  check,
  checkAsync,
  errorFields = {},
}: {
  write: (submission: Submission) => unknown;
  check?: (value: Model) => string | undefined;
  checkAsync?: () => Promise<string | undefined>;
  errorFields?: ManagedSubmitPort["errorFields"];
}) {
  const form = new FormApi(
    createManagedFormOptions({
      defaultValues: { name: "Sam" },
      validators: {
        onSubmit: ({ value }) => check?.(value),
        onSubmitAsync: async () => checkAsync?.(),
      },
      onSubmit: (submission) => write(submission),
    }),
  );
  cleanups.push(form.mount());
  cleanups.push(new FieldApi({ form, name: "name" }).mount());
  const feedback = getServerFeedback(form);
  cleanups.push(
    feedback.manage({
      errorFields,
      submit: (reportFailure) => form.handleSubmit({ data: undefined, reportFailure }),
    }),
  );
  const detach = feedback.attach();
  cleanups.push(detach);
  return { form, feedback, detach, submission: getFormSubmission(form) };
}

// A plain native form: no managed options and no submit port.
function createPlainForm(check?: (value: Model) => string | undefined) {
  const form = new FormApi({
    defaultValues: { name: "Sam" },
    validators: { onSubmit: ({ value }) => check?.(value) },
    onSubmit: () => undefined,
  });
  cleanups.push(form.mount());
  cleanups.push(new FieldApi({ form, name: "name" }).mount());
  return { form, submission: getFormSubmission(form) };
}

it("resolves a managed attempt's business outcome", async () => {
  let isKeepingOpen = false;
  const { submission } = createManagedForm({ write: () => (isKeepingOpen ? false : undefined) });
  await expect(submission.start().result).resolves.toBe("completed");
  isKeepingOpen = true;
  await expect(submission.start().result).resolves.toBe("kept-open");
});

it("retains an unconfirmed action's key until an observed edit, including edit then revert", async () => {
  const keys: string[] = [];
  let isValid = true;
  const managed = createManagedForm({
    check: () => (isValid ? undefined : "Blocked before sending"),
    write: ({ idempotencyKey }) => {
      keys.push(idempotencyKey);
      throw new TenonCommunicationException("network");
    },
  });
  await expect(managed.submission.start().result).resolves.toBe("failed");
  await expect(managed.submission.start().result).resolves.toBe("failed");
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  isValid = false;
  await expect(managed.submission.start().result).resolves.toBe("failed");
  isValid = true;
  await expect(managed.submission.start().result).resolves.toBe("failed");
  expect(keys[2]).toBe(keys[0]);
  managed.form.setFieldValue("name", "Changed");
  managed.form.setFieldValue("name", "Sam");
  await expect(managed.submission.start().result).resolves.toBe("failed");
  expect(keys[3]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[3]).not.toBe(keys[0]);
});

it.each(["completed", "kept-open", "rejected"] as const)(
  "retires the action key after a %s business outcome",
  async (outcome) => {
    const keys: string[] = [];
    const managed = createManagedForm({
      write: ({ idempotencyKey }) => {
        keys.push(idempotencyKey);
        if (outcome === "rejected") {
          throw conflict;
        }
        return outcome === "kept-open" ? false : undefined;
      },
    });
    const expected = outcome === "rejected" ? "failed" : outcome;
    await expect(managed.submission.start().result).resolves.toBe(expected);
    await expect(managed.submission.start().result).resolves.toBe(expected);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).not.toBe(keys[0]);
  },
);

it("retires the action key after a normal return that performed its own semantic reset", async () => {
  const keys: string[] = [];
  const managed = createManagedForm({
    write: ({ idempotencyKey }) => {
      keys.push(idempotencyKey);
      managed.feedback.retire();
      managed.form.reset();
    },
  });
  await expect(managed.submission.start().result).resolves.toBe("retired");
  await expect(managed.submission.start().result).resolves.toBe("retired");
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).not.toBe(keys[0]);
});

it("keeps a newer pending action's key when a retired completion arrives", async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const keys: string[] = [];
  const managed = createManagedForm({
    write: async ({ idempotencyKey }) => {
      keys.push(idempotencyKey);
      if (keys.length === 1) {
        await first.promise;
        return;
      }
      if (keys.length === 2) {
        await second.promise;
      }
      throw new TenonCommunicationException("network");
    },
  });
  const retired = managed.submission.start();
  await expect.poll(() => keys.length).toBe(1);
  managed.feedback.retire();
  managed.form.reset({ name: "New action" });
  const current = managed.submission.start();
  await expect.poll(() => keys.length).toBe(2);
  first.resolve();
  await expect(retired.result).resolves.toBe("retired");
  second.resolve();
  await expect(current.result).resolves.toBe("failed");
  await expect(managed.submission.start().result).resolves.toBe("failed");
  expect(keys[1]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).not.toBe(keys[0]);
  expect(keys[2]).toBe(keys[1]);
});

it("fails a managed attempt on native validation or a captured failure", async () => {
  let isBlocked = true;
  const { submission } = createManagedForm({
    check: () => (isBlocked ? "Required" : undefined),
    write: () => {
      throw nameFailure;
    },
  });
  await expect(submission.start().result).resolves.toBe("failed");
  isBlocked = false;
  await expect(submission.start().result).resolves.toBe("failed");
});

it("retires a managed attempt that a reset, a newer attempt or owner end overtakes", async () => {
  let during: (() => void) | undefined;
  const managed = createManagedForm({ write: () => during?.() });
  during = () => managed.feedback.retire();
  await expect(managed.submission.start().result).resolves.toBe("retired");

  let newer: Promise<string> | undefined;
  during = () => {
    during = undefined;
    newer = managed.submission.start().result;
  };
  await expect(managed.submission.start().result).resolves.toBe("retired");
  await expect(newer).resolves.toBe("completed");

  during = () => managed.detach();
  await expect(managed.submission.start().result).resolves.toBe("retired");
});

it("settles or fails a plain native attempt", async () => {
  let isBlocked = false;
  const { submission } = createPlainForm(() => (isBlocked ? "Required" : undefined));
  await expect(submission.start().result).resolves.toBe("settled");
  isBlocked = true;
  await expect(submission.start().result).resolves.toBe("failed");
});

it("rejects when reporting a failure throws, even after the report retired the attempt", async () => {
  const broken = new Error("broken binding");
  let isRetiringFirst = false;
  const managed = createManagedForm({
    write: () => {
      throw conflict;
    },
    errorFields: {
      CONFLICT: () => {
        if (isRetiringFirst) {
          managed.feedback.retire();
        }
        throw broken;
      },
    },
  });
  await expect(managed.submission.start().result).rejects.toBe(broken);
  isRetiringFirst = true;
  await expect(managed.submission.start().result).rejects.toBe(broken);
});

it("retires an attempt whose failure arrives after it retired", async () => {
  const managed = createManagedForm({
    write: () => {
      managed.feedback.retire();
      throw nameFailure;
    },
  });
  await expect(managed.submission.start().result).resolves.toBe("retired");
});

it("issues the token before business code runs", async () => {
  const issued: { token?: symbol } = {};
  let isCurrentInCallback = false;
  const { submission } = createManagedForm({
    write: () => {
      isCurrentInCallback = submission.isCurrent(issued.token);
    },
  });
  const started = submission.start();
  issued.token = started.token;
  await expect(started.result).resolves.toBe("completed");
  expect(isCurrentInCallback).toBe(true);
  expect(submission.isCurrent(started.token)).toBe(true);
});

it("invalidates the token on a native submit it did not start, never on a reset", async () => {
  const { form, submission } = createManagedForm({ write: () => undefined });
  const first = submission.start();
  await first.result;
  form.reset();
  expect(submission.isCurrent(first.token)).toBe(true);
  // The raw submit reuses the number the first attempt had before the reset.
  await form.handleSubmit();
  expect(submission.isCurrent(first.token)).toBe(false);
});

it("keeps a managed result when raw native calls land during its business callback", async () => {
  let raw: (() => Promise<void>) | undefined;
  const managed = createManagedForm({
    write: async () => {
      // The raw call runs this callback again; by then raw is cleared.
      if (raw) {
        const call = raw;
        raw = undefined;
        await call();
      }
    },
  });
  raw = () => managed.form.handleSubmit();
  const submitted = managed.submission.start();
  await expect(submitted.result).resolves.toBe("completed");
  expect(managed.submission.isCurrent(submitted.token)).toBe(false);

  raw = async () => managed.form.reset();
  const reset = managed.submission.start();
  await expect(reset.result).resolves.toBe("completed");
  expect(managed.submission.isCurrent(reset.token)).toBe(true);
});

it("invalidates the token when a store subscriber submits raw during its dispatch", async () => {
  let hasReentered = false;
  const plain = new FormApi({ defaultValues: { name: "Sam" }, onSubmit: () => undefined });
  cleanups.push(plain.mount());
  // Subscribed before the module, so it runs first and the module may see one coalesced count.
  const subscription = plain.store.subscribe(() => {
    if (!hasReentered && plain.state.submissionAttempts === 1) {
      hasReentered = true;
      void plain.handleSubmit();
    }
  });
  cleanups.push(() => subscription.unsubscribe());
  const submission = getFormSubmission(plain);
  const started = submission.start();
  await started.result;
  expect(hasReentered).toBe(true);
  expect(submission.isCurrent(started.token)).toBe(false);
});

it("keeps a nested submission intact when a store subscriber starts it during a dispatch", async () => {
  let nested: FormSubmission | undefined;
  const managed = createManagedForm({ write: () => undefined });
  // Recreate the module's position: this subscriber registers after the module, which runs first.
  const subscription = managed.form.store.subscribe(() => {
    if (!nested && managed.form.state.submissionAttempts === 1) {
      nested = managed.submission.start();
    }
  });
  cleanups.push(() => subscription.unsubscribe());
  const outer = managed.submission.start();
  await expect(outer.result).resolves.toBe("retired");
  await expect(nested?.result).resolves.toBe("completed");
  expect(managed.submission.isCurrent(outer.token)).toBe(false);
  expect(managed.submission.isCurrent(nested?.token)).toBe(true);
});

it("retires a nested submission's token when a raw submit follows it inside the same dispatch", async () => {
  let nested: FormSubmission | undefined;
  const managed = createManagedForm({ write: () => undefined });
  const subscription = managed.form.store.subscribe(() => {
    if (!nested && managed.form.state.submissionAttempts === 1) {
      nested = managed.submission.start();
      void managed.form.handleSubmit();
    }
  });
  cleanups.push(() => subscription.unsubscribe());
  const outer = managed.submission.start();
  // Checked before any later store notification could invalidate it.
  expect(managed.submission.isCurrent(nested?.token)).toBe(false);
  await expect(outer.result).resolves.toBe("retired");
  await nested?.result;
});

it("completes a managed attempt despite a raw reset during its asynchronous validation", async () => {
  const validation = Promise.withResolvers<string | undefined>();
  const managed = createManagedForm({
    write: () => undefined,
    checkAsync: () => validation.promise,
  });
  const started = managed.submission.start();
  managed.form.reset();
  validation.resolve(undefined);
  await expect(started.result).resolves.toBe("completed");
  expect(managed.submission.isCurrent(started.token)).toBe(true);
});
