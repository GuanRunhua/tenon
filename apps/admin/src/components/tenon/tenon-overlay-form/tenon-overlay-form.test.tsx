// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, StrictMode, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TenonFormUploadAttachment } from "#/components/tenon/tenon-form/types/tenon-form-upload.types.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { TenonOverlayInteractionContext } from "./hooks/use-tenon-overlay-interaction.ts";
import type {
  TenonOverlayCloseReason,
  TenonOverlayFormActions,
  TenonOverlayInteraction,
} from "./types/tenon-overlay-form.types.ts";

type Model = { name: string; amount: number | null; accepted: boolean; city: string; note: string };
type Respond = (submission: { value: Model; reset: () => void }) => unknown;
const DEFAULTS: Model = { name: "Sam", amount: 5, accepted: false, city: "syd", note: "" };
const UNCONFIRMED =
  "This change may already be saved. Close this dialog and check the list before saving again.";

const endings = vi.fn<(reason: TenonOverlayCloseReason) => void>();
const exits = vi.fn<() => void>();
const respond = vi.fn<Respond>();
const saveInventory = vi.fn<() => unknown>();
const portalSubmit = vi.fn<() => void>();
const portalReset = vi.fn<() => void>();
const businessResets = vi.fn<(result: boolean) => void>();
const businessCloses = vi.fn<(result: boolean) => void>();
let native: {
  read: () => Model;
  attempts: () => number;
  setName: (name: string) => void;
};
let readInventory: () => Inventory;
// Actions a business kept from the editing step, which outlive the form they submitted.
let heldActions: Pick<TenonOverlayFormActions<Model>, "submitAction" | "resetAction"> | undefined;
let root: ReturnType<typeof createRoot> | undefined;
// A validator that throws until a test repairs it.
let isValidatorBroken = false;

// Stands in for the route-level opener: one interaction whose accepted ending closes the overlay.
function Interaction({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open,
      acceptClose: (reason) => {
        endings(reason);
        setOpen(false);
      },
      exitComplete: () => exits(),
      isRetired: () => false,
    }),
    [open],
  );
  return (
    <TenonOverlayInteractionContext.Provider value={interaction}>
      {children}
    </TenonOverlayInteractionContext.Provider>
  );
}

// A caller's portalled form inside the overlay owns its own submit and reset.
function PortalForm() {
  return createPortal(
    <form
      data-portal=""
      onSubmit={(event) => {
        event.preventDefault();
        portalSubmit();
      }}
      onReset={() => portalReset()}
    >
      <input name="portal" />
    </form>,
    document.body,
  );
}

type EditorProps = {
  readOnly?: boolean;
  disabled?: boolean;
  showReset?: boolean;
  submitDisabled?: boolean;
  submitTone?: ComponentProps<typeof TenonDialogForm>["submitTone"];
  unconfirmedFeedback?: ComponentProps<typeof TenonDialogForm>["unconfirmedFeedback"];
  isNameRequired?: boolean;
  hasBusinessActions?: boolean;
  hasPortal?: boolean;
  discardTitle?: string;
};

// A business wrapper: fields and an awaited save; every outcome comes from `respond`.
function Editor({
  readOnly,
  disabled,
  showReset,
  submitDisabled,
  submitTone,
  unconfirmedFeedback,
  isNameRequired = false,
  hasBusinessActions = false,
  hasPortal = false,
  discardTitle,
}: EditorProps) {
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "name" },
    onSubmit: ({ value, formApi }) => respond({ value, reset: () => formApi.reset() }),
  });
  useEffect(() => {
    native = {
      read: () => form.store.get().values,
      attempts: () => form.store.get().submissionAttempts,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput, TenonFormNumberInput, TenonFormCheckbox, TenonFormSelect } =
    useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title="Edit item"
      description="Change the item."
      readOnly={readOnly}
      disabled={disabled}
      showReset={showReset}
      submitDisabled={submitDisabled}
      submitTone={submitTone}
      unconfirmedFeedback={unconfirmedFeedback}
      discardTitle={discardTitle}
      renderActions={
        hasBusinessActions
          ? ({ cancel, submit, reset, submitAction, resetAction, requestClose, pending }) => (
              <>
                {reset}
                <button type="button" onClick={() => void submitAction()}>
                  Business submit
                </button>
                <button type="button" onClick={() => businessResets(resetAction())}>
                  Business reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void requestClose().then(businessCloses);
                    void requestClose().then(businessCloses);
                  }}
                >
                  Close twice
                </button>
                <output data-pending="">{String(pending)}</output>
                {cancel}
                {submit}
              </>
            )
          : undefined
      }
    >
      <TenonFormInput
        name="name"
        label="Name"
        validators={{
          onSubmit: ({ value }) => {
            if (isValidatorBroken) {
              throw new Error("Validator failed");
            }
            return isNameRequired && !value ? "Name required" : undefined;
          },
        }}
      />
      <TenonFormNumberInput name="amount" label="Amount" />
      <TenonFormCheckbox name="accepted" label="Accepted" />
      <TenonFormSelect
        name="city"
        label="City"
        options={[
          { value: "syd", label: "Sydney" },
          { value: "mel", label: "Melbourne" },
        ]}
      />
      {hasPortal && <PortalForm />}
    </TenonDialogForm>
  );
}

