import { useForm } from "@tanstack/react-form";
import { createRef, StrictMode, useEffect } from "react";
import type { SubmitEvent } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonStepsFormHandle, TenonStepsFormSuccess } from "./tenon-steps-form.tsx";

type Model = { name: string; date: Date; uiOnly: boolean };
type Result = { id: number };
type Receipt = (result?: Result) => Promise<boolean>;
const DEFAULTS: Model = { name: "Sam", date: new Date("2026-10-18T00:00:00Z"), uiOnly: true };
const reference = createRef<TenonStepsFormHandle<Result>>();
let screen: RenderResult | undefined;
const testPageUrl = window.location.href;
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
  screen = undefined;
});
afterEach(() => {
  notices.mockReset();
  write.mockReset();
  receipt = undefined;
  observed = undefined;
  lastReset = false;
  // Enter on the description link follows it within the test page.
  window.history.replaceState({}, "", testPageUrl);
});
// Render once, then rerender the same root.
async function mount(props: Parameters<typeof Fixture>[0] = {}) {
  const element = (
    <StrictMode>
      <I18nextProvider i18n={createI18n()}>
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
const name = page.getByRole("textbox", { name: "Name" });
async function review() {
  expect(await handle().next()).toBe(true);
  await expect.element(heading).toHaveTextContent("Review");
}
function nativeForm() {
  const form = document.querySelector("form");
  if (!form) {
    throw new Error("Missing form");
  }
  return form;
}

it("acknowledges the actual immutable model once, keeps result separate and rejects terminal writes", async () => {
  write.mockImplementation(async (acknowledge) => {
    expect(reference.current?.prepareSuccess()).toBeUndefined();
    expect(await acknowledge?.({ id: 4 })).toBe(true);
    expect(await acknowledge?.({ id: 5 })).toBe(false);
  });
  await mount();
  await review();
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(1);
  expect(notices).toHaveBeenCalledTimes(1);
  expect(notices.mock.calls[0]?.[0]).toStrictEqual({ values: DEFAULTS, result: { id: 4 } });
  expect(notices.mock.calls[0]?.[0].values).toBe(observed);
  expect(observed?.date).toBe(DEFAULTS.date);
  expect(read()).not.toHaveProperty("id");
  await expect.element(page.getByRole("button", { name: "Completed", exact: true })).toBeVisible();
  expect(await handle().next()).toBe(false);
  expect(handle().previous()).toBe(false);
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(1);
  expect(handle().reset()).toBe(true);
  await expect.element(heading).toHaveTextContent("Edit");
  expect(read()).toStrictEqual(DEFAULTS);
});

it("keeps native no-ACK resolution and caught failure retryable", async () => {
  write.mockResolvedValueOnce(undefined).mockImplementationOnce(async (acknowledge) => {
    await acknowledge?.();
  });
  await mount();
  await review();
  await handle().submit();
  await expect.element(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Completed" })).not.toBeInTheDocument();
  expect(notices).not.toHaveBeenCalled();
  await handle().submit();
  expect(notices).toHaveBeenCalledWith({ values: DEFAULTS, result: undefined });
  expect(write).toHaveBeenCalledTimes(2);
});

it("returns a native field error written without the receipt to its step and focuses it", async () => {
  write.mockImplementationOnce(() => {
    writeNameError();
  });
  await mount();
  await review();
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Edit");
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect.element(name).toHaveFocus();
  expect(notices).not.toHaveBeenCalled();
});

it("preserves terminal success when notification rejects without repeating persistence", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (acknowledge) => {
    await acknowledge?.({ id: 8 });
  });
  await mount({ successView: true });
  await review();
  await expect(handle().submit()).rejects.toThrow("Notice failed");
  const success = page.getByRole("button", { name: "Sam:8", exact: true });
  await expect.element(success).toBeVisible();
  await handle().submit();
  expect(write).toHaveBeenCalledTimes(1);
  await userEvent.click(success);
  expect(lastReset).toBe(true);
  await expect.element(heading).toHaveTextContent("Edit");
});

it("resolves submit when business catches the notification failure from its receipt", async () => {
  notices.mockRejectedValue(new Error("Notice failed"));
  write.mockImplementation(async (acknowledge) => {
    await acknowledge?.({ id: 8 }).catch(() => false);
  });
  await mount({ successView: true });
  await review();
  await expect(handle().submit()).resolves.toBeUndefined();
  await expect.element(page.getByRole("button", { name: "Sam:8", exact: true })).toBeVisible();
  expect(write).toHaveBeenCalledTimes(1);
});

it("runs a caller submit capture first and lets its cancellation skip the owned submit", async () => {
  const capture = vi
    .fn<(event: SubmitEvent<HTMLFormElement>) => void>()
    .mockImplementationOnce((event) => event.preventDefault());
  await mount({ onSubmitCapture: capture });
  await review();
  // A native submission of the Steps form, as a caller's own submit control sends.
  nativeForm().requestSubmit();
  expect(capture).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
  await expect.element(heading).toHaveTextContent("Review");
  nativeForm().requestSubmit();
  expect(capture).toHaveBeenCalledTimes(2);
  await expect.poll(() => write).toHaveBeenCalledTimes(1);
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
  const pending = handle().submit();
  // Native submit validation runs first, so the write and its notification start a few ticks later.
  await expect.poll(() => finish).toBeTypeOf("function");
  expect(handle().reset()).toBe(false);
  finish?.();
  await pending;
  expect(handle().reset()).toBe(true);
});

it("rejects late/reset/rebound receipts and prevents an old finally unlocking new work", async () => {
  write.mockResolvedValue(undefined);
  await mount();
  await review();
  await handle().submit();
  const retired = receipt;
  expect(handle().reset()).toBe(true);
  await expect.element(heading).toHaveTextContent("Edit");
  expect(await retired?.({ id: 1 })).toBe(false);
  let finishOld: (() => void) | undefined;
  write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishOld = resolve;
      }),
  );
  await review();
  const old = handle().submit();
  await expect.poll(() => finishOld).toBeTypeOf("function");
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
  const current = handle().submit();
  await expect.poll(() => finishNew).toBeTypeOf("function");
  finishOld?.();
  await old;
  expect(await stale?.({ id: 2 })).toBe(false);
  expect(handle().reset()).toBe(false);
  finishNew?.();
  await current;
  expect(handle().reset()).toBe(true);
  expect(notices).not.toHaveBeenCalled();
});

