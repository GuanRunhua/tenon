import { FieldApi, FormApi } from "@tanstack/react-form";
import type { DeepKeys } from "@tanstack/react-form";
import { afterEach, expect, it } from "vite-plus/test";

import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import type { TenonManagedSubmitMeta } from "../types/tenon-form-feedback.types.ts";
import { createManagedFormOptions } from "./form-options.util.ts";
import { findManagedInvocation, getServerFeedback } from "./server-feedback.util.ts";
import type { ManagedSubmitPort } from "./server-feedback.util.ts";

type Model = {
  name: string;
  email: string;
  contact: { phone: string; email: string };
  rows: { amount: number }[];
  unrendered: string;
};
type Submission = { value: Model; meta: TenonManagedSubmitMeta<{ origin: string } | undefined> };
const DEFAULTS: Model = {
  name: "Sam",
  email: "sam@example.test",
  contact: { phone: "0400", email: "sam@contact.test" },
  rows: [{ amount: 1 }, { amount: 2 }],
  unrendered: "kept",
};
const NAME_ISSUE = { path: ["name"], code: "MIN_LENGTH", params: { min: 1 } };
const PHONE_ISSUE = { path: ["contact", "phone"], code: "INVALID_VALUE" };
const CONTACT_EMAIL_ISSUE = { path: ["contact", "email"], code: "INVALID_VALUE" };
const nameFailure = new TenonRemoteException({
  ...TENON_ERRORS.BAD_REQUEST,
  data: { issues: [NAME_ISSUE] },
});
const rootFailure = new TenonRemoteException(TENON_ERRORS.CONFLICT);
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
});

type FieldName = DeepKeys<Model>;
type HarnessOptions = {
  write: (submission: Submission) => unknown;
  check?: (value: Model) => string | undefined;
  checkAsync?: () => Promise<string | undefined>;
  fields?: readonly FieldName[];
  errorFields?: ManagedSubmitPort["errorFields"];
};

// A real native form opted into managed options, with mounted fields and an attached owner. Its
// submit port and bindings are registered the way useTenonForm registers them, and its submit
// starts a managed attempt the way the semantic Form does.
function createHarness({
  write,
  check,
  checkAsync,
  fields = ["name", "email", "contact.phone", "rows[0].amount"],
  errorFields = { EMAIL_TAKEN: "email", PASSWORD_REUSED: "unrendered" },
}: HarnessOptions) {
  const form = new FormApi(
    createManagedFormOptions({
      defaultValues: DEFAULTS,
      onSubmitMeta: { origin: "profile" },
      validators: {
        onSubmit: ({ value }) => check?.(value),
        onSubmitAsync: async () => checkAsync?.(),
      },
      onSubmit: (submission) => write(submission),
    }),
  );
  cleanups.push(form.mount());
  function register(name: FieldName) {
    cleanups.push(new FieldApi({ form, name }).mount());
  }
  for (const name of fields) {
    register(name);
  }
  const feedback = getServerFeedback(form);
  cleanups.push(
    feedback.manage({
      errorFields,
      submit: (reportFailure) => form.handleSubmit({ data: { origin: "profile" }, reportFailure }),
    }),
  );
  const detach = feedback.attach();
  cleanups.push(detach);
  function begin() {
    const attempt = feedback.begin();
    if (!attempt) {
      throw new Error("A managed form must start a managed attempt");
    }
    return attempt;
  }
  return {
    form,
    feedback,
    detach,
    register,
    begin,
    submit: () => begin().submission,
    fields: () => Object.fromEntries(feedback.get().fields),
    formErrors: () => feedback.get().formErrors,
  };
}

// Fail fast if a native lifecycle never reaches the phase a test waits for.
async function within<Value>(promise: Promise<Value>) {
  const timeout = AbortSignal.timeout(1500);
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timeout.addEventListener("abort", () => reject(new Error("Phase did not settle")), {
        once: true,
      });
    }),
  ]);
}

// A harness whose requests wait in the business callback until the test fails them, so edits and
// late registrations happen while the attempt is live.
function createPendingHarness(options: Omit<HarnessOptions, "write">) {
  let request = Promise.withResolvers<void>();
  let entered = Promise.withResolvers<void>();
  const harness = createHarness({
    ...options,
    write: async () => {
      entered.resolve();
      await request.promise;
    },
  });
  // Starts an attempt, waits until its request is pending and returns the way to fail it.
  async function start() {
    const pending = Promise.withResolvers<void>();
    request = pending;
    entered = Promise.withResolvers<void>();
    const attempt = harness.begin();
    await within(entered.promise);
    return async (failure: unknown) => {
      pending.reject(failure);
      await within(attempt.submission);
    };
  }
  return { ...harness, start };
}

