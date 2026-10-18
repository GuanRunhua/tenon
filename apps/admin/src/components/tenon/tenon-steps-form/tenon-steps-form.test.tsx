// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createRef, useEffect } from "react";
import type { ReactNode, SubmitEvent } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "./tenon-steps-form.tsx";

type Model = {
  profile: { name: string; email: string };
  amount: number | null;
  city: string;
  accepted: boolean;
  secret: string;
  day: string | null;
  tags: string[];
};
const defaults: Model = {
  profile: { name: "Sam", email: "" },
  amount: 7,
  city: "syd",
  accepted: false,
  secret: "valid",
  day: "2026-10-18",
  tags: [],
};
const stepsRef = createRef<TenonStepsFormHandle>();
let root: ReturnType<typeof createRoot> | undefined;
let read: () => typeof defaults;
let setName: (value: string) => void;
let setEmail: (value: string) => void;
let setSecret: (value: string) => void;
let validate: (name: "secret" | "profile.email") => unknown;
let readAttachments: () => string[];
let resetNative: () => void;
let readFields: () => object[];
let nativeSubmit: () => Promise<void>;
let release: (() => void) | undefined;
let holdUploads = false;
let validation: Promise<void> = Promise.resolve();
function deferValidation() {
  validation = new Promise<void>((resolve) => {
    release = resolve;
  });
}
const business = vi.fn<() => void>();
const checked = vi.fn<(name: string) => void>();
const portalSubmit = vi.fn<(event: SubmitEvent<HTMLFormElement>) => void>((event) =>
  event.preventDefault(),
);

// A caller's Dialog content is portalled: a plain form and a nested TenonForm with its own useForm.
function CallerPortal() {
  const nested = useForm({ defaultValues: { note: "" } });
  const { TenonFormInput } = useTenonFormFields(nested);
  return createPortal(
    <>
      <form onSubmit={portalSubmit}>
        <input name="portal" />
      </form>
      <TenonForm form={nested}>
        <TenonFormInput name="note" label="Note" />
      </TenonForm>
    </>,
    document.body,
  );
}

