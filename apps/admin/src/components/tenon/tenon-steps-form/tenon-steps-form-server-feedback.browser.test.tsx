import { StrictMode, createRef, useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { MockInstance } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle, TenonStepsFormSuccess } from "./tenon-steps-form.tsx";

type Model = { name: string; email: string };
type Result = { id: number };
type Receipt = (result?: Result) => Promise<boolean>;
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const NAME_REQUIRED = { path: ["name"], code: "MIN_LENGTH", params: { min: 1 } };
const i18n = createI18n();
const reference = createRef<TenonStepsFormHandle<Result>>();
let screen: RenderResult | undefined;
let focus: MockInstance<HTMLElement["focus"]> | undefined;
let read: () => Model;
let setEmail: (email: string) => void;
let nativeSubmit: () => Promise<void>;
let validation: Promise<void> = Promise.resolve();
const notices = vi.fn<(context: TenonStepsFormSuccess<Model, Result>) => void | Promise<void>>();
const write = vi.fn<(value: Model, acknowledge: Receipt | undefined) => void | Promise<void>>();

// BAD_REQUEST with the given issues, as the API adapter decodes it.
function badRequest(issues: { path: (string | number)[]; code: string }[]) {
  return new TenonRemoteException({ ...TENON_ERRORS.BAD_REQUEST, data: { issues } });
}

// A managed native form whose business code obtains its receipt before the write, as the Steps
// contract requires.
function useFixtureForm() {
  return useTenonForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "email" },
    validators: {
      onSubmitAsync: async () => {
        await validation;
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      const acknowledge = reference.current?.prepareSuccess();
      await write(value, acknowledge);
    },
  });
}

// Two managed native forms, so a rebinding leaves the first one's late work behind.
function Fixture({ binding = false, successView = false }) {
  const first = useFixtureForm();
  const second = useFixtureForm();
  const form = binding ? second : first;
  const { TenonFormInput } = useTenonFormFields(form);
  useEffect(() => {
    read = () => form.store.get().values;
    setEmail = (email) => form.setFieldValue("email", email);
    nativeSubmit = () => form.handleSubmit();
  }, [form]);
  return (
    <TenonStepsForm
      form={form}
      ref={reference}
      onSuccess={notices}
      renderSuccess={
        successView
          ? ({ values, result }) => (
              <output data-slot="success">
                {values.name}:{result?.id}
              </output>
            )
          : undefined
      }
      steps={[
        {
          id: "profile",
          title: "Profile",
          fields: ["name"],
          render: () => <TenonFormInput name="name" label="Name" />,
        },
        {
          id: "contact",
          title: "Contact",
          fields: ["email"],
          render: () => <TenonFormInput name="email" label="Email" />,
        },
        { id: "review", title: "Review", render: ({ values }) => <output>{values.name}</output> },
      ]}
    />
  );
}

beforeEach(() => {
  screen = undefined;
});
afterEach(() => {
  focus?.mockRestore();
  focus = undefined;
  notices.mockReset();
  write.mockReset();
  validation = Promise.resolve();
});

// Render once, then rerender the same root.
async function mount(props: Parameters<typeof Fixture>[0] = {}) {
  const element = (
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <Fixture {...props} />
      </I18nextProvider>
    </StrictMode>
  );
  if (screen) {
    await screen.rerender(element);
    return;
  }
  screen = await render(element);
}
function handle() {
  if (!reference.current) {
    throw new Error("Missing ref");
  }
  return reference.current;
}
const heading = page.getByRole("heading", { level: 2 });
const completed = page.getByRole("button", { name: i18n.t("form.steps.completed") });
async function next() {
  expect(await handle().next()).toBe(true);
}
async function toReview() {
  await next();
  await next();
  await expect.element(heading).toHaveTextContent("Review");
}
function control(name: "Name" | "Email") {
  return page.getByRole("textbox", { name, exact: true });
}
// The live summary region has no role; it takes focus after a failed submit.
function summary() {
  return document.querySelector('[data-slot="form-summary"]');
}
// Records every focus move from here on; each entry is the element that received focus.
function trackFocus() {
  focus = vi.spyOn(HTMLElement.prototype, "focus");
  return () => focus?.mock.contexts ?? [];
}