it("keeps idle readonly browsing, disabled guards, first/last returns and raw native bypass", async () => {
  await mount();
  expect(await handle().goTo("review")).toBe(false);
  expect(await handle().goTo("unknown")).toBe(false);
  expect(handle().previous()).toBe(false);
  await handle().submit();
  expect(write).not.toHaveBeenCalled();
  await mount({ readOnly: true });
  expect(await handle().goTo("review")).toBe(true);
  await expect.element(heading).toHaveTextContent("Review");
  await expect.element(page.getByRole("button", { name: "Previous" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  await handle().submit();
  expect(await handle().next()).toBe(false);
  expect(handle().reset()).toBe(true);
  await mount({ disabled: true });
  expect(await handle().next()).toBe(false);
  expect(handle().reset()).toBe(true);
  await nativeSubmit();
  expect(write).toHaveBeenCalledTimes(1);
  expect(receipt).toBeUndefined();
});

it("Enter advances without submitting, Textarea/IME/control consumption remains native", async () => {
  await mount();
  await userEvent.click(name);
  // An input method's Enter confirms its composition, as with Pinyin or Kana: Chromium composes
  // through its input method API and sends the Enter while the text is still composing.
  const session = cdp();
  await userEvent.keyboard("{End}");
  await session.send("Input.imeSetComposition", { text: "x", selectionStart: 1, selectionEnd: 1 });
  await expect.element(name).toHaveValue("Samx");
  const keys: ("rawKeyDown" | "keyUp")[] = ["rawKeyDown", "keyUp"];
  for (const type of keys) {
    await session.send("Input.dispatchKeyEvent", {
      type,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 229,
    });
  }
  await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
  await expect.element(name).toHaveValue("Sam");
  await expect.element(heading).toHaveTextContent("Edit");
  await userEvent.keyboard("{Enter}");
  await expect.element(heading).toHaveTextContent("Review");
  expect(write).not.toHaveBeenCalled();
  setName("");
  await handle().submit();
  await expect.element(heading).toHaveTextContent("Edit");
  expect(write).not.toHaveBeenCalled();
});

it("leaves Enter on a link to the link", async () => {
  await mount();
  const link = page.getByRole("link", { name: "Terms" });
  link.element().focus();
  await expect.element(link).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  // The browser followed the link, so its Enter was not prevented.
  await expect.poll(() => window.location.hash).toBe("#terms");
  await expect.element(heading).toHaveTextContent("Edit");
});