// Ambient native Form state is seeded by the fixture; production receives no testing seams.
function Harness({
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
  const first = useForm({ defaultValues: defaults, onSubmit: business });
  const second = useForm({ defaultValues: defaults, onSubmit: business });
  const form = binding ? second : first;
  useEffect(() => {
    read = () => form.store.get().values;
    setName = (value) => form.setFieldValue("profile.name", value);
    setEmail = (value) => form.setFieldValue("profile.email", value);
    setSecret = (value) => form.setFieldValue("secret", value);
    validate = (name) => form.validateField(name, "submit");
    resetNative = () => form.reset();
    nativeSubmit = () => form.handleSubmit();
    readFields = () =>
      Object.values(form.fieldInfo).flatMap((entry) => (entry?.instance ? [entry.instance] : []));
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
                      await validation;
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
function UploadHarness({ readOnly }: { readOnly: boolean }) {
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
    readAttachments = () => form.store.get().values.attachments.map(({ id }) => id);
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
                validators={{ onSubmitAsync: async () => validation }}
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
                  if (holdUploads) {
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

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  await act(async () => {
    release?.();
    root?.unmount();
  });
  root = undefined;
  release = undefined;
  holdUploads = false;
  document.body.replaceChildren();
  business.mockClear();
  checked.mockClear();
  vi.unstubAllGlobals();
});

// Each mount uses the existing translation and Query owners with an isolated cache.
async function mount(element: ReactNode) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <QueryClientProvider client={cache}>{element}</QueryClientProvider>
      </I18nextProvider>,
    ),
  );
}
function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
function current() {
  return document.querySelector("fieldset:not([hidden])")?.getAttribute("data-step-id");
}
function handle() {
  if (!stepsRef.current) {
    throw new Error("Missing Steps ref");
  }
  return stepsRef.current;
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("shares one semantic Form, exact current validation and stable mounted reactive confirmation", async () => {
  await mount(<Harness />);
  const registrations = readFields();
  const name = input("profile.name");
  expect(document.querySelectorAll("form")).toHaveLength(1);
  expect(registrations).toHaveLength(8);
  await act(async () => expect(await handle().next()).toBe(true));
  expect(checked.mock.calls).toStrictEqual([["profile.name"]]);
  expect(current()).toBe("contact");
  expect(business).not.toHaveBeenCalled();
  expect(readFields()).toStrictEqual(registrations);
  await act(async () => expect(await handle().next()).toBe(false));
  expect(current()).toBe("contact");
  await act(async () => setEmail("sam@example.test"));
  await act(async () => expect(await handle().next()).toBe(true));
  expect(current()).toBe("confirm");
  expect(document.querySelectorAll(".tenon-steps-nav [data-completed=true]")).toHaveLength(2);
  await act(async () => setName("Updated"));
  expect(document.querySelectorAll(".tenon-steps-nav [data-completed=true]")).toHaveLength(0);
  expect(document.querySelector("dl")?.textContent).toContain("Updated");
  expect(readFields()).toStrictEqual(registrations);
  expect(input("profile.name")).toBe(name);
});

it("rejects an unfinished Number draft before the lock and preserves inline render identity", async () => {
  await mount(<Harness />);
  const number = input("amount");
  await type(number, "-");
  expect(number.value).toBe("-");
  await act(async () => expect(await handle().next()).toBe(false));
  expect(read().amount).toBe(7);
  expect(number.value).toBe("-");
  expect(current()).toBe("basic");
  await mount(<Harness revision={1} />);
  expect(input("amount")).toBe(number);
  expect(number.value).toBe("-");
});

it("locks false overrides, ref actions, semantic Reset and an open real Select portal", async () => {
  await mount(<Harness wait />);
  const city = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!city) {
    throw new Error("Missing City combobox");
  }
  await act(async () => {
    city.focus();
    city.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    city.click();
  });
  expect(document.querySelector('[data-slot="combobox-content"]')).not.toBeNull();
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  expect(release).toBeTypeOf("function");
  expect(input("profile.name").disabled).toBe(true);
  expect(document.querySelector('[data-slot="combobox-content"][data-open]')).toBeNull();
  await act(async () => {
    expect(await handle().next()).toBe(false);
    expect(handle().previous()).toBe(false);
    expect(handle().reset()).toBe(false);
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
    input("accepted").click();
  });
  expect(read().accepted).toBe(false);
  await act(async () => {
    release?.();
    expect(await pending).toBe(true);
  });
  expect(current()).toBe("contact");
});

it.each([false, true])(
  "retires an Upload media portal through pending and inactive presentation (readOnly=%s)",
  async (readOnly) => {
    await mount(<UploadHarness readOnly={readOnly} />);
    const preview = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Preview image.png"]',
    );
    if (!preview) {
      throw new Error("Missing Upload preview");
    }
    await act(async () => preview.click());
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    let pending: Promise<boolean> | undefined;
    await act(async () => {
      deferValidation();
      pending = handle().next();
    });
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    await act(async () => {
      release?.();
      expect(await pending).toBe(true);
    });
    expect(current()).toBe("review");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => expect(handle().previous()).toBe(true));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  },
);

it("returns final errors to their mounted step and validates a never visited native field", async () => {
  await mount(<Harness />);
  await act(async () => nativeSubmit());
  expect(business).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Email required");
  await act(async () => setEmail("valid"));
  await act(async () => {
    await handle().next();
    await handle().next();
  });
  await act(async () => setName(""));
  await act(async () => handle().submit());
  expect(current()).toBe("basic");
  expect(document.activeElement).toBe(input("profile.name"));
  expect(business).not.toHaveBeenCalled();
});

it("returns a retained inactive draft to its owning step before final native submission", async () => {
  await mount(<Harness />);
  await act(async () => {
    setEmail("valid");
    await handle().next();
    await handle().next();
    expect(handle().previous()).toBe(true);
  });
  const date = input("day");
  await type(date, "2026-1");
  await act(async () => expect(handle().previous()).toBe(true));
  await act(async () => expect(await handle().goTo("confirm")).toBe(true));
  expect(current()).toBe("confirm");
  await act(async () => handle().submit());
  expect(current()).toBe("contact");
  expect(document.activeElement).toBe(date);
  expect(date.value).toBe("2026-1");
  expect(read().day).toBe("2026-10-18");
  expect(business).not.toHaveBeenCalled();
});

it("retires external replacement, equal-value native Reset and rebound/unmounted continuations", async () => {
  await mount(<Harness wait />);
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  await act(async () => setName("External"));
  await act(async () => {
    release?.();
    expect(await pending).toBe(false);
  });
  expect(current()).toBe("basic");
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  await act(async () => resetNative());
  await act(async () => {
    release?.();
    expect(await pending).toBe(false);
  });
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  const oldRelease = release;
  await mount(<Harness binding wait />);
  const oldPending = pending;
  let newPending: Promise<boolean> | undefined;
  await act(async () => {
    deferValidation();
    newPending = handle().next();
  });
  await act(async () => {
    oldRelease?.();
    expect(await oldPending).toBe(false);
  });
  expect(current()).toBe("basic");
  expect(input("profile.name").disabled).toBe(true);
  await act(async () => {
    expect(await handle().next()).toBe(false);
    release?.();
    expect(await newPending).toBe(true);
  });
  await act(async () => handle().previous());
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  const finalRelease = release;
  await act(async () => root?.unmount());
  root = undefined;
  await act(async () => {
    finalRelease?.();
    expect(await pending).toBe(false);
  });
});

