import { useSelector } from "@tanstack/react-form";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode, SyntheticEvent } from "react";
import { I18nextProvider } from "react-i18next";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { useEditableTableForm } from "#/components/tenon/tenon-editable-table/hooks/use-editable-table-form.ts";
import { useTenonFormDraftRevision } from "#/components/tenon/tenon-form/hooks/use-tenon-form-draft.ts";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { runOwnedFormEvent } from "#/components/tenon/tenon-form/utils/owned-form-event.util.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TenonCommunicationException, TenonRemoteException, TENON_ERRORS } from "@tenon/exceptions";

// The shared harness of the split useEditableTableForm tests: one native row Form owned by the
// actual hook inside a table, with Save and Cancel, whose business outcome a test selects.

export type ReadRow = { id: string; name: string; budget: number | null; serverOnly: string };
type FormModel = {
  name: string;
  budget: number | null;
  memo: string;
  enabled: boolean;
  localOnly: string;
};
export type WriteModel = { id: string; displayName: string; budget: number | null };
type WriteMode = "normal" | "false" | "throw" | "report" | "unconfirmed" | "post-ack";
export type ProbeProps = {
  session: string;
  entry: ReadRow;
  items: readonly ReadRow[];
  mode?: WriteMode;
  editable?: boolean;
  deleted?: boolean;
  waitForWrite?: Promise<void>;
  waitForValidation?: Promise<unknown>;
  onWrite?: (value: WriteModel) => void;
  onValidate?: () => void;
  onRecovery?: () => void;
  onExit?: (session: string) => void;
  children?: ReactNode;
};

// The complete Form model of a read, built anew on every call as a business options factory does.
function toFormModel(record: ReadRow): FormModel {
  return {
    name: record.name,
    budget: record.budget,
    memo: "",
    enabled: true,
    localOnly: "kept in complete Form model",
  };
}