// A whole-form readOnly viewer may be created without onSubmit.
function Viewer({ readOnly = true }: { readOnly?: boolean }) {
  const form = useTenonDialogForm({ defaultValues: DEFAULTS });
  const { TenonFormInput } = useTenonFormFields(form);
  return readOnly ? (
    <TenonDialogForm form={form} title="View item" readOnly>
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  ) : (
    // @ts-expect-error N1 a form created without onSubmit is only accepted readOnly
    <TenonDialogForm form={form} title="View item">
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}

// A previously failed row: one field-level validator and one form-level schema issue on a hidden
// field.
function RevealEditor({ revealErrorsOnOpen }: { revealErrorsOnOpen: boolean }) {
  const form = useTenonDialogForm({
    defaultValues: { ...DEFAULTS, name: "", note: "" },
    validators: {
      onSubmit: z.object({
        name: z.string(),
        amount: z.number().nullable(),
        accepted: z.boolean(),
        city: z.string(),
        note: z.string().min(1),
      }),
    },
    onSubmit: ({ value, formApi }) => respond({ value, reset: () => formApi.reset() }),
  });
  useEffect(() => {
    native = {
      read: () => form.store.get().values,
      attempts: () => form.store.get().submissionAttempts,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit row" revealErrorsOnOpen={revealErrorsOnOpen}>
      <TenonFormInput
        name="name"
        label="Name"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Name required") }}
      />
      <TenonFormInput name="note" label="Note" hidden />
    </TenonDialogForm>
  );
}

// A password member under the overlay's pending lock.
function PasswordEditor() {
  const form = useTenonDialogForm({
    defaultValues: { password: "Secret" },
    onSubmit: () => respond({ value: DEFAULTS, reset: () => undefined }),
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Change password">
      <TenonFormInput name="password" label="Password" type="password" />
    </TenonDialogForm>
  );
}

// A result step: the awaited save sets its state and keeps the overlay open, as credentials do.
function ResultEditor({
  renderResult = (name) => <p data-result="">Saved {name}</p>,
  absentResult,
  cancelLabel,
  hasBusinessActions = false,
}: {
  renderResult?: (name: string) => ReactNode;
  absentResult?: null | false;
  cancelLabel?: string;
  hasBusinessActions?: boolean;
}) {
  const [issued, setIssued] = useState<string>();
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value }) => {
      setIssued(value.name);
      await respond({ value, reset: () => form.reset() });
      return false;
    },
  });
  useEffect(() => {
    native = {
      read: () => form.store.get().values,
      attempts: () => form.store.get().submissionAttempts,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title={issued ? "Saved item" : "Edit item"}
      cancelLabel={cancelLabel}
      showReset
      resultContent={issued ? renderResult(issued) : absentResult}
      renderActions={
        hasBusinessActions
          ? ({ cancel, submit, submitAction, resetAction }) => (
              <>
                <button
                  type="button"
                  onClick={() => {
                    heldActions = { submitAction, resetAction };
                  }}
                >
                  Business action
                </button>
                {cancel}
                {submit}
              </>
            )
          : undefined
      }
    >
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}
// A result child that focuses its own action on mount, as a credential slip does.
function FocusedResult() {
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    action.current?.focus();
  }, []);
  return (
    <button ref={action} type="button">
      Copy result
    </button>
  );
}

// Two forms in one wrapper: the overlay must keep the one its interaction opened with.
function SwitchingEditor({ isSecond }: { isSecond: boolean }) {
  const first = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => false });
  const second = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => false });
  return (
    <TenonDialogForm form={isSecond ? second : first} title="Edit item">
      {null}
    </TenonDialogForm>
  );
}

// Controls that derive their own disabled state from the workflow lock.
type Inventory = { region: string | null; files: TenonFormUploadAttachment[]; tags: string[] };
const INVENTORY: Inventory = { region: null, files: [], tags: ["new"] };
function InventoryEditor() {
  const form = useTenonDialogForm({ defaultValues: INVENTORY, onSubmit: () => saveInventory() });
  useEffect(() => {
    readInventory = () => form.store.get().values;
  }, [form]);
  const { TenonFormCascader, TenonFormUpload, TenonFormCheckboxGroup } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit stock">
      <TenonFormCascader
        name="region"
        label="Region"
        allowClear
        options={[{ value: "nsw", label: "NSW", children: [{ value: "syd", label: "Sydney" }] }]}
      />
      <TenonFormUpload
        name="files"
        label="Files"
        multiple
        upload={async () => ({ id: "file", originalName: "file.png", url: "/file.png" })}
      />
      <TenonFormCheckboxGroup
        name="tags"
        label="Tags"
        allowClear
        options={[
          { value: "new", label: "New" },
          { value: "sale", label: "Sale" },
        ]}
      />
    </TenonDialogForm>
  );
}

