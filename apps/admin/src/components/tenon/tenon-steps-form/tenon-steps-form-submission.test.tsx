// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, createRef, StrictMode, useEffect } from "react";
import type { SubmitEvent } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle, TenonStepsFormSuccess } from "./tenon-steps-form.tsx";

type Model = { name: string; date: Date; uiOnly: boolean };
type Result = { id: number };
type Receipt = (result?: Result) => Promise<boolean>;
const DEFAULTS: Model = { name: "Sam", date: new Date("2026-10-18T00:00:00Z"), uiOnly: true };
const reference = createRef<TenonStepsFormHandle<Result>>();
let root: ReturnType<typeof createRoot> | undefined;
let setName: (name: string) => void;
let writeNameError: () => void;
let read: () => Model;
let receipt: Receipt | undefined;
let observed: Model | undefined;
let nativeSubmit: () => Promise<void>;
let lastReset = false;
const notices = vi.fn<(context: TenonStepsFormSuccess<Model, Result>) => void | Promise<void>>();
const write = vi.fn<(acknowledge: Receipt | undefined) => void | Promise<void>>();

// The fixture supplies real native business handling; all workflow actions use the public ref.
function Fixture({
  readOnly,
  disabled,
  binding = false,
  successView = false,
  onSubmitCapture,
}: {
  readOnly?: boolean;
  disabled?: boolean;
  binding?: boolean;
  successView?: boolean;
  onSubmitCapture?: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  const first = useForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value }) => {
      observed = value;
      receipt = reference.current?.prepareSuccess();
      await write(receipt);
    },
  });
  const second = useForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value }) => {
      observed = value;
      receipt = reference.current?.prepareSuccess();
      await write(receipt);
    },
  });
  const form = binding ? second : first;
  const { TenonFormInput } = useTenonFormFields(form);
  useEffect(() => {
    setName = (value) => form.setFieldValue("name", value);
    writeNameError = () =>
      form.setFieldMeta("name", (before) => ({
        ...before,
        errorMap: { ...before.errorMap, onServer: "Name taken" },
      }));
    read = () => form.store.get().values;
    nativeSubmit = () => form.handleSubmit();
  }, [form]);
  return (
    <TenonStepsForm
      form={form}
      ref={reference}
      readOnly={readOnly}
      disabled={disabled}
      onSubmitCapture={onSubmitCapture}
      onSuccess={notices}
      renderSuccess={
        successView
          ? ({ values, result, reset }) => (
              <button
                type="button"
                onClick={() => {
                  lastReset = reset();
                }}
              >
                {values.name}:{result?.id}
              </button>
            )
          : undefined
      }
      steps={[
        {
          id: "edit",
          title: "Edit",
          description: <a href="#terms">Terms</a>,
          fields: ["name"],
          render: () => (
            <TenonFormInput
              name="name"
              label="Name"
              validators={{ onSubmit: ({ value }) => (value ? undefined : "Required") }}
            />
          ),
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
  document.body.replaceChildren();
  notices.mockReset();
  write.mockReset();
  receipt = undefined;
  observed = undefined;
  lastReset = false;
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
        <I18nextProvider i18n={createI18n()}>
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
async function review() {
  await act(async () => expect(await handle().next()).toBe(true));
}
function active() {
  return document.querySelector("fieldset:not([hidden])")?.getAttribute("data-step-id");
}

it("acknowledges the actual immutable model once, keeps result separate and rejects terminal writes", async () => {
  write.mockImplementation(async (acknowledge) => {
    expect(reference.current?.prepareSuccess()).toBeUndefined();
    expect(await acknowledge?.({ id: 4 })).toBe(true);
    expect(await acknowledge?.({ id: 5 })).toBe(false);
  });
  await mount();
  await review();
  await act(async () => handle().submit());
  expect(write).toHaveBeenCalledTimes(1);
  expect(notices).toHaveBeenCalledTimes(1);
  expect(notices.mock.calls[0]?.[0]).toStrictEqual({ values: DEFAULTS, result: { id: 4 } });
  expect(notices.mock.calls[0]?.[0].values).toBe(observed);
  expect(observed?.date).toBe(DEFAULTS.date);
  expect(read()).not.toHaveProperty("id");
  expect(document.body.textContent).toContain("Completed");
  await act(async () => {
    expect(await handle().next()).toBe(false);
    expect(handle().previous()).toBe(false);
    await handle().submit();
  });
  expect(write).toHaveBeenCalledTimes(1);
  await act(async () => expect(handle().reset()).toBe(true));
  expect(active()).toBe("edit");
  expect(read()).toStrictEqual(DEFAULTS);
});

it("keeps native no-ACK resolution and caught failure retryable", async () => {
  write.mockResolvedValueOnce(undefined).mockImplementationOnce(async (acknowledge) => {
    await acknowledge?.();
  });
  await mount();
  await review();
  await act(async () => handle().submit());
  expect(document.body.textContent).not.toContain("Completed");
  expect(notices).not.toHaveBeenCalled();
  await act(async () => handle().submit());
  expect(notices).toHaveBeenCalledWith({ values: DEFAULTS, result: undefined });
  expect(write).toHaveBeenCalledTimes(2);
});

it("returns a native field error written without the receipt to its step and focuses it", async () => {
  write.mockImplementationOnce(() => {
    writeNameError();
  });
  await mount();
  await review();
  await act(async () => handle().submit());
  const name = document.querySelector('input[name="name"]');
  expect(active()).toBe("edit");
  expect(name?.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(name);
  expect(notices).not.toHaveBeenCalled();
});

it("preserves terminal success when notification rejects without repeating persistence", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (acknowledge) => {
    await acknowledge?.({ id: 8 });
  });
  await mount({ successView: true });
  await review();
  await act(async () => expect(handle().submit()).rejects.toThrow("Notice failed"));
  expect(document.body.textContent).toContain("Sam:8");
  await act(async () => handle().submit());
  expect(write).toHaveBeenCalledTimes(1);
  await act(async () => document.querySelector<HTMLButtonElement>("button")?.click());
  expect(lastReset).toBe(true);
  expect(active()).toBe("edit");
});

it("resolves submit when business catches the notification failure from its receipt", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (acknowledge) => {
    await acknowledge?.({ id: 8 }).catch(() => false);
  });
  await mount({ successView: true });
  await review();
  await act(async () => expect(handle().submit()).resolves.toBeUndefined());
  expect(document.body.textContent).toContain("Sam:8");
  expect(write).toHaveBeenCalledTimes(1);
});

it("runs a caller submit capture first and lets its cancellation skip the owned submit", async () => {
  const capture = vi
    .fn<(event: SubmitEvent<HTMLFormElement>) => void>()
    .mockImplementationOnce((event) => event.preventDefault());
  await mount({ onSubmitCapture: capture });
  await review();
  const submit = () =>
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await act(async () => submit());
  expect(capture).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
  expect(active()).toBe("review");
  await act(async () => submit());
  expect(capture).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenCalledTimes(1);
});

it("locks Reset through a notification even when business does not await its receipt", async () => {
  let finish: (() => void) | undefined;
  notices.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  write.mockImplementation((acknowledge) => {
    void acknowledge?.({ id: 3 });
  });
  await mount();
  await review();
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = handle().submit();
  });
  // Native submit validation runs first, so the write and its notification start a few ticks later.
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(finish).toBeTypeOf("function");
  });
  await act(async () => expect(handle().reset()).toBe(false));
  await act(async () => {
    finish?.();
    await pending;
  });
  await act(async () => expect(handle().reset()).toBe(true));
});

