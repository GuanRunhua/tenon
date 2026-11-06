import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRef, useEffect } from "react";
import type { ReactNode, SubmitEvent } from "react";
import { createPortal } from "react-dom";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { TenonStepsForm } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonStepsForm workflow tests: a three-step wizard over one
// native Form (with a caller portal), and an Upload wizard with real media previews. Ambient native
// Form state is seeded by the fixture; production receives no testing seams.

export type Model = {
  profile: { name: string; email: string };
  amount: number | null;
  city: string;
  accepted: boolean;
  secret: string;
  day: string | null;
  tags: string[];
};
export const DEFAULTS: Model = {
  profile: { name: "Sam", email: "" },
  amount: 7,
  city: "syd",
  accepted: false,
  secret: "valid",
  day: "2026-10-18",
  tags: [],
};
export const stepsRef = createRef<TenonStepsFormHandle>();
export const business = vi.fn<() => void>();
export const checked = vi.fn<(name: string) => void>();
export const portalSubmit = vi.fn<(event: SubmitEvent<HTMLFormElement>) => void>((event) =>
  event.preventDefault(),
);
type Form = {
  read: () => Model;
  setName: (value: string) => void;
  setEmail: (value: string) => void;
  setSecret: (value: string) => void;
  validate: (name: "secret" | "profile.email") => unknown;
  resetNative: () => void;
  readFields: () => object[];
  nativeSubmit: () => Promise<void>;
  readAttachments: () => string[];
};
// The mounted form's handles, the pending validation gate and the mounted root.
export const state: {
  form: Partial<Form>;
  release: (() => void) | undefined;
  holdUploads: boolean;
  validation: Promise<void>;
  screen: RenderResult | undefined;
} = {
  form: {},
  release: undefined,
  holdUploads: false,
  validation: Promise.resolve(),
  screen: undefined,
};
export function fixture() {
  const { form } = state;
  return {
    read: () => call(form.read),
    setName: (value: string) => call(form.setName, value),
    setEmail: (value: string) => call(form.setEmail, value),
    setSecret: (value: string) => call(form.setSecret, value),
    validate: (name: "secret" | "profile.email") => call(form.validate, name),
    resetNative: () => call(form.resetNative),
    readFields: () => call(form.readFields),
    nativeSubmit: () => call(form.nativeSubmit),
    readAttachments: () => call(form.readAttachments),
  };
}
function call<Args extends unknown[], Result>(
  action: ((...args: Args) => Result) | undefined,
  ...args: Args
) {
  if (!action) {
    throw new Error("Harness not mounted");
  }
  return action(...args);
}
// Holds the next field validation until `state.release()`.
export function deferValidation() {
  state.validation = new Promise<void>((resolve) => {
    state.release = resolve;
  });
}

// A caller's Dialog content is portalled: a plain form and a nested TenonForm with its own useForm.
function CallerPortal() {
  const nested = useForm({ defaultValues: { note: "" } });
  const { TenonFormInput } = useTenonFormFields(nested);
  return createPortal(
    <>
      <form onSubmit={portalSubmit}>
        <input name="portal" aria-label="Portal" />
      </form>
      <TenonForm form={nested}>
        <TenonFormInput name="note" label="Note" />
      </TenonForm>
    </>,
    document.body,
  );
}