// A business wrapper that confirms inside onSubmit, after validation, with a prompt rendered among
// its fields.
function ConfirmingEditor() {
  const [question, setQuestion] = useState<{ answer: (isConfirmed: boolean) => void }>();
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value, formApi }) => {
      const isConfirmed = await new Promise<boolean>((answer) => setQuestion({ answer }));
      setQuestion(undefined);
      return isConfirmed ? respond({ value, reset: () => formApi.reset() }) : false;
    },
  });
  useEffect(() => {
    native = {
      read: () => form.store.get().values,
      attempts: () => form.store.get().submissionAttempts,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title="Edit item">
      <TenonFormInput name="name" label="Name" />
      <AlertDialog
        open={question !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            question?.answer(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save this item?</AlertDialogTitle>
            <AlertDialogDescription>The list shows the change at once.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={() => question?.answer(true)}>
              Confirm save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TenonDialogForm>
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
  await act(async () => root?.unmount());
  root = undefined;
  isValidatorBroken = false;
  document.body.replaceChildren();
  for (const mock of [
    endings,
    exits,
    respond,
    saveInventory,
    portalSubmit,
    portalReset,
    businessResets,
    businessCloses,
  ]) {
    mock.mockReset();
  }
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode, { withInteraction = true, isStrict = true } = {}) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={cache}>
        {withInteraction ? <Interaction>{element}</Interaction> : element}
      </QueryClientProvider>
    </I18nextProvider>
  );
  await act(async () => root?.render(isStrict ? <StrictMode>{tree}</StrictMode> : tree));
}
function button(label: string) {
  const target = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
function overlayForm() {
  const element = document.querySelector<HTMLFormElement>("[role=dialog] form");
  if (!element) {
    throw new Error("Missing overlay form");
  }
  return element;
}
function message() {
  return document.querySelector<HTMLElement>('[data-slot="overlay-form-message"]');
}
// The shown message's own box, which takes focus.
function messageBox() {
  return message()?.querySelector("p") ?? null;
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    element.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(label: string) {
  await act(async () => button(label).click());
}
// Implicit submission (Enter in a field) dispatches the form's submit event.
async function submitForm() {
  await act(async () => {
    overlayForm().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
async function escape(target: Element = overlayForm()) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}
function isOpen() {
  return document.querySelector("[role=dialog]") !== null;
}

it("closes a completed submission without a discard prompt, after the edit", async () => {
  await mount(<Editor />);
  await type(input("name"), "Changed");
  await click("Save");
  expect(respond).toHaveBeenCalledOnce();
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Changed");
  expect(endings.mock.calls).toStrictEqual([["completed"]]);
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(isOpen()).toBe(false));
  await vi.waitFor(() => expect(exits).toHaveBeenCalledOnce());
});

it("adds no message box above the fields until a message shows", async () => {
  await mount(<Editor />);
  expect(message()).toBeNull();
  // Only the Form's own empty summary region precedes the fields.
  const fields = overlayForm().querySelector('[data-slot="overlay-form-fields"]');
  expect(fields?.previousElementSibling?.getAttribute("data-slot")).toBe("form-summary");
  expect(fields?.previousElementSibling?.textContent).toBe("");
});

it("keeps the overlay open when onSubmit returns false and releases the lock", async () => {
  respond.mockResolvedValue(false);
  await mount(<Editor />);
  await click("Save");
  expect(respond).toHaveBeenCalledOnce();
  expect(endings).not.toHaveBeenCalled();
  expect(isOpen()).toBe(true);
  expect(button("Save").getAttribute("aria-busy")).toBe("false");
  await click("Save");
  expect(respond).toHaveBeenCalledTimes(2);
});

it("keeps a captured server failure open on its field and focuses it", async () => {
  respond.mockRejectedValue(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await mount(<Editor />);
  await click("Save");
  expect(endings).not.toHaveBeenCalled();
  expect(input("name").getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).toContain("This email address is already in use.");
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name")));
  expect(message()).toBeNull();
});

it("shows an escaped exception once inline, focuses it and clears it at the next attempt", async () => {
  isValidatorBroken = true;
  await mount(<Editor />);
  await click("Save");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  expect(message()?.textContent).toBe("Something went wrong. Please try again.");
  expect(document.querySelectorAll('[aria-live="polite"] p')).toHaveLength(1);
  // The message box itself takes focus, so its ring hugs the message.
  await vi.waitFor(() => expect(document.activeElement).toBe(messageBox()));
  expect(messageBox()?.tabIndex).toBe(-1);
  expect(input("name").getAttribute("aria-invalid")).toBe("false");
  expect(button("Save").getAttribute("aria-disabled")).not.toBe("true");
  isValidatorBroken = false;
  respond.mockResolvedValue(false);
  await click("Save");
  expect(respond).toHaveBeenCalledOnce();
  expect(message()).toBeNull();
});

it("warns about an unconfirmed write, focuses the warning and keeps Save available", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("network"));
  await mount(<Editor />);
  await click("Save");
  expect(endings).not.toHaveBeenCalled();
  // Exact text: without a wrapper's feedback the fixed copy gains no reference line or recovery.
  expect(message()?.textContent).toBe(UNCONFIRMED);
  expect(message()?.querySelector("svg.text-warning")).not.toBeNull();
  // The summary's refresh copy asks for something the overlay cannot offer.
  expect(document.body.textContent).not.toContain("Refresh to check");
  expect(document.body.textContent).not.toContain("Please review the form errors.");
  expect(message()?.querySelector("button")).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(messageBox()));
  expect(messageBox()?.textContent).toBe(UNCONFIRMED);
  expect(button("Save").getAttribute("aria-disabled")).not.toBe("true");
  await click("Save");
  expect(respond).toHaveBeenCalledTimes(2);
});

it("shows a wrapper's unconfirmed message and recovery in the same warning, with the same focus", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("network"));
  const recover = vi.fn<() => void>();
  await mount(
    <Editor
      unconfirmedFeedback={{
        message: "Reload, then check Recent activity.",
        recovery: (
          <button type="button" onClick={recover}>
            Reload now
          </button>
        ),
      }}
    />,
  );
  await click("Save");
  expect(endings).not.toHaveBeenCalled();
  expect(message()?.textContent).toBe("Reload, then check Recent activity.Reload now");
  expect(message()?.querySelector("svg.text-warning")).not.toBeNull();
  expect(document.body.textContent).not.toContain(UNCONFIRMED);
  expect(document.body.textContent).not.toContain("Please review the form errors.");
  await vi.waitFor(() => expect(document.activeElement).toBe(messageBox()));
  await click("Reload now");
  expect(recover).toHaveBeenCalledOnce();
  // The lock stays the wrapper's own choice, through submitDisabled.
  expect(button("Save").getAttribute("aria-disabled")).not.toBe("true");
});

it("adds no recovery action to a wrapper's unconfirmed message that has none", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("network"));
  await mount(<Editor unconfirmedFeedback={{ message: "Check the activity first." }} />);
  await click("Save");
  expect(message()?.textContent).toBe("Check the activity first.");
  expect(message()?.querySelector("button")).toBeNull();
});

