import { useForm } from "@tanstack/react-form";
import { useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonFormUploadAttachment,
  TenonFormUploadAdapter,
} from "#/components/tenon/tenon-form/types/tenon-form-upload.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonFormUpload tests: one bound Upload member on a native form,
// whose requests stay under test control, and the native form handle a business keeps.

export type Attachment = TenonFormUploadAttachment & { kept: boolean };
export type Model = {
  files: Attachment[];
  single: Attachment | null;
  required: Attachment;
  optional?: Attachment | null;
  other: string;
};
export type Request = {
  file: File;
  signal: AbortSignal;
  progress: (value: { loaded: number; total?: number }) => void;
  resolve: (value: Attachment) => void;
  reject: () => void;
  adapter: string;
};
export type Props = {
  mode?: "multiple" | "nullable" | "required" | "optional";
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  wait?: boolean;
  adapter?: string;
  missing?: boolean;
  allowClear?: boolean;
  provider?: TenonFormConfig;
  config?: TenonFormConfig;
  concurrency?: number;
};

export const existing: Attachment = {
  id: "old",
  originalName: "old.pdf",
  url: "/old.pdf",
  kept: true,
};
const defaults: Model = { files: [existing], single: existing, required: existing, other: "kept" };
const FIELD_NAMES = {
  multiple: "files",
  nullable: "single",
  required: "required",
  optional: "optional",
} as const;
export const i18n = createI18n();
export const submitted = vi.fn<(value: Model) => void>();
export const requests: Request[] = [];
// The native form handle and the pending async submit validation, set by the mounted harness.
export const harness: {
  screen?: RenderResult;
  waitStarted: boolean;
  release?: () => void;
  api?: {
    read: () => Model;
    replace: (values: Attachment[]) => void;
    replaceOptional: (value: Attachment | null | undefined) => void;
    unrelated: () => void;
    reset: () => void;
    submit: () => Promise<void>;
    errors: () => readonly unknown[];
    raw: (value: unknown) => void;
    rawRequired: (value: unknown) => void;
  };
} = { waitStarted: false };

export function resetHarness() {
  requests.length = 0;
  submitted.mockClear();
  harness.screen = undefined;
  harness.waitStarted = false;
  harness.release = undefined;
  harness.api = undefined;
}

export function api() {
  if (!harness.api) {
    throw new Error("Upload harness not mounted");
  }
  return harness.api;
}

// A test-controlled adapter: each start records a request the test settles.
export function createAdapter(name: string): TenonFormUploadAdapter<Attachment> {
  return (file, { signal, onProgress }) =>
    new Promise((resolve, reject) => {
      requests.push({
        file,
        signal,
        progress: onProgress,
        resolve,
        reject: () => reject(new Error("Lost")),
        adapter: name,
      });
    });
}

// Exercise only the actual public bound member and native form; requests remain under test control.
export function Harness({
  mode = "multiple",
  readOnly,
  disabled,
  hidden,
  wait = false,
  adapter = "first",
  missing = false,
  allowClear = false,
  provider = {},
  config = {},
  concurrency,
}: Props) {
  const form = useForm({
    defaultValues: defaults,
    validators: {
      onSubmitAsync: async () => {
        if (wait) {
          harness.waitStarted = true;
          await new Promise<void>((resolve) => {
            harness.release = resolve;
          });
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => submitted(value),
  });
  const upload = createAdapter(adapter);
  useLayoutEffect(() => {
    harness.api = {
      read: () => form.state.values,
      replace: (value) => form.setFieldValue("files", value),
      replaceOptional: (value) => form.setFieldValue("optional", value),
      unrelated: () => form.setFieldValue("other", "changed"),
      reset: () => form.reset(form.state.values),
      submit: () => form.handleSubmit(),
      errors: () => form.getFieldMeta(FIELD_NAMES[mode])?.errors ?? [],
      // Model untrusted runtime input through the native setter, without weakening the production API.
      rawRequired: (value) => {
        Reflect.apply(form.setFieldValue, form, ["required", value]);
      },
      raw: (value) => {
        Reflect.apply(form.setFieldValue, form, ["files", value]);
      },
    };
  });
  const { TenonFormUpload: Upload } = useTenonFormFields(form);
  const common = {
    label: "Files",
    readOnly,
    disabled,
    hidden,
    concurrency,
    upload: missing ? undefined : upload,
    description: "Attachments stay in this form",
  };
  let field;
  if (mode === "multiple") {
    field = (
      <Upload
        {...common}
        name="files"
        multiple
        allowClear={allowClear}
        validators={{
          onSubmit: ({ value }) =>
            Array.isArray(value) && value.some((item) => item.id === "blocked")
              ? "Business failure"
              : undefined,
        }}
      />
    );
  } else if (mode === "nullable") {
    field = <Upload {...common} name="single" allowClear={allowClear} />;
  } else if (mode === "required") {
    field = <Upload {...common} name="required" />;
  } else {
    field = <Upload {...common} name="optional" allowClear={allowClear} />;
  }
  return (
    <TenonFormConfigProvider {...provider}>
      <TenonForm form={form} {...config}>
        {field}
        <button type="submit">Submit</button>
        <button type="reset">Reset</button>
      </TenonForm>
    </TenonFormConfigProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}

// Rendering again keeps the same native form and member identity.
export async function renderUpload(props: Props = {}) {
  if (harness.screen) {
    await harness.screen.rerender(<Harness {...props} />);
  } else {
    harness.screen = await render(<Harness {...props} />, { wrapper: Providers });
  }
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
}

// The picker is a hidden native file input, which no role or label locator reaches; the browser
// sets its files and fires its change event, as a chooser would.
export async function choose(files: File[], index = 0) {
  const picker = document.querySelectorAll('input[type="file"]')[index];
  if (!(picker instanceof HTMLInputElement)) {
    throw new Error("Missing picker");
  }
  await userEvent.upload(page.elementLocator(picker), files);
}

export function file(name: string) {
  return new File(["x"], name);
}

// Only successful attachments carry business metadata into the canonical model.
export function result(id: string): Attachment {
  return { id, originalName: `${id}.pdf`, url: `/${id}.pdf`, kept: true };
}

export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}

// Rows still uploading, queued or failed carry the pending marker; no role tells them from
// committed attachments.
export function pendingRows() {
  return document.querySelectorAll("[data-upload-pending]");
}
