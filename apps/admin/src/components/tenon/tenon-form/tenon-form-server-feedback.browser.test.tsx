import { useForm } from "@tanstack/react-form";
import { StrictMode, useEffect } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { Input } from "#/components/ui/input.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import type { FormSubmission, FormSubmitResult } from "./factories/form-submission.factory.ts";
import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import {
  TenonFormPresentedFailureContext,
  useTenonFormScope,
} from "./hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "./hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "./types/tenon-form-feedback.types.ts";

type Model = { name: string; email: string; code: string; amount: number | null };
type Submission = { value: Model; meta: TenonManagedSubmitMeta<undefined> };
type Respond = (submission: Submission) => unknown;
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test", code: "A1", amount: 5 };
const i18n = createI18n();
const writes: Model[] = [];
let submitThroughForm: (() => FormSubmission) | undefined;
let scopeThroughForm: TenonFormScope | undefined;
// The page's native form state, read to know when a native attempt has finished.
let pageState: (() => { isSubmitting: boolean; isSubmitted: boolean }) | undefined;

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
  useEffect(() => {
    pageState = () => form.state;
  }, [form]);
  return isFormMounted ? (
    <TenonForm form={form} aria-label={id}>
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
            <output aria-label="Email errors">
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
    <TenonForm form={form} aria-label="plain">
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
      <TenonForm form={outer} aria-label="outer">
        <button type="submit">Save</button>
        {createPortal(
          <TenonForm form={inner} aria-label="inner">
            <button type="submit">Save</button>
          </TenonForm>,
          document.body,
        )}
      </TenonForm>
    </TenonFormPresentedFailureContext.Provider>
  );
}