it("passes submitTone to the owned submit button and keeps its busy state", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await mount(<Editor submitTone="destructive" />);
  expect(button("Save").className).toContain("bg-destructive/10");
  expect(button("Save").className).not.toContain("bg-primary");
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(button("Save").querySelector("span.invisible")?.textContent).toBe("Save");
  expect(button("Save").querySelector("svg.animate-spin")).not.toBeNull();
  await act(async () => save.resolve(false));
  await act(async () => root?.unmount());
  root = undefined;
  await mount(<Editor />);
  expect(button("Save").className).toContain("bg-primary");
  expect(button("Save").className).not.toContain("bg-destructive/10");
});

it("replaces the form with resultContent, resets the native values and leaves one Done action", async () => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor />);
  await type(input("name"), "Credential");
  await click("Save");
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Credential");
  const result = document.querySelector<HTMLElement>('[data-slot="overlay-form-result"]');
  expect(result?.textContent).toBe("Saved Credential");
  expect(result?.tabIndex).toBe(-1);
  expect(result?.className).toContain("grid gap-5");
  // The body keeps it; the form and its fields are gone.
  expect(result?.parentElement?.getAttribute("data-slot")).toBe("dialog-body");
  expect(document.querySelector("[role=dialog] form")).toBeNull();
  expect(document.querySelector("input")).toBeNull();
  expect(document.querySelector("[role=dialog]")?.textContent).toContain("Saved item");
  // Credentials leave the native store, and the save never counts as a completed close.
  expect(native.read()).toStrictEqual(DEFAULTS);
  expect(endings).not.toHaveBeenCalled();
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect(footer?.querySelectorAll("button")).toHaveLength(1);
  expect(button("Done").getAttribute("type")).toBe("button");
  expect(button("Done").className).toContain("border-border");
  // The corner close stays beside it.
  expect(document.querySelector('[role=dialog] > button[aria-label="Close"]')).not.toBeNull();
  // The native reset runs once, so a later business write stays.
  await act(async () => native.setName("Later"));
  await mount(<ResultEditor />);
  expect(document.querySelector('[data-slot="overlay-form-result"]')).not.toBeNull();
  expect(native.read().name).toBe("Later");
});

