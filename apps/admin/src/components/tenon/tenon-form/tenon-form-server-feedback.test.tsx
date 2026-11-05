// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { StrictMode, act, useEffect } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { Input } from "#/components/ui/input.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import {
  TenonFormPresentedFailureContext,
  useTenonFormScope,
} from "./hooks/use-tenon-form-scope.ts";
import type { TenonFormScope, TenonFormSubmitStatus } from "./hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "./types/tenon-form-feedback.types.ts";

type Model = { name: string; email: string; code: string; amount: number | null };
type Submission = { value: Model; meta: TenonManagedSubmitMeta<undefined> };
type Respond = (submission: Submission) => unknown;
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test", code: "A1", amount: 5 };
const i18n = createI18n();
const writes: Model[] = [];
let submitThroughForm: (() => Promise<boolean>) | undefined;
let scopeThroughForm: TenonFormScope | undefined;
let root: ReturnType<typeof createRoot> | undefined;

// BAD_REQUEST with the given issues, as the API adapter decodes it.
function badRequest(issues: { path: (string | number)[]; code: string }[], requestId?: string) {
  return new TenonRemoteException({ ...TENON_ERRORS.BAD_REQUEST, requestId, data: { issues } });
}
const NAME_REQUIRED = { path: ["name"], code: "MIN_LENGTH", params: { min: 1 } };

// A page-owned native form opted into managed feedback. The Form may unmount while the native
// form, as a retained container's draft would, stays.
function Harness({
  id = "page",
  respond,
  isFormMounted = true,
  isNameHidden = false,
}: {
  id?: string;
  respond: Respond;
  isFormMounted?: boolean;
  isNameHidden?: boolean;
}) {
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "email" },
    onSubmit: async (submission) => {
      writes.push(submission.value);
      await respond(submission);
    },
  });
  const { TenonFormInput, TenonFormItem, TenonFormNumberInput } = useTenonFormFields(form);
  return isFormMounted ? (
    <TenonForm form={form} data-form-id={id}>
      <TenonFormInput
        name="name"
        label="Name"
        hidden={isNameHidden}
        validators={{
          onSubmit: ({ value }) => (value === "local" ? "Local name error" : undefined),
        }}
      />
      <TenonFormItem name="email" label="Email">
        {({ field, controlProps, errors }) => (
          <>
            <Input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
            />
            <output data-slot="email-errors">
              {errors
                .map((error) => (error instanceof TenonRemoteException ? error.code : "other"))
                .join(",")}
            </output>
          </>
        )}
      </TenonFormItem>
      <TenonFormItem name="code" label="Code" hidden>
        {() => null}
      </TenonFormItem>
      <TenonFormNumberInput name="amount" label="Amount" />
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <FormSubmitPort store={form.store} />
    </TenonForm>
  ) : null;
}

// The Form's submit port, which a workflow such as Steps awaits, so a native rejection is observable.
function FormSubmitPort({ store }: { store: object }) {
  const scope = useTenonFormScope(store);
  const { submit } = scope;
  useEffect(() => {
    submitThroughForm = submit;
    scopeThroughForm = scope;
  }, [submit, scope]);
  return null;
}

// A plain native form whose business code writes a native field error, then rejects.
function PlainHarness({ failure }: { failure: unknown }) {
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ formApi }) => {
      formApi.setFieldMeta("name", (before) => ({
        ...before,
        errorMap: { ...before.errorMap, onServer: NAME_REQUIRED },
      }));
      throw failure;
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} data-form-id="plain">
      <TenonFormInput name="name" label="Name" />
      <FormSubmitPort store={form.store} />
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
    </TenonForm>
  );
}

// A workflow that presents unconfirmed writes itself, around a Form with a portalled nested Form.
function PresentingHarness({ respond }: { respond: Respond }) {
  const outer = useTenonForm({
    defaultValues: DEFAULTS,
    onSubmit: async (submission) => {
      await respond(submission);
    },
  });
  const inner = useTenonForm({
    defaultValues: DEFAULTS,
    onSubmit: async (submission) => {
      await respond(submission);
    },
  });
  return (
    <TenonFormPresentedFailureContext.Provider value={isUnconfirmedWrite}>
      <TenonForm form={outer} data-form-id="outer">
        <button type="submit">Save</button>
        {createPortal(
          <TenonForm form={inner} data-form-id="inner">
            <button type="submit">Save</button>
          </TenonForm>,
          document.body,
        )}
      </TenonForm>
    </TenonFormPresentedFailureContext.Provider>
  );
}