it("maps exact registered paths and keeps root, numeric and unregistered issues at form level", async () => {
  const issues = [
    NAME_ISSUE,
    PHONE_ISSUE,
    { path: ["rows", 0, "amount"], code: "INVALID_VALUE" },
    { path: ["unrendered"], code: "INVALID_VALUE" },
    { path: [], code: "INVALID_VALUE" },
  ];
  const failure = new TenonRemoteException({ ...TENON_ERRORS.BAD_REQUEST, data: { issues } });
  const harness = createHarness({
    write: () => {
      throw failure;
    },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ name: [NAME_ISSUE], "contact.phone": [PHONE_ISSUE] });
  expect(harness.formErrors()).toStrictEqual([failure]);
  // Server feedback never enters native metadata or replaces native success.
  expect(harness.form.getFieldMeta("name")?.errorMap).toStrictEqual({});
  expect(harness.form.state.isSubmitSuccessful).toBe(true);
});

it("keeps fully mapped issues off the form level and preserves several issues of one field", async () => {
  const second = { path: ["name"], code: "MAX_LENGTH", params: { max: 64 } };
  const failure = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [NAME_ISSUE, second, PHONE_ISSUE] },
  });
  const harness = createHarness({
    write: () => {
      throw failure;
    },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({
    name: [NAME_ISSUE, second],
    "contact.phone": [PHONE_ISSUE],
  });
  expect(harness.formErrors()).toStrictEqual([]);
});

it("binds semantic codes only to registered fields, so an unregistered target stays visible", async () => {
  let failure: unknown = new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  const harness = createHarness({
    write: () => {
      throw failure;
    },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ email: [failure] });
  expect(harness.formErrors()).toStrictEqual([]);
  failure = new TenonRemoteException(TENON_ERRORS.PASSWORD_REUSED);
  await harness.submit();
  expect(harness.fields()).toStrictEqual({});
  expect(harness.formErrors()).toStrictEqual([failure]);
});

it("binds a code through a resolver reading the failure, and an edit retires that issue", async () => {
  let failure = new TenonRemoteException({
    ...TENON_ERRORS.ROLE_NAME_TAKEN,
    data: { locale: "en" },
  });
  const harness = createHarness({
    write: () => {
      throw failure;
    },
    // The locale names the field; a locale with no field leaves the failure at form level.
    errorFields: {
      ROLE_NAME_TAKEN: (error) => {
        const data = TENON_ERRORS.ROLE_NAME_TAKEN.data.safeParse(error.data);
        return data.success && data.data.locale === "en" ? "name" : undefined;
      },
    },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ name: [failure] });
  expect(harness.formErrors()).toStrictEqual([]);
  harness.form.setFieldValue("email", "other@example.test");
  expect(harness.fields()).toStrictEqual({ name: [failure] });
  harness.form.setFieldValue("name", "Alex");
  expect(harness.fields()).toStrictEqual({});
  failure = new TenonRemoteException({
    ...TENON_ERRORS.ROLE_NAME_TAKEN,
    data: { locale: "zh-CN" },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({});
  expect(harness.formErrors()).toStrictEqual([failure]);
});

it("captures automatic and explicit failures with business metadata under data", async () => {
  const seen: Submission["meta"][] = [];
  const communication = new TenonCommunicationException("network");
  const harness = createHarness({
    write: async ({ meta }) => {
      seen.push(meta);
      meta.reportFailure(communication);
      throw rootFailure;
    },
  });
  const attempt = harness.begin();
  await expect(attempt.submission).resolves.toBeUndefined();
  expect(seen).toHaveLength(1);
  expect(seen[0]?.data).toStrictEqual({ origin: "profile" });
  // Each attempt receives its own metadata object rather than the reused native default.
  expect(seen[0]).not.toBe(harness.form.options.onSubmitMeta);
  expect(findManagedInvocation(harness.form.options.onSubmitMeta)).toBeUndefined();
  expect(harness.formErrors()).toStrictEqual([communication, rootFailure]);
  expect(attempt.hasCapturedFailure()).toBe(true);
});

it("reports no captured failure for a completed attempt", async () => {
  const seen: Submission["meta"][] = [];
  const harness = createHarness({ write: ({ meta }) => seen.push(meta) });
  const attempt = harness.begin();
  await attempt.submission;
  expect(seen).toHaveLength(1);
  expect(attempt.hasCapturedFailure()).toBe(false);
  expect(attempt.isCurrent()).toBe(true);
});

it("retains form-level feedback across unrelated edits and validation, then clears it before retry validation", async () => {
  const observedAtValidation: (readonly unknown[])[] = [];
  let writes = 0;
  const harness = createHarness({
    write: () => {
      writes += 1;
      throw rootFailure;
    },
    check: (value) => {
      observedAtValidation.push(harness.formErrors());
      return value.name === "invalid" ? "Invalid name" : undefined;
    },
  });
  await harness.submit();
  expect(harness.formErrors()).toStrictEqual([rootFailure]);
  harness.form.setFieldValue("name", "Alex");
  await harness.form.validateField("name", "change");
  expect(harness.formErrors()).toStrictEqual([rootFailure]);
  harness.form.setFieldValue("name", "invalid");
  await harness.submit();
  expect(observedAtValidation.at(-1)).toStrictEqual([]);
  expect(harness.formErrors()).toStrictEqual([]);
  expect(harness.form.state.isValid).toBe(false);
  expect(writes).toBe(1);
});

it("permanently retires a field issue on a relevant edit or revert, but not on unrelated edits", async () => {
  let failure = nameFailure;
  const harness = createHarness({
    write: () => {
      throw failure;
    },
  });
  await harness.submit();
  harness.form.setFieldValue("email", "other@example.test");
  expect(harness.fields()).toStrictEqual({ name: [NAME_ISSUE] });
  harness.form.setFieldValue("name", "Alex");
  harness.form.setFieldValue("name", "Sam");
  expect(harness.fields()).toStrictEqual({});
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ name: [NAME_ISSUE] });
  // Replacing the parent object with a new nested value retires the nested field issue.
  failure = new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [PHONE_ISSUE] },
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ "contact.phone": [PHONE_ISSUE] });
  harness.form.setFieldValue("contact", { ...DEFAULTS.contact, phone: "0411" });
  expect(harness.fields()).toStrictEqual({});
});