it("uses cancelLabel for the Done action and leaves renderActions out of a result step", async () => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor hasBusinessActions cancelLabel="Finish" />);
  expect(button("Business action")).toBeDefined();
  await click("Save");
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Finish",
  ]);
});

it("refuses a held submit and Reset once the result replaced the form", async () => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor hasBusinessActions />);
  await click("Business action");
  await type(input("name"), "Credential");
  await click("Save");
  expect(document.querySelector('[data-slot="overlay-form-result"]')).not.toBeNull();
  await act(async () => native.setName("Later"));
  const attempts = native.attempts();
  await act(async () => heldActions?.submitAction());
  expect(respond).toHaveBeenCalledOnce();
  expect(native.attempts()).toBe(attempts);
  expect(heldActions?.resetAction()).toBe(false);
  expect(native.read().name).toBe("Later");
});

it.each([
  ["Done", () => click("Done")],
  ["the close button", () => click("Close")],
  [
    "Escape",
    () => escape(document.querySelector('[data-slot="overlay-form-result"]') ?? overlayForm()),
  ],
])("closes a result step through %s without a discard prompt", async (_name, close) => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor />);
  await type(input("name"), "Credential");
  await click("Save");
  // Even a value written after the reset never prompts in the result step.
  await act(async () => native.setName("Later"));
  await close();
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
  await vi.waitFor(() => expect(isOpen()).toBe(false));
  expect(document.body.textContent).not.toContain("Saved Credential");
});

it("refuses a result close while its save is still pending", async () => {
  const save = Promise.withResolvers<void>();
  respond.mockReturnValue(save.promise);
  await mount(<ResultEditor />);
  await click("Save");
  expect(document.querySelector('[data-slot="overlay-form-result"]')).not.toBeNull();
  expect(button("Done").disabled).toBe(true);
  expect(button("Close").disabled).toBe(true);
  await escape(document.querySelector('[data-slot="overlay-form-result"]') ?? overlayForm());
  expect(endings).not.toHaveBeenCalled();
  expect(isOpen()).toBe(true);
  await act(async () => save.resolve());
  expect(button("Done").disabled).toBe(false);
  await click("Done");
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("keeps the result step after a later failure and still closes without a prompt", async () => {
  respond.mockRejectedValue(new Error("Completion failed"));
  await mount(<ResultEditor />);
  await type(input("name"), "Credential");
  await click("Save");
  expect(respond).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Saved Credential");
  expect(document.querySelector("input")).toBeNull();
  await click("Done");
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

// StrictMode replays a new child's effect after the shell's, which would hide this order.
it("lets a result child's own mount focus win", async () => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor renderResult={() => <FocusedResult />} />, { isStrict: false });
  await act(async () => button("Save").focus());
  await click("Save");
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Copy result")));
});

it("moves focus to the result wrapper when focus was lost with the form", async () => {
  respond.mockResolvedValue(undefined);
  await mount(<ResultEditor />);
  await act(async () => button("Save").focus());
  await click("Save");
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(
      document.querySelector('[data-slot="overlay-form-result"]'),
    ),
  );
});

it("moves focus to the result wrapper when focus sits outside the popup", async () => {
  const save = Promise.withResolvers<void>();
  respond.mockReturnValue(save.promise);
  const outside = document.createElement("button");
  document.body.append(outside);
  await mount(<ResultEditor />);
  await act(async () => button("Save").focus());
  // The save holds the state update back, so focus can leave before the result commits.
  await act(async () => {
    button("Save").click();
    outside.focus();
  });
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(
      document.querySelector('[data-slot="overlay-form-result"]'),
    ),
  );
  await act(async () => save.resolve());
});

it.each([[undefined], [null], [false as const]])(
  "treats resultContent %s as absent",
  async (absentResult) => {
    await mount(<ResultEditor absentResult={absentResult} />);
    expect(document.querySelector('[data-slot="overlay-form-result"]')).toBeNull();
    expect(input("name").value).toBe("Sam");
    await type(input("name"), "Kept");
    expect(native.read().name).toBe("Kept");
    expect(button("Save").getAttribute("type")).toBe("submit");
    expect(button("Cancel")).toBeDefined();
    expect(button("Reset")).toBeDefined();
    await click("Cancel");
    expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  },
);

it("stops draft- and validation-blocked attempts before business code and keeps them open", async () => {
  await mount(<Editor isNameRequired />);
  await type(input("amount"), "-");
  await click("Save");
  expect(respond).not.toHaveBeenCalled();
  expect(native.attempts()).toBe(0);
  await vi.waitFor(() => expect(document.activeElement).toBe(input("amount")));
  await type(input("amount"), "6");
  await type(input("name"), "");
  await act(async () => input("amount").focus());
  await click("Save");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  expect(button("Save").getAttribute("aria-busy")).toBe("false");
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name")));
});