export function Harness({
  wait = false,
  hidden = false,
  binding = false,
  portal = false,
  revision = 0,
}: {
  wait?: boolean;
  hidden?: boolean;
  binding?: boolean;
  portal?: boolean;
  revision?: number;
}) {
  const first = useForm({ defaultValues: DEFAULTS, onSubmit: business });
  const second = useForm({ defaultValues: DEFAULTS, onSubmit: business });
  const form = binding ? second : first;
  useEffect(() => {
    state.form = {
      read: () => form.store.get().values,
      setName: (value) => form.setFieldValue("profile.name", value),
      setEmail: (value) => form.setFieldValue("profile.email", value),
      setSecret: (value) => form.setFieldValue("secret", value),
      validate: (name) => form.validateField(name, "submit"),
      resetNative: () => form.reset(),
      nativeSubmit: () => form.handleSubmit(),
      readFields: () =>
        Object.values(form.fieldInfo).flatMap((entry) => (entry?.instance ? [entry.instance] : [])),
    };
  }, [form]);
  const {
    TenonFormInput,
    TenonFormNumberInput,
    TenonFormSelect,
    TenonFormCheckbox,
    TenonFormDatePicker,
    TenonFormTagInput,
  } = useTenonFormFields(form);
  return (
    <TenonStepsForm
      form={form}
      ref={stepsRef}
      layout="vertical"
      stepperOrientation="vertical"
      steps={[
        {
          id: "basic",
          title: `Basic ${revision}`,
          fields: ["profile.name", "amount", "city", "accepted", "secret"],
          render: () => (
            <>
              <TenonFormInput
                name="profile.name"
                label="Name"
                readOnly={false}
                disabled={false}
                validators={{
                  onSubmitAsync: async ({ value }) => {
                    checked("profile.name");
                    if (wait) {
                      await state.validation;
                    }
                    return value ? undefined : "Name required";
                  },
                }}
              />
              <TenonFormNumberInput name="amount" label="Amount" />
              <TenonFormSelect
                name="city"
                label="City"
                options={[
                  { value: "syd", label: "Sydney" },
                  { value: "mel", label: "Melbourne" },
                ]}
              />
              <TenonFormCheckbox
                name="accepted"
                label="Accepted"
                readOnly={false}
                disabled={false}
              />
              <TenonFormInput
                name="secret"
                label="Secret"
                hidden={hidden}
                validators={{ onSubmit: ({ value }) => (value ? undefined : "Secret required") }}
              />
              {portal && <CallerPortal />}
            </>
          ),
        },
        {
          id: "contact",
          title: "Contact",
          fields: ["profile.email", "day", "tags"],
          render: () => (
            <>
              <TenonFormInput
                name="profile.email"
                label="Email"
                validators={{ onSubmit: ({ value }) => (value ? undefined : "Email required") }}
              />
              <TenonFormDatePicker name="day" label="Day" valueType="string" format="yyyy-MM-dd" />
              <TenonFormTagInput name="tags" label="Tags" />
            </>
          ),
        },
        {
          id: "confirm",
          title: "Confirm",
          render: ({ values }) => (
            <TenonDescriptions
              data={values.profile}
              items={[
                { key: "name", label: "Name" },
                { key: "email", label: "Email" },
              ]}
            />
          ),
        },
      ]}
    />
  );
}

// Media previews use the real Upload-owned Dialog in both editable and read-only presentation.
export function UploadHarness({ readOnly }: { readOnly: boolean }) {
  const form = useForm({
    defaultValues: {
      name: "Sam",
      attachment: {
        id: "image",
        originalName: "image.png",
        url: "/image.png",
        mimeType: "image/png",
      },
      attachments: [{ id: "A", originalName: "A.png", url: "/A.png", mimeType: "image/png" }],
    },
    onSubmit: business,
  });
  const { TenonFormInput, TenonFormUpload } = useTenonFormFields(form);
  useEffect(() => {
    state.form = {
      readAttachments: () => form.store.get().values.attachments.map(({ id }) => id),
    };
  }, [form]);
  return (
    <TenonStepsForm
      form={form}
      ref={stepsRef}
      steps={[
        {
          id: "upload",
          title: "Upload",
          fields: ["name", "attachment", "attachments"],
          render: () => (
            <>
              <TenonFormInput
                name="name"
                label="Name"
                validators={{ onSubmitAsync: async () => state.validation }}
              />
              <TenonFormUpload
                name="attachment"
                label="Attachment"
                readOnly={readOnly}
                upload={async () => form.store.get().values.attachment}
              />
              <TenonFormUpload
                name="attachments"
                label="Attachments"
                multiple
                allowClear
                readOnly={readOnly}
                upload={async () => {
                  if (state.holdUploads) {
                    await new Promise<never>(() => undefined);
                  }
                  return form.store.get().values.attachment;
                }}
              />
            </>
          ),
        },
        { id: "review", title: "Review", render: () => null },
      ]}
    />
  );
}

export function resetHarness() {
  state.release?.();
  state.form = {};
  state.release = undefined;
  state.holdUploads = false;
  state.validation = Promise.resolve();
  state.screen = undefined;
  business.mockClear();
  checked.mockClear();
  portalSubmit.mockClear();
}
// Mount with the existing translation and Query owners and an isolated cache, then rerender the
// same root.
export async function mount(element: ReactNode) {
  if (state.screen) {
    await state.screen.rerender(element);
    return;
  }
  const i18n = createI18n();
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  state.screen = await render(element, {
    wrapper: ({ children }) => (
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={cache}>{children}</QueryClientProvider>
      </I18nextProvider>
    ),
  });
}
export function handle() {
  if (!stepsRef.current) {
    throw new Error("Missing Steps ref");
  }
  return stepsRef.current;
}
// A native control by its field name, including one in a hidden step.
export function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
// The active step's heading, the body's one heading.
export const heading = page.getByRole("heading", { level: 2 });
// The step list's buttons, each with its number (a check mark once completed) and title.
export const stepButtons = page.getByRole("navigation", { name: "Steps" }).getByRole("button");