it("retires a displayed nested issue when a parent replacement changes it, but not on a sibling edit", async () => {
  const harness = createHarness({
    write: () => {
      throw new TenonRemoteException({
        ...TENON_ERRORS.BAD_REQUEST,
        data: { issues: [PHONE_ISSUE] },
      });
    },
    fields: ["contact", "contact.phone", "contact.email"],
  });
  await harness.submit();
  expect(harness.fields()).toStrictEqual({ "contact.phone": [PHONE_ISSUE] });
  // The registered parent changes with every sibling edit, while the phone value stays current.
  harness.form.setFieldValue("contact.email", "other@example.test");
  harness.form.setFieldValue("contact", { phone: "0400", email: "next@example.test" });
  expect(harness.fields()).toStrictEqual({ "contact.phone": [PHONE_ISSUE] });
  harness.form.setFieldValue("contact", { phone: "0411", email: "next@example.test" });
  expect(harness.fields()).toStrictEqual({});
});

const RETIREMENTS = ["equal-reset", "later-attempt", "edit-revert", "owner-end"] as const;
it.each(RETIREMENTS)(
  "discards a late request failure and explicit report after %s",
  async (retirement) => {
    expect(RETIREMENTS).toHaveLength(4);
    const request = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    let firstMeta: Submission["meta"] | undefined;
    let writes = 0;
    const harness = createHarness({
      write: async ({ meta }) => {
        writes += 1;
        if (writes === 1) {
          firstMeta = meta;
          entered.resolve();
          await request.promise;
        } else {
          meta.reportFailure(rootFailure);
        }
      },
    });
    const first = harness.begin();
    await within(entered.promise);
    if (retirement === "equal-reset") {
      harness.feedback.retire();
      harness.form.reset({ ...harness.form.state.values });
    } else if (retirement === "later-attempt") {
      await harness.submit();
    } else if (retirement === "edit-revert") {
      harness.form.setFieldValue("name", "Alex");
      harness.form.setFieldValue("name", "Sam");
    } else {
      harness.detach();
    }
    firstMeta?.reportFailure(nameFailure);
    request.reject(nameFailure);
    await within(first.submission);
    // An edited field's issue is dropped, never relabelled as a form-level error.
    expect(harness.fields()).toStrictEqual({});
    expect(harness.formErrors()).toStrictEqual(retirement === "later-attempt" ? [rootFailure] : []);
    expect(first.hasCapturedFailure()).toBe(retirement === "edit-revert");
  },
);

// The nested field registers only after its parent changed, as a conditionally rendered section
// does; a revert does not make the issue current again.
it.each(["edit", "edit-revert"] as const)(
  "drops the issue of a field that a parent replacement changed before it registered (%s)",
  async (edit) => {
    const failure = new TenonRemoteException({
      ...TENON_ERRORS.BAD_REQUEST,
      data: { issues: [CONTACT_EMAIL_ISSUE] },
    });
    const harness = createPendingHarness({});
    const fail = await harness.start();
    harness.form.setFieldValue("contact", { ...DEFAULTS.contact, email: "other@example.test" });
    if (edit === "edit-revert") {
      harness.form.setFieldValue("contact", { ...DEFAULTS.contact });
    }
    harness.register("contact.email");
    await fail(failure);
    expect(harness.fields()).toStrictEqual({});
    expect(harness.formErrors()).toStrictEqual([]);
    // Without an edit, the same issue maps to the registered field.
    const retry = await harness.start();
    await retry(failure);
    expect(harness.fields()).toStrictEqual({ "contact.email": [CONTACT_EMAIL_ISSUE] });
  },
);