async function mount(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(element);
}
async function render(element: ReactNode) {
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Runs an action and lets React commit what it caused.
async function run(action: () => unknown) {
  await act(async () => {
    await action();
  });
}
// Lets native validation, the business callback and focus effects run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function scope(id = "page") {
  const form = document.querySelector(`form[data-form-id="${id}"]`);
  if (!(form instanceof HTMLFormElement)) {
    throw new Error(`Form ${id} missing`);
  }
  return form;
}
function control(name: string, id = "page") {
  const element = scope(id).querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Control ${name} missing`);
  }
  return element;
}
function button(label: "Save" | "Reset", id = "page") {
  const element = [...scope(id).querySelectorAll("button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!element) {
    throw new Error(`${label} missing`);
  }
  return element;
}
// Press a form button with focus on it, as a pointer or keyboard user does.
async function press(label: "Save" | "Reset", id = "page") {
  const element = button(label, id);
  await run(() => {
    element.focus();
    element.click();
  });
}
// Type through the browser setter so React receives a real controlled input event.
async function type(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await run(() => {
    descriptor?.set?.call(element, value);
    element.setSelectionRange(value.length, value.length);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function fieldError(element: HTMLElement) {
  return element.closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function summary(id = "page") {
  return scope(id).querySelector('[data-slot="form-summary"]');
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  writes.length = 0;
  submitThroughForm = undefined;
  scopeThroughForm = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("shows mapped server issues on built-in and custom fields, or a generic form message without an error value, and focuses the first", async () => {
  let failure: unknown = badRequest([NAME_REQUIRED]);
  await mount(
    <Harness
      respond={() => {
        throw failure;
      }}
    />,
  );
  await press("Save");
  const name = control("name");
  await settle(() => expect(fieldError(name)).toBe(i18n.t("validation.required")));
  expect(name.getAttribute("aria-invalid")).toBe("true");
  const described = name.getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(
    i18n.t("validation.required"),
  );
  expect(document.activeElement).toBe(name);
  expect(summary()?.textContent).toBe("");
  // The next managed attempt replaces it; a semantic code reaches the custom Item's callback.
  failure = new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  await press("Save");
  const email = control("email");
  await settle(() => expect(fieldError(email)).toBe(i18n.t("errors.emailTaken")));
  expect(fieldError(name)).toBeUndefined();
  expect(name.getAttribute("aria-invalid")).toBe("false");
  expect(fieldError(email)).toBe(i18n.t("errors.emailTaken"));
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(scope().querySelector('[data-slot="email-errors"]')?.textContent).toBe("EMAIL_TAKEN");
  expect(document.activeElement).toBe(email);
  // A captured failure without an error value becomes generic form-level feedback.
  failure = undefined;
  await press("Save");
  await settle(() => expect(summary()?.textContent).toContain(i18n.t("errors.generic")));
  expect(fieldError(email)).toBeUndefined();
  expect(document.activeElement).toBe(summary());
  expect(writes).toHaveLength(3);
});

it("keeps hidden-field, unregistered and root issues in the summary and focuses it", async () => {
  await mount(
    <Harness
      respond={() => {
        throw badRequest(
          [
            { path: ["code"], code: "INVALID_VALUE" },
            { path: ["removed"], code: "INVALID_VALUE" },
          ],
          "server-reference",
        );
      }}
    />,
  );
  await press("Save");
  await settle(() =>
    expect(summary()?.textContent).toContain(`Code: ${i18n.t("validation.invalid")}`),
  );
  const content = summary()?.textContent ?? "";
  expect(content).toContain(`Code: ${i18n.t("validation.invalid")}`);
  expect(content).toContain(i18n.t("errors.validation"));
  expect(content).toContain("server-reference");
  expect(scope().querySelector('[data-slot="field-error"]')).toBeNull();
  expect(scope().querySelector('[name="code"]')).toBeNull();
  expect(document.activeElement).toBe(summary());
});

it("clears feedback on an equal-value Reset and discards a late failure without moving focus", async () => {
  // The first attempt fails at once; the second waits for a request the test settles later.
  const pending: { request?: PromiseWithResolvers<void> } = {};
  await mount(
    <Harness
      respond={() => {
        if (!pending.request) {
          throw badRequest([NAME_REQUIRED]);
        }
        return pending.request.promise;
      }}
    />,
  );
  await press("Save");
  await settle(() => expect(fieldError(control("name"))).toBe(i18n.t("validation.required")));
  await press("Reset");
  expect(fieldError(control("name"))).toBeUndefined();
  expect(control("name").value).toBe("Sam");
  pending.request = Promise.withResolvers<void>();
  await press("Save");
  // Reset retires the attempt only once its write is pending.
  await settle(() => expect(writes).toHaveLength(2));
  await press("Reset");
  const reset = button("Reset");
  expect(document.activeElement).toBe(reset);
  await run(() => pending.request?.reject(badRequest([NAME_REQUIRED])));
  expect(fieldError(control("name"))).toBeUndefined();
  expect(summary()?.textContent).toBe("");
  expect(document.activeElement).toBe(reset);
  expect(writes).toHaveLength(2);
});

it("keeps a hidden field's feedback in the summary and returns it to the field when shown", async () => {
  const respond: Respond = () => {
    throw badRequest([NAME_REQUIRED]);
  };
  await mount(<Harness respond={respond} />);
  await press("Save");
  await settle(() => expect(fieldError(control("name"))).toBe(i18n.t("validation.required")));
  await render(<Harness respond={respond} isNameHidden />);
  expect(summary()?.textContent).toContain(`Name: ${i18n.t("validation.required")}`);
  await render(<Harness respond={respond} />);
  expect(fieldError(control("name"))).toBe(i18n.t("validation.required"));
  expect(summary()?.textContent).toBe("");
});

it("retires a pending attempt when its Form unmounts, while the native form stays", async () => {
  const request = Promise.withResolvers<void>();
  const respond: Respond = () => request.promise;
  await mount(<Harness respond={respond} />);
  await press("Save");
  await settle(() => expect(writes).toHaveLength(1));
  await render(<Harness respond={respond} isFormMounted={false} />);
  await run(() => request.reject(badRequest([NAME_REQUIRED])));
  await render(<Harness respond={respond} />);
  expect(fieldError(control("name"))).toBeUndefined();
  expect(summary()?.textContent).toBe("");
  expect(writes).toHaveLength(1);
});

it("observes relevant edits once under StrictMode", async () => {
  await mount(
    <StrictMode>
      <Harness
        respond={() => {
          throw badRequest([NAME_REQUIRED]);
        }}
      />
    </StrictMode>,
  );
  await press("Save");
  const name = control("name");
  await settle(() => expect(fieldError(name)).toBe(i18n.t("validation.required")));
  await type(name, "Alex");
  await settle(() => expect(fieldError(name)).toBeUndefined());
});

it("focuses a plain form's native error before its rejected submit propagates", async () => {
  const failure = new Error("Plain write failed");
  await mount(<PlainHarness failure={failure} />);
  const save = button("Save", "plain");
  save.focus();
  let rejection: unknown;
  await run(async () => {
    await submitThroughForm?.().catch((error: unknown) => {
      rejection = error;
    });
  });
  expect(rejection).toBe(failure);
  const name = control("name", "plain");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(name);
});

it("lets an unfinished number's draft message alone describe its field", async () => {
  await mount(
    <Harness
      respond={() => {
        throw badRequest([{ path: ["amount"], code: "INVALID_VALUE" }]);
      }}
    />,
  );
  await press("Save");
  const amount = control("amount");
  await settle(() => expect(fieldError(amount)).toBe(i18n.t("validation.invalid")));
  // Enter submits with focus kept in the draft, which leaving the input would resolve instead.
  amount.focus();
  await type(amount, "-");
  expect(fieldError(amount)).toBe(i18n.t("validation.invalid"));
  await run(() => amount.form?.requestSubmit());
  await settle(() => expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber")));
  expect(writes).toHaveLength(1);
  // Completing a new number is a relevant edit, so the old server result does not return.
  await type(amount, "-7");
  await settle(() => expect(fieldError(amount)).toBeUndefined());
});

// Submits through the Form's scope, as a workflow that reads the business outcome itself does.
async function submitWithStatus() {
  let status: TenonFormSubmitStatus | undefined;
  await run(async () => {
    status = await scopeThroughForm?.submitWithStatus();
  });
  return status;
}

it("reports which native attempt a submission through the Form ran, and none after a draft stop", async () => {
  await mount(<Harness respond={() => undefined} />);
  expect(await submitWithStatus()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  await render(
    <Harness
      respond={() => {
        throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
      }}
    />,
  );
  expect(await submitWithStatus()).toStrictEqual({ submissionAttempt: 2, isFailed: true });
  // An unfinished draft stops the attempt before native submission counts it.
  const amount = control("amount");
  amount.focus();
  await type(amount, "-");
  expect(await submitWithStatus()).toStrictEqual({ submissionAttempt: undefined, isFailed: false });
  expect(writes).toHaveLength(2);
  expect(fieldError(amount)).toBe(i18n.t("form.incompleteNumber"));
});

it("answers whether any control holds a draft without reporting it or moving focus", async () => {
  await mount(<Harness respond={() => undefined} />);
  expect(scopeThroughForm?.hasAnyDraft()).toBe(false);
  const amount = control("amount");
  amount.focus();
  await type(amount, "-");
  let hasDraft: boolean | undefined;
  await run(() => {
    hasDraft = scopeThroughForm?.hasAnyDraft();
  });
  expect(hasDraft).toBe(true);
  // Unlike the submit-time check, the question leaves the field, its message and focus alone.
  expect(fieldError(amount)).toBeUndefined();
  expect(summary()?.textContent).toBe("");
  expect(document.activeElement).toBe(amount);
  expect(amount.value).toBe("-");
  await type(amount, "-7");
  expect(scopeThroughForm?.hasAnyDraft()).toBe(false);
});

it("leaves a failure its workflow presents out of the summary, while a nested Form lists its own", async () => {
  const respond = vi.fn<Respond>(() => {
    throw new TenonCommunicationException("network");
  });
  await mount(<PresentingHarness respond={respond} />);
  await press("Save", "outer");
  await settle(() => expect(respond).toHaveBeenCalledOnce());
  expect(summary("outer")?.textContent).toBe("");
  await press("Save", "inner");
  await settle(() =>
    expect(summary("inner")?.textContent).toContain("We could not confirm the result."),
  );
  expect(summary("outer")?.textContent).toBe("");
});
