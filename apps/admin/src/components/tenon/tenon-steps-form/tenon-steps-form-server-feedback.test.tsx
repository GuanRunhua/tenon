// @vitest-environment jsdom
import { StrictMode, act, createRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { MockInstance } from "vite-plus/test";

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
let root: ReturnType<typeof createRoot> | undefined;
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
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  focus?.mockRestore();
  focus = undefined;
  document.body.replaceChildren();
  notices.mockReset();
  write.mockReset();
  validation = Promise.resolve();
  vi.unstubAllGlobals();
});

async function mount(props: Parameters<typeof Fixture>[0] = {}) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={i18n}>
          <Fixture {...props} />
        </I18nextProvider>
      </StrictMode>,
    ),
  );
}
function handle() {
  if (!reference.current) {
    throw new Error("Missing ref");
  }
  return reference.current;
}
async function next() {
  await act(async () => expect(await handle().next()).toBe(true));
}
async function toReview() {
  await next();
  await next();
}
function active() {
  return document.querySelector("fieldset:not([hidden])")?.getAttribute("data-step-id");
}
function control(name: keyof Model) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Control ${name} missing`);
  }
  return element;
}
function fieldError(element: HTMLElement) {
  return element.closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function summary() {
  return document.querySelector('[data-slot="form-summary"]');
}
// Records every focus move from here on; each entry is the element that received focus.
function trackFocus() {
  focus = vi.spyOn(HTMLElement.prototype, "focus");
  return () => focus?.mock.contexts ?? [];
}
// Type through the browser setter so React receives a real controlled input event.
async function type(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("activates the earlier step owning a final server field error, then focuses its field once", async () => {
  write
    .mockRejectedValueOnce(badRequest([NAME_REQUIRED]))
    .mockRejectedValueOnce(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await mount();
  await toReview();
  const focused = trackFocus();
  await act(async () => handle().submit());
  const name = control("name");
  expect(active()).toBe("profile");
  expect(fieldError(name)).toBe(i18n.t("validation.required"));
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(name);
  expect(document.activeElement).toBe(name);
  expect(summary()?.textContent).toBe("");
  // A captured failure resolves native submission successfully; only the receipt completes.
  expect(document.body.textContent).not.toContain(i18n.t("form.steps.completed"));
  expect(notices).not.toHaveBeenCalled();
  // A semantic binding routes to its own step the same way.
  await toReview();
  focus?.mockClear();
  await act(async () => handle().submit());
  const email = control("email");
  expect(active()).toBe("contact");
  expect(fieldError(email)).toBe(i18n.t("errors.emailTaken"));
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(email);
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
  await act(async () => handle().submit());
  expect(active()).toBe("review");
  expect(summary()?.textContent).toContain(i18n.t("errors.conflict"));
  expect(summary()?.textContent).toContain("steps-reference");
  expect(focused()).toHaveLength(1);
  expect(focused()[0]).toBe(summary());
  focus?.mockClear();
  await act(async () => handle().submit());
  expect(active()).toBe("review");
  expect(summary()?.textContent).toContain(i18n.t("errors.validation"));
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
  await act(async () => handle().submit());
  expect(active()).toBe("profile");
  // Next stays a native check: the unedited server issue neither blocks it nor locks the retry.
  await toReview();
  await act(async () => handle().submit());
  expect(write).toHaveBeenCalledTimes(2);
  expect(active()).toBe("profile");
  const name = control("name");
  await type(name, "Alex");
  expect(fieldError(name)).toBeUndefined();
  await toReview();
  await act(async () => handle().submit());
  expect(write).toHaveBeenCalledTimes(3);
  expect(write.mock.calls[2]?.[0]).toStrictEqual({ ...DEFAULTS, name: "Alex" });
  expect(notices).toHaveBeenCalledWith({
    values: { ...DEFAULTS, name: "Alex" },
    result: { id: 9 },
  });
  expect(document.body.textContent).toContain(i18n.t("form.steps.completed"));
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
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = handle().submit();
    await requested.promise;
  });
  // An external replacement during the request retires the workflow attempt, though the form's
  // attempt stays live.
  await act(async () => setEmail("other@example.test"));
  await act(async () => {
    request.reject(badRequest([NAME_REQUIRED]));
    await pending;
  });
  expect(active()).toBe("review");
  expect(focused()).toHaveLength(0);
  expect(summary()?.textContent).toContain(`Name: ${i18n.t("validation.required")}`);
  expect(document.body.textContent).not.toContain(i18n.t("form.steps.completed"));
  // A submission still in native validation belongs to the previous binding once rebound.
  const check = Promise.withResolvers<void>();
  validation = check.promise;
  await act(async () => {
    pending = handle().submit();
  });
  await mount({ binding: true });
  await act(async () => {
    check.resolve();
    await pending;
  });
  expect(write).toHaveBeenCalledTimes(1);
  expect(focused()).toHaveLength(0);
  expect(active()).toBe("profile");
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
  await act(async () => {
    await nativeSubmit().catch((error: unknown) => {
      rejection = error;
    });
  });
  expect(rejection).toBe(failure);
  // Outside a workflow attempt business code receives no receipt.
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]?.[1]).toBeUndefined();
  expect(active()).toBe("review");
  expect(summary()?.textContent).toBe("");
  expect(focused()).toHaveLength(0);
  // The workflow's own submission still owns its feedback afterwards.
  await act(async () => handle().submit());
  expect(active()).toBe("profile");
  expect(fieldError(control("name"))).toBe(i18n.t("validation.required"));
});

it("clears server feedback on an equal-value Reset", async () => {
  write.mockRejectedValueOnce(badRequest([NAME_REQUIRED, { path: [], code: "INVALID_VALUE" }]));
  await mount();
  await toReview();
  await act(async () => handle().submit());
  const name = control("name");
  expect(fieldError(name)).toBe(i18n.t("validation.required"));
  expect(summary()?.textContent).toContain(i18n.t("errors.validation"));
  await act(async () => expect(handle().reset()).toBe(true));
  expect(read()).toStrictEqual(DEFAULTS);
  expect(active()).toBe("profile");
  expect(fieldError(name)).toBeUndefined();
  expect(name.getAttribute("aria-invalid")).toBe("false");
  expect(summary()?.textContent).toBe("");
});

it("retains acknowledged success when its notification rejects, without feedback or a repeated write", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (_value, acknowledge) => {
    await acknowledge?.({ id: 8 });
  });
  await mount({ successView: true });
  await toReview();
  const focused = trackFocus();
  await act(async () => expect(handle().submit()).resolves.toBeUndefined());
  expect(document.querySelector('[data-slot="success"]')?.textContent).toBe("Sam:8");
  expect(summary()?.textContent).toBe("");
  expect(focused()).toHaveLength(0);
  await act(async () => handle().submit());
  expect(write).toHaveBeenCalledTimes(1);
  expect(notices).toHaveBeenCalledTimes(1);
});
