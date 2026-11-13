import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useMemo, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createPortal } from "react-dom";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type {
  TenonOverlayCloseReason,
  TenonOverlayFormActions,
  TenonOverlayInteraction,
} from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonOverlayForm tests: a route-level opener, a business editor
// whose every save outcome comes from `respond`, and the native form handle a business keeps.

export type Model = {
  name: string;
  amount: number | null;
  accepted: boolean;
  city: string;
  note: string;
};
type Respond = (submission: { value: Model; reset: () => void }) => unknown;
export const DEFAULTS: Model = { name: "Sam", amount: 5, accepted: false, city: "syd", note: "" };

export const endings = vi.fn<(reason: TenonOverlayCloseReason) => void>();
export const exits = vi.fn<() => void>();
export const respond = vi.fn<Respond>();
export const portalSubmit = vi.fn<() => void>();
export const portalReset = vi.fn<() => void>();
export const businessResets = vi.fn<(result: boolean) => void>();
export const businessCloses = vi.fn<(result: boolean) => void>();
// The mounted form's native API and the latest business actions, as a business keeps them, and a
// validator a test can break.
export const harness: {
  native: { read: () => Model; setName: (name: string) => void };
  actions:
    | Pick<TenonOverlayFormActions<Model>, "submitAction" | "resetAction" | "requestClose">
    | undefined;
  isValidatorBroken: boolean;
} = {
  native: {
    read: () => DEFAULTS,
    setName: () => undefined,
  },
  actions: undefined,
  isValidatorBroken: false,
};

// Run after each test.
export function resetHarness() {
  harness.isValidatorBroken = false;
  harness.actions = undefined;
  for (const mock of [
    endings,
    exits,
    respond,
    portalSubmit,
    portalReset,
    businessResets,
    businessCloses,
  ]) {
    mock.mockReset();
  }
}

// Stands in for the route-level opener: one interaction whose accepted ending closes the overlay.
export function Interaction({ children }: { children: ReactNode }) {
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
      aria-label="Portal form"
      onSubmit={(event) => {
        event.preventDefault();
        portalSubmit();
      }}
      onReset={() => portalReset()}
    >
      <input name="portal" aria-label="Portal field" />
    </form>,
    document.body,
  );
}

type EditorProps = {
  readOnly?: boolean;
  disabled?: boolean;
  showReset?: boolean;
  submitDisabled?: boolean;
  unconfirmedFeedback?: ComponentProps<typeof TenonDialogForm>["unconfirmedFeedback"];
  isNameRequired?: boolean;
  hasBusinessActions?: boolean;
  hasPortal?: boolean;
  discardTitle?: string;
};

// A business wrapper: fields and an awaited save; every outcome comes from `respond`.
export function Editor({
  readOnly,
  disabled,
  showReset,
  submitDisabled,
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
    harness.native = {
      read: () => form.store.get().values,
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
      unconfirmedFeedback={unconfirmedFeedback}
      discardTitle={discardTitle}
      renderActions={
        hasBusinessActions
          ? ({ cancel, submit, reset, submitAction, resetAction, requestClose, pending }) => {
              harness.actions = { submitAction, resetAction, requestClose };
              return (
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
                  <output aria-label="Pending">{String(pending)}</output>
                  {cancel}
                  {submit}
                </>
              );
            }
          : undefined
      }
    >
      <TenonFormInput
        name="name"
        label="Name"
        validators={{
          onSubmit: ({ value }) => {
            if (harness.isValidatorBroken) {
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

// Mount an overlay with the real translation owner and a fresh Query cache, inside the opener's
// interaction unless a test leaves it out. A rerender keeps both and the interaction's state.
export function renderOverlay(
  element: ReactNode,
  { withInteraction = true, isStrict = true } = {},
) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const i18n = createI18n();
  function Providers({ children }: { children: ReactNode }) {
    const tree = (
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={cache}>
          {withInteraction ? <Interaction>{children}</Interaction> : children}
        </QueryClientProvider>
      </I18nextProvider>
    );
    return isStrict ? <StrictMode>{tree}</StrictMode> : tree;
  }
  return render(element, { wrapper: Providers });
}

export const dialog = page.getByRole("dialog");
export const discardPrompt = page.getByRole("alertdialog");
export const nameInput = page.getByRole("textbox", { name: "Name" });
export const amountInput = page.getByRole("textbox", { name: "Amount" });
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// The overlay's own form, its marked parts and its message, which have no role or name.
export function overlayForm() {
  const element = dialog.element().querySelector("form");
  if (!element) {
    throw new Error("Missing overlay form");
  }
  return element;
}
export function slot(name: string) {
  return document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
}
// The shown message's own box, which takes focus.
export function messageBox() {
  return slot("overlay-form-message")?.querySelector<HTMLElement>('[data-slot="alert"]') ?? null;
}