it("reads the outcome of its own attempt after a native reset inside onSubmit", async () => {
  respond.mockImplementationOnce(({ reset }) => {
    reset();
    return false;
  });
  await mount(<Editor />);
  await type(input("name"), "First");
  await click("Save");
  expect(isOpen()).toBe(true);
  expect(native.read().name).toBe("Sam");
  expect(native.attempts()).toBe(0);
  respond.mockImplementationOnce(({ reset }) => reset());
  await type(input("name"), "Second");
  await click("Save");
  expect(respond.mock.calls.map(([{ value }]) => value.name)).toStrictEqual(["First", "Second"]);
  expect(endings.mock.calls).toStrictEqual([["completed"]]);
});

it("enters an owned submit once, while a portalled descendant form keeps its own events", async () => {
  respond.mockResolvedValue(false);
  await mount(<Editor hasPortal />);
  await submitForm();
  expect(respond).toHaveBeenCalledOnce();
  const portal = document.querySelector<HTMLFormElement>("[data-portal]");
  await act(async () => {
    portal?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    portal?.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
  });
  expect(portalSubmit).toHaveBeenCalledOnce();
  expect(portalReset).toHaveBeenCalledOnce();
  expect(respond).toHaveBeenCalledOnce();
  expect(native.read()).toStrictEqual(DEFAULTS);
  expect(endings).not.toHaveBeenCalled();
});

it("refuses a readOnly overlay's submission and Reset and shows Close only", async () => {
  await mount(<Viewer />);
  const actions = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(actions?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Close",
  ]);
  expect(document.querySelector('input[name="name"]')).toBeNull();
  await submitForm();
  await act(async () => {
    overlayForm().dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
  });
  expect(isOpen()).toBe(true);
  await click("Close");
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
  await act(async () => root?.unmount());
  root = undefined;
  await mount(<Editor readOnly hasBusinessActions />);
  await submitForm();
  await click("Business reset");
  expect(respond).not.toHaveBeenCalled();
  expect(businessResets).toHaveBeenCalledWith(false);
});