it("retains incomplete Date text through inactive presentation and preserves normal Tag departure", async () => {
  await mount(<Harness />);
  await act(async () => {
    setEmail("valid");
    await handle().next();
  });
  const date = input("day");
  await type(date, "2026-1");
  await act(async () => expect(await handle().next()).toBe(false));
  expect(date.value).toBe("2026-1");
  expect(read().day).toBe("2026-10-18");
  const tag = document.querySelector<HTMLInputElement>(
    '[data-form-name="tags"] input:not([type="hidden"])',
  );
  if (!tag) {
    throw new Error("Missing Tag input");
  }
  await type(tag, "pending");
  await act(async () => handle().previous());
  expect(read().tags).toStrictEqual([]);
  await act(async () => handle().next());
  expect(input("day")).toBe(date);
  expect(date.value).toBe("2026-1");
  await mount(<Harness revision={2} />);
  expect(input("day")).toBe(date);
  expect(date.value).toBe("2026-1");
});

it("leaves a portalled caller form its own Enter, submit and reset", async () => {
  await mount(<Harness portal />);
  const field = input("portal");
  await act(async () => setName("Changed"));
  await act(async () =>
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  await act(async () => {
    field.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    field.form?.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
  });
  expect(portalSubmit).toHaveBeenCalledTimes(1);
  expect(checked).not.toHaveBeenCalled();
  expect(business).not.toHaveBeenCalled();
  expect(current()).toBe("basic");
  expect(read().profile.name).toBe("Changed");
});

it("keeps a portalled nested TenonForm idle through the outer step's pending Next", async () => {
  await mount(<Harness wait portal />);
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  expect(input("profile.name").disabled).toBe(true);
  expect(input("note").disabled).toBe(false);
  await act(async () => {
    release?.();
    expect(await pending).toBe(true);
  });
  expect(current()).toBe("contact");
  expect(input("note").disabled).toBe(false);
});

it.each(["Remove A.png", "Clear all"])(
  "keeps Upload values when %s follows a same-event pending Next",
  async (action) => {
    let pending: Promise<boolean> | undefined;
    await mount(
      <div
        onClickCapture={() => {
          deferValidation();
          pending = handle().next();
        }}
      >
        <UploadHarness readOnly={false} />
      </div>,
    );
    const button = [...document.querySelectorAll("button")].find(
      (element) => element.getAttribute("aria-label") === action || element.textContent === action,
    );
    if (!button) {
      throw new Error(`Missing Upload ${action}`);
    }
    await act(async () => button.click());
    expect(input("name").disabled).toBe(true);
    expect(readAttachments()).toStrictEqual(["A"]);
    await act(async () => {
      release?.();
      expect(await pending).toBe(true);
    });
    expect(readAttachments()).toStrictEqual(["A"]);
  },
);

it("lists a failed business-hidden field after Next and focuses the summary", async () => {
  await mount(<Harness hidden />);
  await act(async () => setSecret(""));
  await act(async () => expect(await handle().next()).toBe(false));
  // A future step's field error stays out of the pre-submit summary.
  await act(async () => validate("profile.email"));
  const summary = document.querySelector('[data-slot="form-summary"]');
  expect(current()).toBe("basic");
  expect(summary?.textContent).toContain("Secret: Secret required");
  expect(summary?.textContent).not.toContain("Email");
  expect(document.activeElement).toBe(summary);
  await act(async () => expect(handle().reset()).toBe(true));
  await act(async () => {
    setSecret("");
    await validate("secret");
  });
  expect(summary?.textContent).toBe("");
});

it("keeps an uploading row in view through a pending Next", async () => {
  holdUploads = true;
  await mount(<UploadHarness readOnly={false} />);
  const picker = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
  if (!picker) {
    throw new Error("Missing Attachments picker");
  }
  await act(async () => {
    Object.defineProperty(picker, "files", {
      configurable: true,
      value: [new File(["b"], "B.png", { type: "image/png" })],
    });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(1);
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    deferValidation();
    pending = handle().next();
  });
  expect(input("name").disabled).toBe(true);
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(1);
  await act(async () => {
    release?.();
    await pending;
  });
});