it("rejects late/reset/rebound receipts and prevents an old finally unlocking new work", async () => {
  write.mockResolvedValue(undefined);
  await mount();
  await review();
  await act(async () => handle().submit());
  const retired = receipt;
  await act(async () => handle().reset());
  await act(async () => expect(await retired?.({ id: 1 })).toBe(false));
  let finishOld: (() => void) | undefined;
  write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishOld = resolve;
      }),
  );
  await review();
  let old: Promise<void> | undefined;
  await act(async () => {
    old = handle().submit();
  });
  const stale = receipt;
  await mount({ binding: true });
  await review();
  let finishNew: (() => void) | undefined;
  write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishNew = resolve;
      }),
  );
  let current: Promise<void> | undefined;
  await act(async () => {
    current = handle().submit();
  });
  await act(async () => {
    finishOld?.();
    await old;
    expect(await stale?.({ id: 2 })).toBe(false);
  });
  expect(handle().reset()).toBe(false);
  await act(async () => {
    finishNew?.();
    await current;
  });
  expect(handle().reset()).toBe(true);
  expect(notices).not.toHaveBeenCalled();
});

it("keeps idle readonly browsing, disabled guards, first/last returns and raw native bypass", async () => {
  await mount();
  await act(async () => {
    expect(await handle().goTo("review")).toBe(false);
    expect(await handle().goTo("unknown")).toBe(false);
    expect(handle().previous()).toBe(false);
    await handle().submit();
  });
  expect(write).not.toHaveBeenCalled();
  await mount({ readOnly: true });
  await act(async () => expect(await handle().goTo("review")).toBe(true));
  expect(
    [...document.querySelectorAll("button")].some((button) => button.textContent === "Submit"),
  ).toBe(false);
  await act(async () => {
    await handle().submit();
    expect(await handle().next()).toBe(false);
    expect(handle().reset()).toBe(true);
  });
  await mount({ disabled: true });
  await act(async () => {
    expect(await handle().next()).toBe(false);
    expect(handle().reset()).toBe(true);
  });
  await act(async () => nativeSubmit());
  expect(write).toHaveBeenCalledTimes(1);
  expect(receipt).toBeUndefined();
});

it("Enter advances without submitting, Textarea/IME/control consumption remains native", async () => {
  await mount();
  const input = document.querySelector<HTMLInputElement>('input[name="name"]');
  if (!input) {
    throw new Error("Missing Name");
  }
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(active()).toBe("edit");
  await act(async () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  expect(active()).toBe("review");
  expect(write).not.toHaveBeenCalled();
  await act(async () => setName(""));
  await act(async () => handle().submit());
  expect(active()).toBe("edit");
  expect(write).not.toHaveBeenCalled();
});

it("leaves Enter on a link to the link", async () => {
  await mount();
  const link = document.querySelector<HTMLAnchorElement>('a[href="#terms"]');
  if (!link) {
    throw new Error("Missing link");
  }
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => link.dispatchEvent(enter));
  expect(enter.defaultPrevented).toBe(false);
  expect(active()).toBe("edit");
});
