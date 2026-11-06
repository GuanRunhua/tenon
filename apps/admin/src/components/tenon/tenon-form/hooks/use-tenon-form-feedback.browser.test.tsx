import { StrictMode, useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import type { FormSubmission } from "../factories/form-submission.factory.ts";
import { useTenonFormFeedback } from "./use-tenon-form-feedback.ts";
import { useTenonForm } from "./use-tenon-form.ts";

type Model = { name: string; email: string };
type Page = {
  submit: () => FormSubmission;
  reset: (values?: Model) => void;
  edit: (name: keyof Model, value: string) => void;
};
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const i18n = createI18n();
const pages = new Map<"native", Page>();

afterEach(() => {
  pages.clear();
});

// Error codes or authored strings, in the order the page receives them.
function describe(errors: readonly unknown[]) {
  return errors
    .map((error) => {
      if (error instanceof TenonRemoteException) {
        return error.code;
      }
      if (typeof error === "string") {
        return error;
      }
      return typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "other";
    })
    .join(",");
}

// A page-owned native form rendered without TenonForm, as an inline page form is.
function NativePage({ respond }: { respond: () => unknown }) {
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "email" },
    validators: {
      onSubmit: ({ value }) =>
        value.name === "local" ? { fields: { name: "Local name error" } } : undefined,
    },
    onSubmit: async () => {
      await respond();
    },
  });
  const feedback = useTenonFormFeedback(form);
  const { submit, reset } = feedback;
  useEffect(() => {
    pages.set("native", {
      submit,
      reset,
      edit: (name, value) => form.setFieldValue(name, value),
    });
  }, [form, submit, reset]);
  return (
    <I18nextProvider i18n={i18n}>
      <form.Field name="name">
        {(field) => <output aria-label="name">{describe(feedback.getFieldErrors(field))}</output>}
      </form.Field>
      <form.Field name="email">
        {(field) => (
          <>
            <output aria-label="email">{describe(feedback.getFieldErrors(field))}</output>
            {/* A committed-render anchor for edits that leave every error unchanged. */}
            <output aria-label="email value">{field.state.value}</output>
          </>
        )}
      </form.Field>
      <output aria-label="form">{describe(feedback.formErrors)}</output>
      {/* The form-level region an inline page shows above its fields. */}
      <div role="group" aria-label="message">
        <FormMessage tone="error" error={feedback.formErrors[0]} />
      </div>
    </I18nextProvider>
  );
}

function errors(slot: "name" | "email" | "form" | "message") {
  return page.getByRole(slot === "message" ? "group" : "status", { name: slot });
}
function current() {
  const page = pages.get("native");
  if (!page) {
    throw new Error("Page missing");
  }
  return page;
}

it("gives a native owner managed submit/reset and the field and form errors to show", async () => {
  const failures = [
    new TenonRemoteException({
      ...TENON_ERRORS.BAD_REQUEST,
      data: {
        issues: [
          { path: ["name"], code: "MIN_LENGTH", params: { min: 1 } },
          { path: [], code: "INVALID_VALUE" },
        ],
      },
    }),
    new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN),
  ];
  const respond = vi.fn<() => unknown>(() => {
    throw failures[respond.mock.calls.length - 1];
  });
  await render(
    <StrictMode>
      <NativePage respond={respond} />
    </StrictMode>,
  );
  expect(await current().submit().result).toBe("failed");
  await expect.element(errors("name")).toHaveTextContent("MIN_LENGTH");
  await expect.element(errors("form")).toHaveTextContent("BAD_REQUEST");
  // A relevant edit retires only its field's issue; form-level feedback survives edits.
  current().edit("email", "other@example.test");
  await expect
    .element(page.getByRole("status", { name: "email value" }))
    .toHaveTextContent("other@example.test");
  await expect.element(errors("name")).toHaveTextContent("MIN_LENGTH");
  current().edit("name", "local");
  await expect.element(errors("name")).toHaveTextContent("");
  await expect.element(errors("form")).toHaveTextContent("BAD_REQUEST");
  // The next attempt clears earlier feedback before native validation stops it.
  await current().submit().result;
  await expect.element(errors("name")).toHaveTextContent("Local name error");
  await expect.element(errors("form")).toHaveTextContent("");
  expect(respond).toHaveBeenCalledOnce();
  current().edit("name", "Alex");
  current().edit("email", DEFAULTS.email);
  await current().submit().result;
  await expect.element(errors("email")).toHaveTextContent("EMAIL_TAKEN");
  await expect.element(errors("form")).toHaveTextContent("");
  // A real reset clears feedback even where the field's value does not change.
  current().reset();
  await expect.element(errors("email")).toHaveTextContent("");
  await expect.element(errors("name")).toHaveTextContent("");
  expect(respond).toHaveBeenCalledTimes(2);
});

it("gives a captured failure without an error value the generic form message", async () => {
  const failure: unknown = undefined;
  await render(
    <NativePage
      respond={() => {
        throw failure;
      }}
    />,
  );
  await current().submit().result;
  await expect.element(errors("message")).toHaveTextContent(i18n.t("errors.generic"));
});

it("keeps a failure after the page's acknowledgement reset out of feedback", async () => {
  const respond = vi.fn<() => Promise<void>>(async () => {
    // The page acknowledged the write and reset its draft; its later work then fails.
    current().reset({ name: "Saved", email: DEFAULTS.email });
    throw new Error("navigation failed");
  });
  await render(<NativePage respond={respond} />);
  current().edit("name", "Saved");
  await current().submit().result;
  expect(respond).toHaveBeenCalledOnce();
  // An unrelated edit, which keeps form feedback, commits after anything the attempt captured.
  current().edit("email", "other@example.test");
  await expect
    .element(page.getByRole("status", { name: "email value" }))
    .toHaveTextContent("other@example.test");
  await expect.element(errors("form")).toHaveTextContent("");
  await expect.element(errors("name")).toHaveTextContent("");
});