// The actual fixed row hook and neutral Form outcome owner replace the historical borrowed Dialog.
// The options carry each newer read's model, so only the hook keeps the entry baseline.
function useProbeForm(props: ProbeProps) {
  return useEditableTableForm(
    {
      getFormOptions: (record: ReadRow) => ({
        onSubmitMeta: undefined,
        defaultValues: toFormModel(record),
        errorFields: { EMAIL_TAKEN: "name" },
        validators: { onSubmitAsync: async () => await props.waitForValidation },
        onSubmit: async ({ value, meta }) => {
          props.onWrite?.({ id: props.entry.id, displayName: value.name, budget: value.budget });
          await props.waitForWrite;
          if (props.mode === "false") {
            return false;
          }
          if (props.mode === "throw") {
            throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
          }
          if (props.mode === "report") {
            meta.reportFailure(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
          }
          if (props.mode === "unconfirmed") {
            throw new TenonCommunicationException("network");
          }
          if (props.mode === "post-ack") {
            // Business owns post-ACK recovery and still completes normally after a failed refresh.
            try {
              throw new Error("Simulated post-ACK refresh failure");
            } catch {
              props.onRecovery?.();
            }
          }
          return undefined;
        },
      }),
      columns: () => [],
    },
    props.entry,
  );
}

type ProbeForm = ReturnType<typeof useProbeForm>["session"]["form"];
type ProbeCapture = { form: ProbeForm; scope: TenonFormScope; requestSave: () => Promise<void> };
let currentProbe: ProbeCapture | undefined;

// Capture observes the real native store/scope; it does not substitute callbacks or state.
function Capture({
  form,
  requestSave,
  bindScope,
}: {
  form: ProbeForm;
  requestSave: () => Promise<void>;
  bindScope: (scope: TenonFormScope) => void;
}) {
  const scope = useTenonFormScope(form.store);
  useLayoutEffect(() => bindScope(scope), [scope, bindScope]);
  useEffect(() => {
    const capture = { form, scope, requestSave };
    currentProbe = capture;
    return () => {
      if (currentProbe === capture) {
        currentProbe = undefined;
      }
    };
  }, [form, scope, requestSave]);
  return null;
}

// Draft eligibility is read through the actual Form scope, beside native equality/submission state.
function SaveAction({
  form,
  locked,
  pending,
}: {
  form: ProbeForm;
  locked: boolean;
  pending: boolean;
}) {
  useTenonFormDraftRevision(form.store);
  const scope = useTenonFormScope(form.store);
  const state = useSelector(form.store, (value) => value);
  return (
    <button
      type="submit"
      data-action="save"
      disabled={locked || (state.isDefaultValue && !scope.hasAnyDraft())}
      aria-busy={pending}
    >
      Save
    </button>
  );
}

// A kit-owned row harness verifies actual native owners before the complete W4 table integration.
export function NativeRowHarness(props: ProbeProps) {
  const ownerForm = useProbeForm(props);
  const form = ownerForm.session.form;
  const state = useSelector(form.store, (value) => value);
  const [pending, setPending] = useState(false);
  const [completed, setCompleted] = useState(false);
  const lifetime = useRef({ active: true, pending: false });
  const scopeRef = useRef<TenonFormScope | undefined>(undefined);
  const bindScope = useCallback((scope: TenonFormScope) => {
    scopeRef.current = scope;
  }, []);
  useEffect(() => {
    const owner = lifetime.current;
    owner.active = true;
    return () => {
      owner.active = false;
    };
  }, []);

  // The existing native status and actual business-outcome record must both name this attempt.
  async function requestSave() {
    const owner = lifetime.current;
    const scope = scopeRef.current;
    if (
      !scope ||
      !owner.active ||
      owner.pending ||
      completed ||
      props.editable === false ||
      props.deleted
    ) {
      return;
    }
    if (form.store.get().isDefaultValue && !scope.hasAnyDraft()) {
      return;
    }
    owner.pending = true;
    setPending(true);
    ownerForm.outcomes.clear();
    try {
      const status = await scope.submitWithStatus();
      const outcome =
        status.submissionAttempt === undefined
          ? undefined
          : ownerForm.outcomes.take(status.submissionAttempt);
      if (!owner.active) {
        return;
      }
      if (!status.isFailed && outcome === "completed") {
        setCompleted(true);
        props.onExit?.(props.session);
      } else if (status.isFailed) {
        scope.focusErrors();
      }
    } finally {
      if (owner.active) {
        owner.pending = false;
        setPending(false);
      }
    }
  }

  // Guard only this native Form's submit; a sibling search/filter form owns its own event.
  function captureSubmit(event: FormEvent<HTMLFormElement>) {
    runOwnedFormEvent(event, undefined, () => {
      void requestSave();
    });
  }
  const containsEntry = props.items.some((row) => row.id === props.entry.id);
  const visibleRows = containsEntry ? props.items : [props.entry, ...props.items];
  const locked = pending || completed || props.editable === false || props.deleted === true;
  const interaction = {
    ...TENON_FORM_IDLE_STEP,
    isLocked: locked,
    disablesWhenLocked: false,
    canInteract: () =>
      lifetime.current.active &&
      !lifetime.current.pending &&
      !completed &&
      props.editable !== false &&
      !props.deleted,
  };
  // The same interaction boundary as an overlay: native readOnly keeps focus, capture rejects edits.
  function blockEdit(event: SyntheticEvent) {
    if (
      !lifetime.current.pending &&
      event.target instanceof Element &&
      event.target.closest('[data-action="cancel"]')
    ) {
      return;
    }
    if (!interaction.canInteract()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  return (
    <section data-session={props.session} data-completed={completed}>
      {props.children}
      <output data-count="server">{props.items.length}</output>
      <TenonForm form={form} layout="vertical" onSubmitCapture={captureSubmit}>
        <Capture form={form} requestSave={requestSave} bindScope={bindScope} />
        <TenonFormStepContext.Provider value={interaction}>
          <table
            onInputCapture={blockEdit}
            onChangeCapture={blockEdit}
            onClickCapture={blockEdit}
            onPasteCapture={blockEdit}
            onCutCapture={blockEdit}
            onDropCapture={blockEdit}
            onKeyDownCapture={(event) => {
              if (event.key !== "Tab" && event.key !== "Escape") {
                blockEdit(event);
              }
            }}
          >
            <caption>Native Form owner harness</caption>
            <thead>
              <tr>
                <th>Name</th>
                <th>Budget</th>
                <th>Memo</th>
                <th>Enabled</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr
                  key={row.id}
                  data-row={row.id}
                  data-retained={row.id === props.entry.id && !containsEntry}
                >
                  {row.id === props.entry.id ? (
                    <>
                      <td>
                        {!containsEntry && <p>Editing row is outside current results</p>}
                        <form.Input
                          name="name"
                          label="Name"
                          validators={{
                            // Runs once for every native submission attempt.
                            onSubmit: ({ value }) => {
                              props.onValidate?.();
                              return value.trim() ? undefined : "Name required";
                            },
                          }}
                        />
                      </td>
                      <td aria-label="Budget editor">
                        <form.NumberInput name="budget" label="Budget" allowNegative />
                      </td>
                      <td aria-label="Memo editor">
                        <form.Textarea name="memo" label="Memo" />
                      </td>
                      <td aria-label="Enabled editor">
                        <form.Checkbox name="enabled" label="Enabled" />
                      </td>
                      <td>
                        <SaveAction form={form} locked={locked} pending={pending} />
                        <button
                          type="button"
                          data-action="cancel"
                          disabled={pending}
                          onClick={() => props.onExit?.(props.session)}
                        >
                          Cancel
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>{row.name}</td>
                      <td>{row.budget}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>Display only</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TenonFormStepContext.Provider>
      </TenonForm>
      <output data-model="native">{JSON.stringify(state.values)}</output>
      <output data-state="native">
        {JSON.stringify({
          isDefaultValue: state.isDefaultValue,
          isSubmitSuccessful: state.isSubmitSuccessful,
          submissionAttempts: state.submissionAttempts,
          pending,
        })}
      </output>
    </section>
  );
}

export const ENTRY: ReadRow = {
  id: "a",
  name: "Entry",
  budget: 7,
  serverOnly: "never copied into Form",
};
export const OTHER: ReadRow = {
  id: "b",
  name: "Other",
  budget: 9,
  serverOnly: "other server data",
};
const i18n = createI18n();
const mounted: { screen?: RenderResult } = {};

export function resetHarness() {
  mounted.screen = undefined;
}
// Render actual current components without Admin startup, generated routes, an API or services.
// Later calls rerender the same root, so a row keyed by the same session keeps its state.
export async function renderRow(props: Partial<ProbeProps> = {}) {
  const element = (
    <I18nextProvider i18n={i18n}>
      <NativeRowHarness
        key={props.session ?? "one"}
        session="one"
        entry={ENTRY}
        items={[ENTRY, OTHER]}
        {...props}
      />
    </I18nextProvider>
  );
  if (mounted.screen) {
    await mounted.screen.rerender(element);
  } else {
    mounted.screen = await render(element);
  }
}
export function capture() {
  if (!currentProbe) {
    throw new Error("Expected mounted actual Form capture");
  }
  return currentProbe;
}
// The native input of a Form member, found by its field name, for identity and value checks.
export function input(name: "name" | "budget") {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Expected actual native ${name} input`);
  }
  return element;
}
export function field(name: "name" | "budget"): Locator {
  return page.elementLocator(input(name));
}
export const save = page.getByRole("button", { name: "Save", exact: true });
export const cancel = page.getByRole("button", { name: "Cancel", exact: true });
// Replace a field's whole text in one edit. The NumberInput takes one inserted text after
// select-all, which react-number-format handles reliably where `fill` does not.
export async function type(name: "name" | "budget", value: string) {
  if (name === "name") {
    await userEvent.fill(field(name), value);
    return;
  }
  const element = input(name);
  if (document.activeElement !== element) {
    await userEvent.click(field(name));
  }
  element.select();
  await cdp().send("Input.insertText", { text: value });
}
// Save through the row's own request, as the table's Save and Enter paths do.
export async function requestSave() {
  await capture().requestSave();
}
// Press Save while focus stays in the field. A pointer press elsewhere blurs a NumberInput,
// which settles its unfinished text; this keeps the draft the guard is about.
export async function pressSaveKeepingFocus() {
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  document.addEventListener("mousedown", keepFocus, { capture: true });
  try {
    await userEvent.click(save);
  } finally {
    document.removeEventListener("mousedown", keepFocus, { capture: true });
  }
}
// The text of the field's described feedback, such as its error message.
export function feedback(name: "name" | "budget") {
  const ids = input(name).getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
}
// The Form summary's text; it is empty while every failure shows at its field.
export function summary() {
  return document.querySelector('[data-slot="form-summary"]')?.textContent;
}