function Providers({ children }: { children: ReactNode }) {
  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
function mount(element: ReactNode) {
  return render(element, { wrapper: Providers });
}
function form(id = "page") {
  return page.getByRole("form", { name: id });
}
function control(name: "Name" | "Email" | "Amount", id = "page") {
  return form(id).getByRole("textbox", { name });
}
// Press a form button; the pointer focuses it first, as a pointer or keyboard user does.
function press(label: "Save" | "Reset", id = "page") {
  return userEvent.click(form(id).getByRole("button", { name: label }));
}
// The summary is a live region without a role, so it is found by its slot.
function summary(id = "page") {
  const element = form(id).element().querySelector('[data-slot="form-summary"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Summary of ${id} missing`);
  }
  return element;
}
// Replaces a NumberInput's text with keystrokes, keeping focus in the field.
async function typeNumber(text: string) {
  await userEvent.tripleClick(control("Amount"));
  await userEvent.keyboard(text);
}

afterEach(() => {
  writes.length = 0;
  submitThroughForm = undefined;
  scopeThroughForm = undefined;
  pageState = undefined;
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
  const name = control("Name");
  // The control's description is exactly its field error, through its aria-describedby.
  await expect.element(name).toHaveAccessibleDescription(i18n.t("validation.required"));
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect.element(name).toHaveFocus();
  expect(summary()).toHaveTextContent("");
  // The next managed attempt replaces it; a semantic code reaches the custom Item's callback.
  failure = new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
  await press("Save");
  const email = control("Email");
  await expect.element(email).toHaveAccessibleDescription(i18n.t("errors.emailTaken"));
  await expect.element(name).not.toHaveAccessibleDescription();
  await expect.element(name).toHaveAttribute("aria-invalid", "false");
  await expect.element(email).toHaveAttribute("aria-invalid", "true");
  await expect
    .element(form().getByRole("status", { name: "Email errors" }))
    .toHaveTextContent("EMAIL_TAKEN");
  await expect.element(email).toHaveFocus();
  // A captured failure without an error value becomes generic form-level feedback.
  failure = undefined;
  await press("Save");
  await expect.element(summary()).toMatchTextContent(i18n.t("errors.generic"));
  await expect.element(email).not.toHaveAccessibleDescription();
  await expect.poll(() => document.activeElement).toBe(summary());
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
  await expect.element(summary()).toMatchTextContent(`Code: ${i18n.t("validation.invalid")}`);
  await expect.element(summary()).toMatchTextContent(i18n.t("errors.validation"));
  await expect.element(summary()).toMatchTextContent("server-reference");
  // No field shows an error, and the hidden Code field renders no control.
  expect(form().getByRole("alert").elements()).toHaveLength(0);
  expect(form().element().querySelector('[name="code"]')).toBeNull();
  await expect.poll(() => document.activeElement).toBe(summary());
});

it("titles a lone form-level failure with its own message and any other summary with the review prompt", async () => {
  let failure: unknown = new TenonRemoteException({
    ...TENON_ERRORS.INTERNAL_SERVER_ERROR,
    requestId: "root-reference",
  });
  await mount(
    <Harness
      respond={() => {
        throw failure;
      }}
    />,
  );
  const part = (slot: "alert-title" | "alert-description") =>
    summary().querySelector(`[data-slot="${slot}"]`)?.textContent;
  await press("Save");
  await expect.poll(() => part("alert-title")).toBe(i18n.t("errors.generic"));
  expect(part("alert-description")).toBe("Error 10007 · Request root-reference");
  await expect.poll(() => document.activeElement).toBe(summary());
  failure = badRequest([{ path: ["code"], code: "INVALID_VALUE" }]);
  await press("Save");
  await expect.poll(() => part("alert-title")).toBe(i18n.t("form.summary"));
  expect(part("alert-description")).toContain(`Code: ${i18n.t("validation.invalid")}`);
  expect(summary().querySelectorAll('[data-slot="alert"]')).toHaveLength(1);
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
  await expect.element(control("Name")).toHaveAccessibleDescription(i18n.t("validation.required"));
  await press("Reset");
  await expect.element(control("Name")).not.toHaveAccessibleDescription();
  await expect.element(control("Name")).toHaveValue("Sam");
  pending.request = Promise.withResolvers<void>();
  await press("Save");
  // Reset retires the attempt only once its write is pending.
  await expect.poll(() => writes).toHaveLength(2);
  await press("Reset");
  const reset = form().getByRole("button", { name: "Reset" });
  await expect.element(reset).toHaveFocus();
  pending.request.reject(badRequest([NAME_REQUIRED]));
  // Reset cleared the native attempt state; the retired attempt's finish marks it submitted.
  await expect.poll(() => pageState?.().isSubmitted).toBe(true);
  await expect.element(control("Name")).not.toHaveAccessibleDescription();
  expect(summary()).toHaveTextContent("");
  await expect.element(reset).toHaveFocus();
  expect(writes).toHaveLength(2);
});

it("keeps a hidden field's feedback in the summary and returns it to the field when shown", async () => {
  const respond: Respond = () => {
    throw badRequest([NAME_REQUIRED]);
  };
  const screen = await mount(<Harness respond={respond} />);
  await press("Save");
  await expect.element(control("Name")).toHaveAccessibleDescription(i18n.t("validation.required"));
  await screen.rerender(<Harness respond={respond} isNameHidden />);
  await expect.element(summary()).toMatchTextContent(`Name: ${i18n.t("validation.required")}`);
  await screen.rerender(<Harness respond={respond} />);
  await expect.element(control("Name")).toHaveAccessibleDescription(i18n.t("validation.required"));
  await expect.element(summary()).toHaveTextContent("");
});

it("retires a pending attempt when its Form unmounts, while the native form stays", async () => {
  const request = Promise.withResolvers<void>();
  const respond: Respond = () => request.promise;
  const screen = await mount(<Harness respond={respond} />);
  await press("Save");
  await expect.poll(() => writes).toHaveLength(1);
  await screen.rerender(<Harness respond={respond} isFormMounted={false} />);
  await expect.element(form()).not.toBeInTheDocument();
  request.reject(badRequest([NAME_REQUIRED]));
  await expect.poll(() => pageState?.().isSubmitting).toBe(false);
  await screen.rerender(<Harness respond={respond} />);
  await expect.element(control("Name")).toBeVisible();
  await expect.element(control("Name")).not.toHaveAccessibleDescription();
  expect(summary()).toHaveTextContent("");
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
  const name = control("Name");
  await expect.element(name).toHaveAccessibleDescription(i18n.t("validation.required"));
  await userEvent.fill(name, "Alex");
  await expect.element(name).not.toHaveAccessibleDescription();
});

it("focuses a plain form's native error before its rejected submit propagates", async () => {
  const failure = new Error("Plain write failed");
  await mount(<PlainHarness failure={failure} />);
  form("plain").getByRole("button", { name: "Save" }).element().focus();
  let rejection: unknown;
  await submitThroughForm?.().result.catch((error: unknown) => {
    rejection = error;
  });
  expect(rejection).toBe(failure);
  // The Form asked for focus before the rejection reached this caller, which positions nothing.
  const name = form("plain").getByRole("textbox", { name: "Name" });
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect.element(name).toHaveFocus();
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
  const amount = control("Amount");
  await expect.element(amount).toHaveAccessibleDescription(i18n.t("validation.invalid"));
  // Enter submits with focus kept in the draft, which leaving the input would resolve instead.
  await typeNumber("-");
  await expect.element(amount).toHaveValue("-");
  await expect.element(amount).toHaveAccessibleDescription(i18n.t("validation.invalid"));
  await userEvent.keyboard("{Enter}");
  await expect.element(amount).toHaveAccessibleDescription(i18n.t("form.incompleteNumber"));
  expect(writes).toHaveLength(1);
  // Completing a new number is a relevant edit, so the old server result does not return.
  await userEvent.keyboard("7");
  await expect.element(amount).toHaveValue("-7");
  await expect.element(amount).not.toHaveAccessibleDescription();
});

// Submits through the Form's scope, as a workflow that reads the business outcome itself does.
function submitThroughScope(): Promise<FormSubmitResult | undefined> {
  return scopeThroughForm?.submit().result ?? Promise.resolve(undefined);
}

it("resolves a submission through the Form, and blocks it after a draft stop", async () => {
  const screen = await mount(<Harness respond={() => undefined} />);
  expect(await submitThroughScope()).toBe("completed");
  await screen.rerender(
    <Harness
      respond={() => {
        throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
      }}
    />,
  );
  expect(await submitThroughScope()).toBe("failed");
  // An unfinished draft stops the attempt before native submission counts it.
  await typeNumber("-");
  await expect.element(control("Amount")).toHaveValue("-");
  const stopped = scopeThroughForm?.submit();
  expect(stopped?.token).toBeUndefined();
  expect(await stopped?.result).toBe("blocked");
  expect(writes).toHaveLength(2);
  await expect
    .element(control("Amount"))
    .toHaveAccessibleDescription(i18n.t("form.incompleteNumber"));
});

it("retires an attempt that a Reset overtook during its async validation", async () => {
  const validation = Promise.withResolvers<string | undefined>();
  function ValidatingHarness() {
    const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: async () => {} });
    const { TenonFormInput } = useTenonFormFields(form);
    return (
      <TenonForm form={form} aria-label="page">
        <TenonFormInput
          name="name"
          label="Name"
          validators={{ onSubmitAsync: () => validation.promise }}
        />
        <button type="reset">Reset</button>
        <FormSubmitPort store={form.store} />
      </TenonForm>
    );
  }
  await mount(<ValidatingHarness />);
  const status = submitThroughScope();
  await press("Reset");
  // The retired attempt's validation still fails natively, but it is no longer the form's failure.
  validation.resolve("Late name error");
  expect(await status).toBe("retired");
});