it("lets a disabled overlay close but never submit or Reset", async () => {
  await mount(<Editor disabled showReset />);
  expect(input("name").disabled).toBe(true);
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  expect(button("Reset").disabled).toBe(true);
  await click("Save");
  await submitForm();
  expect(respond).not.toHaveBeenCalled();
  await click("Cancel");
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("honors business submit eligibility for the button and every owned entry", async () => {
  await mount(<Editor submitDisabled hasBusinessActions />);
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  await submitForm();
  await click("Business submit");
  expect(respond).not.toHaveBeenCalled();
});

it.each([
  [
    "without the opener's interaction",
    () => mount(<Editor />, { withInteraction: false }),
    "Tenon overlay forms render only inside the interaction that opened them",
  ],
  [
    "with a form created without onSubmit but not readOnly",
    () => mount(<Viewer readOnly={false} />),
    "TenonDialogForm without onSubmit requires readOnly",
  ],
])("fails as a configuration error %s", async (_case, render, error) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(render()).rejects.toThrow(error);
  expect(isOpen()).toBe(false);
});

it("reveals field and form-level errors on open without counting a submission", async () => {
  await mount(<RevealEditor revealErrorsOnOpen={false} />);
  expect(input("name").getAttribute("aria-invalid")).toBe("false");
  expect(document.body.textContent).not.toContain("Please review the form errors.");
  await act(async () => root?.unmount());
  root = undefined;
  await mount(<RevealEditor revealErrorsOnOpen />);
  await vi.waitFor(() => expect(input("name").getAttribute("aria-invalid")).toBe("true"));
  expect(document.body.textContent).toContain("Name required");
  // The hidden field's form-level schema issue is listed in the summary.
  const summary = document.querySelector('[data-slot="form-summary"]');
  expect(summary?.textContent).toContain("Note");
  expect(native.attempts()).toBe(0);
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name")));
  expect(respond).not.toHaveBeenCalled();
});

it("closes clean and edit-and-revert overlays at once and prompts for a local draft alone", async () => {
  await mount(<Editor />);
  await click("Cancel");
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
  await act(async () => root?.unmount());
  root = undefined;
  endings.mockReset();
  await mount(<Editor />);
  await type(input("name"), "Changed");
  await type(input("name"), "Sam");
  await click("Close");
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
  await act(async () => root?.unmount());
  root = undefined;
  endings.mockReset();
  await mount(<Editor />);
  await type(input("amount"), "-");
  expect(native.read().amount).toBe(5);
  await click("Cancel");
  expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  expect(endings).not.toHaveBeenCalled();
});

it("shares one discard decision across close requests and returns focus on Keep editing", async () => {
  await mount(<Editor hasBusinessActions discardTitle="Discard changes to this item?" />);
  await type(input("name"), "Changed");
  await escape(input("name"));
  expect(document.querySelector("[role=alertdialog]")?.textContent).toContain(
    "Discard changes to this item?",
  );
  // Nested in the overlay, the prompt still draws its own backdrop over it.
  expect(document.querySelector('[data-slot="alert-dialog-overlay"]')).not.toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Keep editing")));
  await click("Close twice");
  await click("Cancel");
  expect(document.querySelectorAll("[role=alertdialog]")).toHaveLength(1);
  // A pending discard decision refuses submission and Reset.
  await click("Business submit");
  await click("Business reset");
  expect(respond).not.toHaveBeenCalled();
  expect(businessResets).toHaveBeenCalledWith(false);
  await click("Keep editing");
  expect(businessCloses.mock.calls).toStrictEqual([[false], [false]]);
  expect(endings).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(document.querySelector("[role=alertdialog]")).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name")));
  await click("Close twice");
  await click("Discard");
  expect(businessCloses.mock.calls.slice(2)).toStrictEqual([[true], [true]]);
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("resets to the opening values and clears a draft at equal values without closing", async () => {
  await mount(<Editor showReset />);
  await type(input("amount"), "-");
  await type(input("name"), "Changed");
  await click("Reset");
  expect(native.read()).toStrictEqual(DEFAULTS);
  expect(input("amount").value).toBe("5");
  expect(input("name").value).toBe("Sam");
  await type(input("amount"), "-");
  expect(native.read()).toStrictEqual(DEFAULTS);
  await click("Reset");
  expect(input("amount").value).toBe("5");
  // A server issue at the opening values clears too: only the semantic Reset retires it.
  respond.mockRejectedValueOnce(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await click("Save");
  expect(input("name").getAttribute("aria-invalid")).toBe("true");
  await click("Reset");
  expect(input("name").getAttribute("aria-invalid")).toBe("false");
  expect(document.body.textContent).not.toContain("This email address is already in use.");
  expect(isOpen()).toBe(true);
  expect(endings).not.toHaveBeenCalled();
  expect(respond).toHaveBeenCalledOnce();
});

it("locks pending edits, popups, resubmission, Reset and close while values stay readable", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await mount(<Editor hasBusinessActions hasPortal />);
  const name = input("name");
  await act(async () => name.focus());
  await submitForm();
  expect(respond).toHaveBeenCalledOnce();
  expect(document.querySelector("output[data-pending]")?.textContent).toBe("true");
  // Values stay readable and focus stays put; the primary keeps its label under the indicator.
  expect(name.disabled).toBe(false);
  expect(document.activeElement).toBe(name);
  // Text controls turn natively read-only, so an IME composition cannot write either; the held
  // field keeps its colours, and the busy cursor reaches every control and label.
  expect(name.readOnly).toBe(true);
  expect(input("amount").readOnly).toBe(true);
  expect(name.closest("[data-form-field]")?.hasAttribute("data-form-held")).toBe(true);
  const fields = overlayForm().querySelector('[data-slot="overlay-form-fields"]');
  expect(fields?.hasAttribute("data-locked")).toBe(true);
  expect(fields?.className).toContain("data-locked:**:cursor-progress");
  const primary = button("Save");
  expect(primary.getAttribute("aria-busy")).toBe("true");
  expect(primary.querySelector("span.invisible")?.textContent).toBe("Save");
  expect(primary.querySelector("svg.animate-spin")).not.toBeNull();
  await act(async () => {
    expect(
      name.dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }),
      ),
    ).toBe(false);
    expect(name.dispatchEvent(new Event("paste", { bubbles: true, cancelable: true }))).toBe(false);
    expect(
      name.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true })),
    ).toBe(false);
    // The native nonpassive capture shield also cancels touch before it can move focus.
    expect(name.dispatchEvent(new Event("touchstart", { bubbles: true, cancelable: true }))).toBe(
      false,
    );
    expect(document.activeElement).toBe(name);
    // React ancestry does not make a business portal part of the shield's DOM subtree.
    expect(
      input("portal").dispatchEvent(new Event("touchstart", { bubbles: true, cancelable: true })),
    ).toBe(true);
    expect(
      name.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      ),
    ).toBe(true);
    input("accepted").click();
  });
  expect(native.read().accepted).toBe(false);
  const city = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  await act(async () => {
    city?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    city?.click();
  });
  expect(document.querySelector('[data-slot="combobox-content"][data-open]')).toBeNull();
  await submitForm();
  await click("Business submit");
  await click("Business reset");
  expect(respond).toHaveBeenCalledOnce();
  expect(businessResets).toHaveBeenCalledWith(false);
  await escape(name);
  await click("Close twice");
  expect(button("Cancel").disabled).toBe(true);
  expect(button("Close").disabled).toBe(true);
  expect(businessCloses.mock.calls).toStrictEqual([[false], [false]]);
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(isOpen()).toBe(true);
  // Business native methods stay native while the UI is locked.
  await act(async () => native.setName("Business"));
  expect(name.value).toBe("Business");
  await act(async () => save.resolve(false));
  expect(button("Save").getAttribute("aria-busy")).toBe("false");
  expect(name.readOnly).toBe(false);
  expect(input("amount").readOnly).toBe(false);
  expect(name.closest("[data-form-field]")?.hasAttribute("data-form-held")).toBe(false);
  await act(async () => input("accepted").click());
  expect(native.read().accepted).toBe(true);
  expect(endings).not.toHaveBeenCalled();
});

