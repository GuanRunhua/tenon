// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type {
  TenonFormUploadAttachment,
  TenonFormUploadAdapter,
} from "../../types/tenon-form-upload.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";

type Attachment = TenonFormUploadAttachment & { kept: boolean };
type Model = {
  files: Attachment[];
  single: Attachment | null;
  required: Attachment;
  optional?: Attachment | null;
  other: string;
};
const existing: Attachment = { id: "old", originalName: "old.pdf", url: "/old.pdf", kept: true };
const defaults: Model = { files: [existing], single: existing, required: existing, other: "kept" };
type Request = {
  file: File;
  signal: AbortSignal;
  progress: (value: { loaded: number; total?: number }) => void;
  resolve: (value: Attachment) => void;
  reject: () => void;
  adapter: string;
};
let requests: Request[];
let root: ReturnType<typeof createRoot> | undefined;
let waitStarted: boolean;
let release: (() => void) | undefined;
let api: {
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
const submitted = vi.fn<(value: Model) => void>();
const i18n = createI18n();
const FIELD_NAMES = {
  multiple: "files",
  nullable: "single",
  required: "required",
  optional: "optional",
} as const;
type Props = {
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

// Exercise only the actual public bound member and native form; requests remain under test control.
function Harness({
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
          waitStarted = true;
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => submitted(value),
  });
  const upload: TenonFormUploadAdapter<Attachment> = (file, { signal, onProgress }) =>
    new Promise((resolve, reject) => {
      requests.push({
        file,
        signal,
        progress: onProgress,
        resolve,
        reject: () => reject(new Error("Lost")),
        adapter,
      });
    });
  useLayoutEffect(() => {
    api = {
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
    <I18nextProvider i18n={i18n}>
      <TenonFormConfigProvider {...provider}>
        <TenonForm form={form} {...config}>
          {field}
          <button type="submit">Submit</button>
          <button type="reset">Reset</button>
        </TenonForm>
      </TenonFormConfigProvider>
    </I18nextProvider>
  );
}
// Rendering again keeps the same native form and member identity.
async function render(props: Props = {}) {
  if (!root) {
    const element = document.createElement("div");
    document.body.append(element);
    root = createRoot(element);
  }
  await act(async () => root?.render(<Harness {...props} />));
}
// Native pickers cannot be opened in jsdom; seed their FileList and dispatch the real change event.
function select(files: File[]) {
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Missing picker");
  }
  Object.defineProperty(input, "files", { configurable: true, value: files });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
// Find a real recovery action by its accessible name.
function button(name: string) {
  const element = [...document.querySelectorAll("button")].find(
    (item) => item.getAttribute("aria-label") === name || item.textContent === name,
  );
  if (!element) {
    throw new Error(`Missing action ${name}`);
  }
  return element;
}
// Only successful attachments carry business metadata into the canonical model.
function result(id: string): Attachment {
  return { id, originalName: `${id}.pdf`, url: `/${id}.pdf`, kept: true };
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  requests = [];
  submitted.mockClear();
  waitStarted = false;
  release = undefined;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("opts single removal in through allowClear and keeps nonnullable replacement", async () => {
  await render({ mode: "nullable" });
  expect(document.querySelectorAll('button[aria-label="Remove old.pdf"]')).toHaveLength(0);
  await render({ mode: "nullable", allowClear: true });
  expect(document.querySelectorAll('button[aria-label="Remove old.pdf"]')).toHaveLength(1);
  expect(document.body.textContent).not.toContain(i18n.t("form.upload.clear"));
  await act(async () => button("Remove old.pdf").click());
  expect(api.read().single).toBeNull();
  await render({ mode: "required" });
  expect(api.read().required).toBe(existing);
  expect(document.querySelectorAll('button[aria-label="Remove old.pdf"]')).toHaveLength(0);
  await act(async () => select([new File(["x"], "replacement.pdf")]));
  expect(api.read().required).toBe(existing);
  await act(async () => requests[0]?.resolve(result("replacement")));
  expect(api.read().required.id).toBe("replacement");
});
it("keeps single A until replacement success, including failure and retry", async () => {
  await render({ mode: "nullable" });
  await act(async () => select([new File(["x"], "b.pdf")]));
  expect(api.read().single).toBe(existing);
  await act(async () => requests[0]?.reject());
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  await act(async () => button("Retry b.pdf").click());
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove b.pdf");
  await act(async () => requests[1]?.resolve(result("b")));
  expect(api.read().single?.id).toBe("b");
  await act(async () => api.submit());
  expect(submitted).toHaveBeenCalledTimes(1);
});
it("preserves own successes and queued siblings, then equal reset retires ignored-abort results", async () => {
  await render({ concurrency: 1 });
  await act(async () => select([new File(["x"], "a"), new File(["x"], "b")]));
  await act(async () => requests[0]?.resolve(result("a")));
  expect(requests.map((request) => request.file.name)).toStrictEqual(["a", "b"]);
  await act(async () => {
    api.reset();
    requests[1]?.progress({ loaded: 1, total: 2 });
    requests[1]?.resolve(result("stale"));
  });
  expect(requests[1]?.signal.aborted).toBe(true);
  expect(api.read().files.map((item) => item.id)).toStrictEqual(["old", "a"]);
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(0);
});
it("preserves unrelated updates but external replacement wins over pending work", async () => {
  await render();
  await act(async () => {
    select([new File(["x"], "a")]);
    api.unrelated();
  });
  expect(requests[0]?.signal.aborted).toBe(false);
  await act(async () => {
    api.replace([]);
    requests[0]?.resolve(result("stale"));
  });
  expect(api.read().files).toStrictEqual([]);
  expect(requests[0]?.signal.aborted).toBe(true);
});
it.each([{ readOnly: true }, { disabled: true }, { hidden: true }])(
  "retires temporary work on noneditable transitions %j",
  async (flags) => {
    await render();
    await act(async () => select([new File(["x"], "a")]));
    await render(flags);
    expect(requests[0]?.signal.aborted).toBe(true);
    await act(async () => requests[0]?.resolve(result("stale")));
    expect(api.read().files).toStrictEqual([existing]);
    await render();
    expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(0);
  },
);
it("retires old bindings and unmounted callbacks", async () => {
  await render();
  await act(async () => select([new File(["x"], "a")]));
  await render({ mode: "nullable" });
  await act(async () => requests[0]?.resolve(result("stale")));
  expect(api.read().single).toBe(existing);
  expect(requests[0]?.signal.aborted).toBe(true);
});
it("active adapter identity remains captured while queued starts use the latest callback", async () => {
  await render({ concurrency: 1 });
  await act(async () => select([new File(["x"], "a"), new File(["x"], "b")]));
  await render({ concurrency: 1, adapter: "latest" });
  await act(async () => requests[0]?.resolve(result("a")));
  expect(requests.map((request) => request.adapter)).toStrictEqual(["first", "latest"]);
});
it("composes Provider/Form inheritance and explicit empty/null/zero admission leaves", async () => {
  await render({
    provider: { upload: { accept: ".pdf", maxFileCount: 0, maxFileSize: 0, concurrency: 1 } },
    config: { upload: { accept: "", maxFileCount: null, maxFileSize: null } },
  });
  expect(document.querySelector("input")?.getAttribute("accept")).toBe("");
  await act(async () => select([new File(["x"], "a.txt"), new File(["x"], "b.txt")]));
  expect(requests).toHaveLength(1);
  await render({ provider: { upload: { maxFileCount: 0 } } });
  await act(async () => select([new File(["x"], "c")]));
  expect(document.body.textContent).toContain("no file slot");
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(2);
});
it("preserves optional absence when removing temporary-only work", async () => {
  await render({ mode: "optional", allowClear: true });
  expect(api.read()).not.toHaveProperty("optional");
  await act(async () => select([new File(["x"], "a")]));
  await act(async () => button("Remove a").click());
  expect(api.read()).not.toHaveProperty("optional");
  expect(requests[0]?.signal.aborted).toBe(true);
});
it("blocks pending-async direct submit from the current queue and recovers its owned error", async () => {
  await render({ wait: true });
  let submission: Promise<void> | undefined;
  await act(async () => {
    submission = api.submit();
  });
  await vi.waitFor(() => expect(waitStarted).toBe(true));
  await act(async () => {
    select([new File(["x"], "a")]);
    release?.();
    await submission;
  });
  expect(submitted).not.toHaveBeenCalled();
  expect(api.errors().flat()).toContain(i18n.t("form.upload.unfinished"));
  await act(async () => requests[0]?.resolve(result("a")));
  expect(api.errors().flat()).not.toContain(i18n.t("form.upload.unfinished"));
});
it("preserves business failure while removing only the queue's own submit blocker", async () => {
  await render();
  await act(async () => api.replace([result("blocked")]));
  await act(async () => api.submit());
  expect(api.errors().flat()).toContain("Business failure");
  await act(async () => select([new File(["x"], "a")]));
  await act(async () => api.submit());
  expect(api.errors().flat()).toContain("Business failure");
  await act(async () => button("Remove a").click());
  expect(api.errors().flat()).toContain("Business failure");
  expect(api.errors().flat()).not.toContain(i18n.t("form.upload.unfinished"));
});
it("retains malformed canonical objects and permits explicit corrective removal", async () => {
  await render();
  const broken = [{ id: 1 }, { id: 2 }];
  await act(async () => api.raw(broken));
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  expect(api.read().files).toBe(broken);
  await act(async () => button("Remove Invalid attachment").click());
  expect(api.read().files).toStrictEqual([{ id: 2 }]);
  await act(async () => button("Remove Invalid attachment").click());
  await act(async () => api.submit());
  expect(submitted).toHaveBeenCalledTimes(1);
});
it("shows unknown progress and waits for success even at100 percent", async () => {
  await render();
  await act(async () => select([new File(["x"], "a")]));
  expect(document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBeNull();
  await act(async () => requests[0]?.progress({ loaded: 10, total: 10 }));
  expect(document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("100");
  expect(api.read().files).toStrictEqual([existing]);
});
it("allows missing adapters only in effective noneditable modes", async () => {
  await render({ missing: true, disabled: true });
  await expect(render({ missing: true })).rejects.toThrow("Editable Upload requires");
});
it("keeps media failures independent from canonical validity and offers readonly viewing", async () => {
  await render();
  const image: Attachment = {
    ...result("image"),
    mimeType: "image/png",
    thumbnailUrl: "/thumb.png",
  };
  await act(async () => api.replace([image]));
  await render({ readOnly: true, missing: true });
  // Read-only display offers viewing only: no picker and no removal.
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(document.querySelector('button[aria-label^="Remove "]')).toBeNull();
  const thumbnail = document.querySelector("img");
  if (!thumbnail) {
    throw new Error("Missing thumbnail");
  }
  await act(async () => thumbnail.dispatchEvent(new Event("error")));
  expect(document.querySelector("img")).toBeNull();
  expect(api.read().files).toStrictEqual([image]);
  await act(async () => button("Preview image.pdf").click());
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  const original = document.querySelector('[role="dialog"] img');
  if (!original) {
    throw new Error("Missing original");
  }
  expect(original.getAttribute("src")).toBe(image.url);
  await act(async () => original.dispatchEvent(new Event("error")));
  await act(async () => button("Retry preview").click());
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Close");
  expect(api.read().files).toStrictEqual([image]);
  await render({ disabled: true });
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(document.querySelectorAll("a[href]")).toHaveLength(0);
});

it("retires pending work when an external assignment replaces an optional attachment with undefined", async () => {
  await render({ mode: "optional" });
  await act(async () => select([new File(["x"], "a")]));
  await act(async () => requests[0]?.resolve(result("a")));
  await act(async () => select([new File(["x"], "b")]));
  await act(async () => {
    api.replaceOptional(undefined);
    requests[1]?.resolve(result("stale"));
  });
  expect(requests[1]?.signal.aborted).toBe(true);
  expect(api.read().optional).toBeUndefined();
});

it("keeps failed display position through sibling completion and retry success", async () => {
  await render();
  await act(async () =>
    select([new File(["x"], "a.pdf"), new File(["x"], "b.pdf"), new File(["x"], "c.pdf")]),
  );
  await act(async () => {
    requests[1]?.reject();
    requests[2]?.resolve(result("c"));
    requests[0]?.resolve(result("a"));
  });
  const titles = () =>
    [...document.querySelectorAll('[data-slot="attachment-title"]')].map(
      (element) => element.textContent,
    );
  expect(titles()).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
  await act(async () => button("Retry b.pdf").click());
  expect(titles()).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
  await act(async () => requests[3]?.resolve(result("b")));
  expect(titles()).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
  expect(api.read().files.map((item) => item.id)).toStrictEqual(["old", "a", "b", "c"]);
});

it("keeps admission feedback and queue state through native StrictMode setup cleanup", async () => {
  const element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () =>
    root?.render(
      <StrictMode>
        <Harness config={{ upload: { maxFileCount: 2 } }} />
      </StrictMode>,
    ),
  );
  await act(async () => select([new File(["x"], "a"), new File(["x"], "b")]));
  expect(requests).toHaveLength(1);
  expect(document.body.textContent).toContain("b: no file slot is available");
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(1);
  await act(async () => requests[0]?.resolve(result("a")));
  expect(api.read().files.map((item) => item.id)).toStrictEqual(["old", "a"]);
});

it("admits only the first valid single drop candidate and prevents file navigation", async () => {
  await render({ mode: "nullable" });
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      types: ["Files"],
      files: [new File(["x"], "first.pdf"), new File(["x"], "second.pdf")],
    },
  });
  await act(async () => document.querySelector("[data-form-composite]")?.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
  expect(requests.map((item) => item.file.name)).toStrictEqual(["first.pdf"]);
  expect(requests[0]?.signal.aborted).toBe(false);
  expect(document.body.textContent).toContain("second.pdf: no file slot is available");
  expect(api.read().single).toBe(existing);
});

it("gives two native fields independent queues and physical concurrency limits", async () => {
  let read: (() => { first: Attachment[]; second: Attachment[] }) | undefined;
  function Twin() {
    const values: { first: Attachment[]; second: Attachment[] } = { first: [], second: [] };
    const form = useForm({ defaultValues: values });
    const { TenonFormUpload: Upload } = useTenonFormFields(form);
    const upload: TenonFormUploadAdapter<Attachment> = (file, { signal, onProgress }) =>
      new Promise((resolve, reject) =>
        requests.push({
          file,
          signal,
          progress: onProgress,
          resolve,
          reject: () => reject(new Error("Lost")),
          adapter: "shared",
        }),
      );
    useLayoutEffect(() => {
      read = () => form.state.values;
    });
    return (
      <I18nextProvider i18n={i18n}>
        <TenonForm form={form}>
          <Upload name="first" label="First" multiple concurrency={1} upload={upload} />
          <Upload name="second" label="Second" multiple concurrency={1} upload={upload} />
        </TenonForm>
      </I18nextProvider>
    );
  }
  const element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () => root?.render(<Twin />));
  const inputs = [...document.querySelectorAll('input[type="file"]')];
  await act(async () => {
    for (const [index, names] of [
      ["a", "b"],
      ["x", "y"],
    ].entries()) {
      const input = inputs[index];
      if (!input) {
        throw new Error("Missing picker");
      }
      Object.defineProperty(input, "files", { value: names.map((name) => new File(["x"], name)) });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  expect(requests.map((request) => request.file.name)).toStrictEqual(["a", "x"]);
  await act(async () => requests[0]?.resolve(result("a")));
  expect(requests.map((request) => request.file.name)).toStrictEqual(["a", "x", "b"]);
  expect(requests[1]?.signal.aborted).toBe(false);
  expect(read?.()).toStrictEqual({ first: [result("a")], second: [] });
});

it("repairs malformed nonnullable single metadata through an explicit successful replacement", async () => {
  await render({ mode: "required" });
  const malformed = { id: "broken" };
  await act(async () => api.rawRequired(malformed));
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  await act(async () => select([new File(["x"], "replacement.pdf")]));
  expect(api.read().required).toBe(malformed);
  await act(async () => requests[0]?.resolve(result("broken")));
  expect(api.read().required).toBe(malformed);
  await act(async () => select([new File(["x"], "new-replacement.pdf")]));
  await act(async () => requests[1]?.resolve(result("repaired")));
  expect(api.read().required).toStrictEqual(result("repaired"));
  await act(async () => api.submit());
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("appends independent valid results while retaining raw array members, duplicates and structural blocking", async () => {
  await render();
  const malformed = { id: "bad" };
  const raw = [malformed, existing, existing];
  await act(async () => api.raw(raw));
  await act(async () => select([new File(["x"], "fresh.pdf")]));
  const fresh = result("fresh");
  await act(async () => requests[0]?.resolve(fresh));
  expect(api.read().files).toStrictEqual([...raw, fresh]);
  for (const [index, item] of raw.entries()) {
    expect(api.read().files[index]).toBe(item);
  }
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  await act(async () => select([new File(["x"], "same-id.pdf")]));
  await act(async () => requests[1]?.resolve(result("bad")));
  expect(api.read().files).toStrictEqual([...raw, fresh]);
  expect(document.body.textContent).toContain(
    i18n.t("form.upload.rejectDuplicate", { name: "same-id.pdf" }),
  );
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(0);
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
});

it("reports a returned existing ID beside the field without a failed row or submit block", async () => {
  await render();
  await act(async () => select([new File(["x"], "again.pdf")]));
  await act(async () => requests[0]?.resolve(result("old")));
  expect(api.read().files).toStrictEqual([existing]);
  expect(document.querySelectorAll("[data-upload-pending]")).toHaveLength(0);
  expect(document.body.textContent).toContain(
    i18n.t("form.upload.rejectDuplicate", { name: "again.pdf" }),
  );
  await act(async () => api.submit());
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("marks later copies of an external duplicate ID and unblocks once one is removed", async () => {
  await render();
  await act(async () => api.raw([existing, existing]));
  const rows = [...document.querySelectorAll("[data-upload-committed]")];
  expect(rows.map((row) => row.hasAttribute("data-upload-duplicate"))).toStrictEqual([false, true]);
  expect(rows[1]?.textContent).toContain(i18n.t("form.upload.duplicate"));
  expect(document.body.textContent).toContain(i18n.t("form.upload.duplicates"));
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  const remove = rows[1]?.querySelector<HTMLButtonElement>('button[aria-label="Remove old.pdf"]');
  await act(async () => remove?.click());
  expect(api.read().files).toStrictEqual([existing]);
  expect(document.querySelector("[data-upload-duplicate]")).toBeNull();
  await act(async () => api.submit());
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("retains an invalid multiple outer shape, blocks native submit and explains correction before retry", async () => {
  await render();
  await act(async () => api.raw(existing));
  await act(async () => api.submit());
  expect(submitted).not.toHaveBeenCalled();
  await act(async () => select([new File(["x"], "fresh.pdf")]));
  await act(async () => requests[0]?.resolve(result("fresh")));
  expect(api.read().files).toBe(existing);
  expect(document.body.textContent).toContain("Correct the current field value before retrying");
  expect(document.body.textContent).not.toContain("returned invalid or duplicate");
});