it("activates the earlier step owning a final server field error, then focuses its field once", async () => {
  write
    .mockRejectedValueOnce(badRequest([NAME_REQUIRED]))
    .mockRejectedValueOnce(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await mount();
  await toReview();
  const focused = trackFocus();
  await handle().submit();
  const name = control("Name");
  await expect.element(heading).toHaveTextContent("Profile");
  await expect.element(name).toHaveAccessibleDescription(i18n.t("validation.required"));
  await expect.element(name).toHaveFocus();
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(name.element());
  expect(summary()?.textContent).toBe("");
  // A captured failure resolves native submission successfully; only the receipt completes.
  await expect.element(page.getByRole("button", { name: "Next", exact: true })).toBeVisible();
  await expect.element(completed).not.toBeInTheDocument();
  expect(notices).not.toHaveBeenCalled();
  // A semantic binding routes to its own step the same way.
  await toReview();
  focus?.mockClear();
  await handle().submit();
  const email = control("Email");
  await expect.element(heading).toHaveTextContent("Contact");
  await expect.element(email).toHaveAccessibleDescription(i18n.t("errors.emailTaken"));
  await expect.element(email).toHaveFocus();
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(email.element());
  expect(write).toHaveBeenCalledTimes(2);
});

it("keeps a root or unregistered failure in the summary without changing the step", async () => {
  write
    .mockRejectedValueOnce(
      new TenonRemoteException({ ...TENON_ERRORS.CONFLICT, requestId: "steps-reference" }),
    )
    .mockRejectedValueOnce(badRequest([{ path: ["removed"], code: "INVALID_VALUE" }]));
  await mount();
  await toReview();
  const focused = trackFocus();
  await handle().submit();
  await expect.poll(() => document.activeElement).toBe(summary());
  await expect.element(heading).toHaveTextContent("Review");
  expect(summary()?.textContent).toContain(i18n.t("errors.conflict"));
  expect(summary()?.textContent).toContain("steps-reference");
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(summary());
  focus?.mockClear();
  await handle().submit();
  await expect.poll(() => summary()?.textContent).toContain(i18n.t("errors.validation"));
  await expect.element(heading).toHaveTextContent("Review");
  expect(summary()?.textContent).not.toContain(i18n.t("errors.conflict"));
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(summary());
});

it("lets Next pass server feedback and retries the final write, then completes after an edit", async () => {
  write
    .mockRejectedValueOnce(badRequest([NAME_REQUIRED]))
    .mockRejectedValueOnce(badRequest([NAME_REQUIRED]))
    .mockImplementationOnce(async (_value, acknowledge) => {
      await acknowledge?.({ id: 9 });
    });
  await mount();
  await toReview();
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Profile");
  // Next stays a native check: the unedited server issue neither blocks it nor locks the retry.
  await toReview();
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(2);
  await expect.element(heading).toHaveTextContent("Profile");
  const name = control("Name");
  await expect.element(name).toHaveAccessibleDescription(i18n.t("validation.required"));
  await userEvent.fill(name, "Alex");
  await expect.element(name).not.toHaveAccessibleDescription();
  await toReview();
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(3);
  expect(write.mock.calls[2]?.[0]).toStrictEqual({ ...DEFAULTS, name: "Alex" });
  expect(notices).toHaveBeenCalledWith({
    values: { ...DEFAULTS, name: "Alex" },
    result: { id: 9 },
  });
  await expect.element(completed).toBeVisible();
  expect(summary()?.textContent).toBe("");
});

it("ignores a stale request result after an external replacement and a stale validation after rebinding", async () => {
  // Native submit validation runs on a timer, so the request is in flight, with business code
  // awaiting it, only once write is called.
  const request = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  write.mockImplementationOnce(() => {
    requested.resolve();
    return request.promise;
  });
  await mount();
  await toReview();
  const focused = trackFocus();
  let pending = handle().submit();
  await requested.promise;
  // An external replacement during the request retires the workflow attempt, though the form's
  // attempt stays live.
  setEmail("other@example.test");
  await expect.poll(() => read().email).toBe("other@example.test");
  request.reject(badRequest([NAME_REQUIRED]));
  await pending;
  await expect
    .poll(() => summary()?.textContent)
    .toContain(`Name: ${i18n.t("validation.required")}`);
  // The attempt's settling commits with any positioning it would apply, so once the busy label
  // gives way to Submit, the stale failure has had its chance to move the step.
  await expect
    .element(page.getByRole("button", { name: i18n.t("form.steps.submit"), exact: true }))
    .toBeVisible();
  await expect.element(heading).toHaveTextContent("Review");
  expect(focused()).toHaveLength(0);
  await expect.element(completed).not.toBeInTheDocument();
  // A submission still in native validation belongs to the previous binding once rebound.
  const check = Promise.withResolvers<void>();
  validation = check.promise;
  pending = handle().submit();
  await mount({ binding: true });
  await expect.element(heading).toHaveTextContent("Profile");
  check.resolve();
  await pending;
  expect(write).toHaveBeenCalledTimes(1);
  expect(focused()).toHaveLength(0);
  await expect.element(heading).toHaveTextContent("Profile");
  expect(summary()?.textContent).toBe("");
  expect(read()).toStrictEqual(DEFAULTS);
});

it("leaves a raw native handleSubmit outside the managed workflow", async () => {
  const failure = badRequest([NAME_REQUIRED]);
  write.mockRejectedValue(failure);
  await mount();
  await toReview();
  const focused = trackFocus();
  let rejection: unknown;
  await nativeSubmit().catch((error: unknown) => {
    rejection = error;
  });
  expect(rejection).toBe(failure);
  // Outside a workflow attempt business code receives no receipt.
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]?.[1]).toBeUndefined();
  await expect.element(heading).toHaveTextContent("Review");
  expect(summary()?.textContent).toBe("");
  expect(focused()).toHaveLength(0);
  // The workflow's own submission still owns its feedback afterwards.
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Profile");
  await expect.element(control("Name")).toHaveAccessibleDescription(i18n.t("validation.required"));
});

it("retains acknowledged success when its notification rejects, without feedback or a repeated write", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (_value, acknowledge) => {
    await acknowledge?.({ id: 8 });
  });
  await mount({ successView: true });
  await toReview();
  const focused = trackFocus();
  await expect(handle().submit()).resolves.toBeUndefined();
  await expect.element(page.getByRole("status")).toHaveTextContent("Sam:8");
  expect(summary()?.textContent).toBe("");
  expect(focused()).toHaveLength(0);
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(1);
  expect(notices).toHaveBeenCalledTimes(1);
});