it("holds a password input and its visibility button under the pending lock", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await mount(<PasswordEditor />);
  const password = input("password");
  await act(async () => password.focus());
  await click("Show password");
  expect(password.type).toBe("text");
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(password.disabled).toBe(false);
  expect(password.readOnly).toBe(true);
  // The shield reaches the button, so the shown value stays as it was while the save runs.
  await click("Hide password");
  expect(password.type).toBe("text");
  await act(async () => save.resolve(false));
  expect(password.readOnly).toBe(false);
  await click("Hide password");
  expect(password.type).toBe("password");
});

it("closes an open form-owned popup when pending starts", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await mount(<Editor hasBusinessActions />);
  const city = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  await act(async () => {
    city?.focus();
    city?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    city?.click();
  });
  expect(document.querySelector('[data-slot="combobox-content"][data-open]')).not.toBeNull();
  await click("Business submit");
  expect(respond).toHaveBeenCalledOnce();
  expect(document.querySelector('[data-slot="combobox-content"][data-open]')).toBeNull();
  await act(async () => save.resolve(false));
});

it("holds a searchable Select's search input natively read-only only while pending", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await mount(<Editor />);
  const city = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  expect(city?.readOnly).toBe(false);
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(city?.readOnly).toBe(true);
  await act(async () => save.resolve(false));
  expect(city?.readOnly).toBe(false);
});

it("lets a confirmation rendered among the fields answer while the save is pending", async () => {
  await mount(<ConfirmingEditor />);
  await type(input("name"), "Changed");
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(document.querySelector("[role=alertdialog]")?.textContent).toContain("Save this item?");
  // The prompt's own keys pass while the fields stay held.
  await act(async () => {
    expect(
      button("Confirm save").dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }),
      ),
    ).toBe(true);
    expect(
      input("name").dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }),
      ),
    ).toBe(false);
  });
  // Declining writes nothing and keeps the overlay open.
  await click("Not now");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  expect(isOpen()).toBe(true);
  expect(button("Save").getAttribute("aria-busy")).toBe("false");
  expect(native.read().name).toBe("Changed");
  await vi.waitFor(() => expect(document.querySelector("[role=alertdialog]")).toBeNull());
  // Accepting completes the write and closes.
  await click("Save");
  await click("Confirm save");
  expect(respond).toHaveBeenCalledOnce();
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Changed");
  expect(endings.mock.calls).toStrictEqual([["completed"]]);
  await vi.waitFor(() => expect(isOpen()).toBe(false));
});

it("keeps one form for its whole interaction", async () => {
  await mount(<SwitchingEditor isSecond={false} />);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(mount(<SwitchingEditor isSecond />)).rejects.toThrow(
    "A Tenon overlay keeps one form for its whole interaction",
  );
});

it("keeps Cascader, Upload and CheckboxGroup enabled while the pending lock holds their edits", async () => {
  const save = Promise.withResolvers<false>();
  saveInventory.mockReturnValue(save.promise);
  await mount(<InventoryEditor />);
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(document.querySelector<HTMLButtonElement>('button[name="region"]')?.disabled).toBe(false);
  expect(document.querySelector<HTMLButtonElement>('button[id$="-choose"]')?.disabled).toBe(false);
  // The held group stays enabled and refuses writes instead.
  const options = [...document.querySelectorAll("[data-option]")];
  expect(options).toHaveLength(2);
  expect(options.filter((option) => option.hasAttribute("data-disabled"))).toHaveLength(0);
  expect(button("Clear").disabled).toBe(false);
  // A click on an option leaves the held value unchanged.
  await act(async () => {
    if (options[1] instanceof HTMLElement) {
      options[1].click();
    }
  });
  expect(readInventory().tags).toStrictEqual(["new"]);
  await act(async () => save.resolve(false));
  await act(async () => {
    if (options[1] instanceof HTMLElement) {
      options[1].click();
    }
  });
  expect(readInventory().tags).toStrictEqual(["new", "sale"]);
});
