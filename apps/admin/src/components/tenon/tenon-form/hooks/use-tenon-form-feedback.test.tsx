// @vitest-environment jsdom
import { StrictMode, act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { useTenonFormFeedback } from "./use-tenon-form-feedback.ts";
import { useTenonForm } from "./use-tenon-form.ts";

type Model = { name: string; email: string };
type Page = {
  submit: () => Promise<void>;
  reset: (values?: Model) => void;
  edit: (name: keyof Model, value: string) => void;
};
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
const pages = new Map<"native", Page>();

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  pages.clear();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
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
        {(field) => <output data-errors="name">{describe(feedback.getFieldErrors(field))}</output>}
      </form.Field>
      <form.Field name="email">
        {(field) => <output data-errors="email">{describe(feedback.getFieldErrors(field))}</output>}
      </form.Field>
      <output data-errors="form">{describe(feedback.formErrors)}</output>
      {/* The form-level region an inline page shows above its fields. */}
      <div data-errors="message">
        <FormMessage tone="error" error={feedback.formErrors[0]} />
      </div>
    </I18nextProvider>
  );
}

function errors(slot: "name" | "email" | "form" | "message") {
  return document.querySelector(`[data-errors="${slot}"]`)?.textContent;
}
function current() {
  const page = pages.get("native");
  if (!page) {
    throw new Error("Page missing");
  }
  return page;
}

it("gives a native owner managed submit/reset and the field and form errors to show", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <StrictMode>
        <NativePage respond={respond} />
      </StrictMode>,
    ),
  );
  await act(async () => current().submit());
  expect(errors("name")).toBe("MIN_LENGTH");
  expect(errors("form")).toBe("BAD_REQUEST");
  // A relevant edit retires only its field's issue; form-level feedback survives edits.
  await act(async () => current().edit("email", "other@example.test"));
  expect(errors("name")).toBe("MIN_LENGTH");
  await act(async () => current().edit("name", "local"));
  expect(errors("name")).toBe("");
  expect(errors("form")).toBe("BAD_REQUEST");
  // The next attempt clears earlier feedback before native validation stops it.
  await act(async () => current().submit());
  expect(errors("form")).toBe("");
  expect(errors("name")).toBe("Local name error");
  expect(respond).toHaveBeenCalledOnce();
  await act(async () => current().edit("name", "Alex"));
  await act(async () => current().edit("email", DEFAULTS.email));
  await act(async () => current().submit());
  expect(errors("email")).toBe("EMAIL_TAKEN");
  expect(errors("form")).toBe("");
  // A real reset clears feedback even where the field's value does not change.
  await act(async () => current().reset());
  expect(errors("email")).toBe("");
  expect(errors("name")).toBe("");
  expect(respond).toHaveBeenCalledTimes(2);
});

it("gives a captured failure without an error value the generic form message", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const failure: unknown = undefined;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <NativePage
        respond={() => {
          throw failure;
        }}
      />,
    ),
  );
  await act(async () => current().submit());
  expect(errors("message")).toBe(i18n.t("errors.generic"));
});

it("keeps a failure after the page's acknowledgement reset out of feedback", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const respond = vi.fn<() => Promise<void>>(async () => {
    // The page acknowledged the write and reset its draft; its later work then fails.
    current().reset({ name: "Saved", email: DEFAULTS.email });
    throw new Error("navigation failed");
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root?.render(<NativePage respond={respond} />));
  await act(async () => current().edit("name", "Saved"));
  await act(async () => current().submit());
  expect(respond).toHaveBeenCalledOnce();
  expect(errors("form")).toBe("");
  expect(errors("name")).toBe("");
});