it("answers whether any control holds a draft without reporting it or moving focus", async () => {
  await mount(<Harness respond={() => undefined} />);
  expect(scopeThroughForm?.hasAnyDraft()).toBe(false);
  const amount = control("Amount");
  await typeNumber("-");
  await expect.element(amount).toHaveValue("-");
  expect(scopeThroughForm?.hasAnyDraft()).toBe(true);
  // Unlike the submit-time check, the question leaves the field, its message and focus alone.
  await expect.element(amount).not.toHaveAccessibleDescription();
  expect(summary()).toHaveTextContent("");
  await expect.element(amount).toHaveFocus();
  await expect.element(amount).toHaveValue("-");
  await userEvent.keyboard("7");
  await expect.element(amount).toHaveValue("-7");
  expect(scopeThroughForm?.hasAnyDraft()).toBe(false);
});

it("leaves a failure its workflow presents out of the summary, while a nested Form lists its own", async () => {
  const respond = vi.fn<Respond>(() => {
    throw new TenonCommunicationException("network");
  });
  await mount(<PresentingHarness respond={respond} />);
  await press("Save", "outer");
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await press("Save", "inner");
  await expect.element(summary("inner")).toMatchTextContent("We could not confirm the result.");
  // The outer attempt settled before the inner one, so its empty summary is final.
  expect(summary("outer")).toHaveTextContent("");
});