it("drops an array item's issue only when that item changed under a registered array field", async () => {
  const rowFailure = new TenonRemoteException(TENON_ERRORS.CONFLICT);
  const harness = createPendingHarness({
    fields: ["rows"],
    errorFields: { CONFLICT: "rows[0].amount" },
  });
  // The item field registers only after the array replacement changed its value.
  const fail = await harness.start();
  harness.form.setFieldValue("rows", [{ amount: 5 }, { amount: 2 }]);
  harness.register("rows[0].amount");
  await fail(rowFailure);
  expect(harness.fields()).toStrictEqual({});
  expect(harness.formErrors()).toStrictEqual([]);
  const retry = await harness.start();
  harness.form.setFieldValue("rows[1].amount", 3);
  await retry(rowFailure);
  expect(harness.fields()).toStrictEqual({ "rows[0].amount": [rowFailure] });
});

it("skips the business callback of an attempt retired during native async validation", async () => {
  const validation = Promise.withResolvers<undefined>();
  const entered = Promise.withResolvers<void>();
  const seen: Submission["meta"][] = [];
  let validations = 0;
  const harness = createHarness({
    write: ({ meta }) => {
      seen.push(meta);
      meta.reportFailure(rootFailure);
    },
    checkAsync: async () => {
      validations += 1;
      if (validations === 1) {
        entered.resolve();
        return validation.promise;
      }
      return undefined;
    },
  });
  const first = harness.begin();
  await within(entered.promise);
  harness.feedback.retire();
  harness.form.reset({ ...harness.form.state.values });
  const second = harness.begin();
  await within(second.submission);
  validation.resolve(undefined);
  await within(first.submission);
  // Only the later attempt reached business code, and its report is its own.
  expect(seen).toHaveLength(1);
  expect(findManagedInvocation(seen[0])).toBeDefined();
  expect(first.isCurrent()).toBe(false);
  expect(first.hasCapturedFailure()).toBe(false);
  expect(second.isCurrent()).toBe(true);
  expect(second.hasCapturedFailure()).toBe(true);
  expect(harness.formErrors()).toStrictEqual([rootFailure]);
});

it("leaves raw native submission native: failures reject and a default report rethrows", async () => {
  let isExplicit = false;
  const harness = createHarness({
    write: ({ meta }) => {
      if (isExplicit) {
        meta.reportFailure(rootFailure);
        return;
      }
      throw nameFailure;
    },
  });
  await expect(harness.form.handleSubmit()).rejects.toBe(nameFailure);
  isExplicit = true;
  await expect(harness.form.handleSubmit()).rejects.toBe(rootFailure);
  expect(harness.fields()).toStrictEqual({});
  expect(harness.formErrors()).toStrictEqual([]);
});

it("keeps each native form's feedback independent", async () => {
  const first = createHarness({
    write: () => {
      throw nameFailure;
    },
  });
  const second = createHarness({
    write: () => {
      throw rootFailure;
    },
  });
  await first.submit();
  await second.submit();
  expect(first.fields()).toStrictEqual({ name: [NAME_ISSUE] });
  expect(first.formErrors()).toStrictEqual([]);
  expect(second.fields()).toStrictEqual({});
  expect(second.formErrors()).toStrictEqual([rootFailure]);
  first.feedback.retire();
  expect(second.formErrors()).toStrictEqual([rootFailure]);
});

it("gives raw native submission exactly undefined data when business metadata is absent", async () => {
  const metas: TenonManagedSubmitMeta<undefined>[] = [];
  const form = new FormApi(
    createManagedFormOptions({
      defaultValues: { name: "" },
      onSubmit: ({ meta }) => {
        metas.push(meta);
      },
    }),
  );
  cleanups.push(form.mount());
  await form.handleSubmit();
  expect(metas).toHaveLength(1);
  expect(metas[0]).toHaveProperty("data", undefined);
  // Without a registered submit port, a form starts no managed attempt.
  const plain = new FormApi({ defaultValues: { name: "" }, onSubmitMeta: { origin: "plain" } });
  expect(getServerFeedback(plain).isManaged()).toBe(false);
  expect(getServerFeedback(plain).begin()).toBeUndefined();
});
