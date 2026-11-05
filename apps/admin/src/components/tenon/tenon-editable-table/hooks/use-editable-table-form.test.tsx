// @vitest-environment jsdom
import { useSelector } from "@tanstack/react-form";
import { act, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode, SyntheticEvent } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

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

import { useEditableTableForm } from "./use-editable-table-form.ts";

type ReadRow = { id: string; name: string; budget: number | null; serverOnly: string };
type FormModel = {
  name: string;
  budget: number | null;
  memo: string;
  enabled: boolean;
  localOnly: string;
};
type WriteModel = { id: string; displayName: string; budget: number | null };
type WriteMode = "normal" | "false" | "throw" | "report" | "unconfirmed" | "post-ack";
type ProbeProps = {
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
function NativeRowHarness(props: ProbeProps) {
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

const ENTRY: ReadRow = { id: "a", name: "Entry", budget: 7, serverOnly: "never copied into Form" };
const OTHER: ReadRow = { id: "b", name: "Other", budget: 9, serverOnly: "other server data" };
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Render actual current components without Admin startup, generated routes, an API or services.
async function render(element: ReactNode) {
  if (!root) {
    root = createRoot(document.body.appendChild(document.createElement("div")));
  }
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
async function renderRow(props: Partial<ProbeProps> = {}) {
  await render(
    <NativeRowHarness
      key={props.session ?? "one"}
      session="one"
      entry={ENTRY}
      items={[ENTRY, OTHER]}
      {...props}
    />,
  );
}
function capture() {
  if (!currentProbe) {
    throw new Error("Expected mounted actual Form capture");
  }
  return currentProbe;
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Expected actual native ${name} input`);
  }
  return element;
}
function saveButton() {
  const element = document.querySelector('[data-action="save"]');
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error("Save missing");
  }
  return element;
}
// Native input events reach the actual React/shared-member adapter, not a mocked field callback.
async function type(name: string, value: string) {
  const element = input(name);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function save() {
  await act(async () => capture().requestSave());
}
// The text of the field's described feedback, such as its error message.
function feedback(name: string) {
  const ids = input(name).getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
}
// The Form summary's text; it is empty while every failure shows at its field.
function summary() {
  return document.querySelector('[data-slot="form-summary"]')?.textContent;
}
function deferred<Value>() {
  let resolve: (value: Value) => void = () => {
    throw new Error("Deferred not initialized");
  };
  const promise = new Promise<Value>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
it("mounts one real native row Form, submits only caller-selected write fields and keeps valid table ancestry", async () => {
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({ onWrite: (value) => writes.push(value), onExit: (value) => exits.push(value) });
  expect(document.querySelectorAll("form")).toHaveLength(1);
  expect(document.querySelector("form form")).toBeNull();
  expect(input("name").closest("td")?.closest("tr")?.parentElement?.tagName).toBe("TBODY");
  expect(input("name").form).toBe(document.querySelector("form"));
  expect(capture().form.store.get().values).toStrictEqual({
    name: "Entry",
    budget: 7,
    memo: "",
    enabled: true,
    localOnly: "kept in complete Form model",
  });
  await type("name", "Changed");
  await save();
  expect(writes).toStrictEqual([{ id: "a", displayName: "Changed", budget: 7 }]);
  expect(exits).toStrictEqual(["one"]);
});

it("uses native current values and equality to reject unchanged and reverted saves", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  expect(saveButton().disabled).toBe(true);
  await save();
  await type("name", "Changed");
  expect(saveButton().disabled).toBe(false);
  await type("name", "Entry");
  expect(saveButton().disabled).toBe(true);
  await save();
  expect(writes).toStrictEqual([]);
});

it("preserves actual field nodes, shown errors, entry baseline and local draft across same-ID refresh/retention/reappearance", async () => {
  await renderRow();
  await type("name", "Draft name");
  await type("budget", "-");
  const node = input("budget");
  // The blocked save shows the unfinished draft's error on its field.
  await save();
  expect(node.getAttribute("aria-invalid")).toBe("true");
  const error = feedback("budget");
  expect(error).not.toBe("");
  await renderRow({ entry: { ...ENTRY, name: "Server changed", budget: 100 }, items: [OTHER] });
  expect(document.querySelector('[data-row="a"]')?.getAttribute("data-retained")).toBe("true");
  expect(document.querySelector('[data-count="server"]')?.textContent).toBe("1");
  expect(input("budget")).toBe(node);
  expect(node.value).toBe("-");
  expect(node.getAttribute("aria-invalid")).toBe("true");
  expect(feedback("budget")).toBe(error);
  expect(input("name").value).toBe("Draft name");
  expect(capture().form.store.get().values.name).toBe("Draft name");
  await renderRow({
    entry: { ...ENTRY, name: "Latest read" },
    items: [OTHER, { ...ENTRY, name: "Latest read" }],
  });
  expect(document.querySelectorAll('[data-row="a"]')).toHaveLength(1);
  expect(input("budget")).toBe(node);
  expect(node.value).toBe("-");
  await type("budget", "7");
  await type("name", "Entry");
  // Back at the entry's values, not the newer reads', so there is nothing to save.
  expect(saveButton().disabled).toBe(true);
});

it("blocks actual unfinished NumberInput draft before native attempt or business write", async () => {
  const writes: WriteModel[] = [];
  let validations = 0;
  await renderRow({
    onWrite: (value) => writes.push(value),
    onValidate: () => {
      validations += 1;
    },
  });
  await type("budget", "-");
  expect(capture().form.store.get().values.budget).toBe(7);
  expect(saveButton().disabled).toBe(false);
  await save();
  expect(validations).toBe(0);
  expect(writes).toStrictEqual([]);
  expect(input("budget").getAttribute("aria-invalid")).toBe("true");
});

it("enables Save for an already-touched reverted numeric draft and uses actual Form draft preflight", async () => {
  const writes: WriteModel[] = [];
  let validations = 0;
  await renderRow({
    onWrite: (value) => writes.push(value),
    onValidate: () => {
      validations += 1;
    },
  });
  await type("budget", "9");
  await type("budget", "7");
  expect(saveButton().disabled).toBe(true);
  const values = capture().form.store.get().values;
  await type("budget", "-");
  expect(input("budget").value).toBe("-");
  expect(capture().form.store.get().values).toBe(values);
  expect(saveButton().disabled).toBe(false);
  await act(async () => saveButton().click());
  expect(validations).toBe(0);
  expect(writes).toStrictEqual([]);
  expect(input("budget").getAttribute("aria-invalid")).toBe("true");
  expect(feedback("budget")).not.toBe("");
});

it("observes further local-only numeric input and reversion to clean without a copied canonical value", async () => {
  await renderRow();
  await type("budget", "9");
  await type("budget", "7");
  const values = capture().form.store.get().values;
  await type("budget", "-");
  await type("budget", "-.");
  expect(input("budget").value).toBe("-.");
  expect(capture().form.store.get().values).toBe(values);
  expect(saveButton().disabled).toBe(false);
  await type("budget", "7");
  expect(saveButton().disabled).toBe(true);
  await type("budget", ".");
  expect(capture().form.store.get().values.budget).toBe(7);
  expect(saveButton().disabled).toBe(false);
  await type("budget", "7");
  expect(saveButton().disabled).toBe(true);
});

it("keeps invalid values and actual generated field/error associations after a blocked submit", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  await type("name", "");
  await save();
  expect(writes).toStrictEqual([]);
  expect(input("name").getAttribute("aria-invalid")).toBe("true");
  const descriptionIds = input("name").getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(
    descriptionIds.some((id) =>
      document.getElementById(id)?.textContent?.includes("Name required"),
    ),
  ).toBe(true);
  expect(document.querySelector('[data-completed="true"]')).toBeNull();
});

it("does not mistake normal settlement/native success for explicit false, thrown, reported or unconfirmed outcomes", async () => {
  const modes = ["false", "throw", "report", "unconfirmed"] as const;
  expect(modes).toHaveLength(4);
  for (const mode of modes) {
    const exits: string[] = [];
    await renderRow({ session: mode, mode, onExit: (value) => exits.push(value) });
    await type("name", "Changed");
    await save();
    expect(exits).toStrictEqual([]);
    expect(input("name").value).toBe("Changed");
    expect(saveButton().disabled).toBe(false);
    const fieldFailed = mode === "throw" || mode === "report";
    expect(input("name").getAttribute("aria-invalid") === "true").toBe(fieldFailed);
    expect(feedback("name").includes("This email address is already in use.")).toBe(fieldFailed);
    expect(summary()).toBe(
      mode === "unconfirmed"
        ? "Please review the form errors.We could not confirm the result. Refresh to check before submitting again."
        : "",
    );
  }
});

it("locks actual fields and duplicate save/Cancel while an actual managed business callback is pending", async () => {
  const wait = deferred<void>();
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({
    waitForWrite: wait.promise,
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await type("name", "Changed");
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = capture().requestSave();
  });
  // Native async submit validation runs first, so the write starts a few ticks later.
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(writes).toHaveLength(1);
  });
  expect(input("name").readOnly).toBe(true);
  expect(saveButton().disabled).toBe(true);
  expect(document.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.disabled).toBe(true);
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.click(),
  );
  expect(exits).toStrictEqual([]);
  await type("name", "Late edit");
  expect(capture().form.store.get().values.name).toBe("Changed");
  await save();
  expect(writes).toHaveLength(1);
  await act(async () => {
    wait.resolve();
    await pending;
  });
  expect(exits).toStrictEqual(["one"]);
});

it("retires the old native async-validation attempt on a new keyed session without writing or closing it", async () => {
  const wait = deferred<unknown>();
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  await renderRow({
    session: "old",
    waitForValidation: wait.promise,
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await type("name", "Old draft");
  let oldAttempt: Promise<void> | undefined;
  await act(async () => {
    oldAttempt = capture().requestSave();
  });
  expect(writes).toStrictEqual([]);
  await renderRow({
    session: "new",
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
  });
  await type("name", "New draft");
  await save();
  await act(async () => {
    wait.resolve(undefined);
    await oldAttempt;
  });
  expect(writes).toStrictEqual([{ id: "a", displayName: "New draft", budget: 7 }]);
  expect(exits).toStrictEqual(["new"]);
});

it("does not let an old dispatched write release or complete a newer pending editor", async () => {
  const oldWait = deferred<void>();
  const newWait = deferred<void>();
  const exits: string[] = [];
  await renderRow({
    session: "old",
    waitForWrite: oldWait.promise,
    onExit: (value) => exits.push(value),
  });
  await type("name", "Old draft");
  let oldAttempt: Promise<void> | undefined;
  await act(async () => {
    oldAttempt = capture().requestSave();
  });
  await renderRow({
    session: "new",
    waitForWrite: newWait.promise,
    onExit: (value) => exits.push(value),
  });
  await type("name", "New draft");
  let newAttempt: Promise<void> | undefined;
  await act(async () => {
    newAttempt = capture().requestSave();
  });
  await act(async () => {
    oldWait.resolve();
    await oldAttempt;
  });
  expect(saveButton().disabled).toBe(true);
  expect(input("name").readOnly).toBe(true);
  expect(exits).toStrictEqual([]);
  await act(async () => {
    newWait.resolve();
    await newAttempt;
  });
  expect(exits).toStrictEqual(["new"]);
});

it("retains the draft/baseline while eligibility or confirmed deletion blocks new saves", async () => {
  const writes: WriteModel[] = [];
  await renderRow({ onWrite: (value) => writes.push(value) });
  await type("name", "Preserved");
  await renderRow({ editable: false, onWrite: (value) => writes.push(value) });
  expect(input("name").value).toBe("Preserved");
  expect(input("name").readOnly).toBe(true);
  await save();
  expect(writes).toStrictEqual([]);
  await renderRow({ editable: true, deleted: true, onWrite: (value) => writes.push(value) });
  await save();
  expect(writes).toStrictEqual([]);
  await renderRow({ editable: true, onWrite: (value) => writes.push(value) });
  expect(input("name").value).toBe("Preserved");
  expect(saveButton().disabled).toBe(false);
  await save();
  expect(writes).toHaveLength(1);
});

it("lets business own a post-ACK refresh failure without repeating the confirmed write", async () => {
  const writes: WriteModel[] = [];
  const exits: string[] = [];
  let recoveries = 0;
  await renderRow({
    mode: "post-ack",
    onWrite: (value) => writes.push(value),
    onExit: (value) => exits.push(value),
    onRecovery: () => {
      recoveries += 1;
    },
  });
  await type("name", "Changed");
  await save();
  await save();
  expect(writes).toHaveLength(1);
  expect(recoveries).toBe(1);
  expect(exits).toStrictEqual(["one"]);
  expect(summary()).toBe("");
});

it("keeps real Cancel reachable after edit-only eligibility loss or confirmed deletion", async () => {
  const exits: string[] = [];
  const locks = [{ editable: false }, { deleted: true }];
  expect(locks).toHaveLength(2);
  for (const [index, lock] of locks.entries()) {
    const session = `cancel-${index}`;
    await renderRow({ session, onExit: (value) => exits.push(value) });
    await type("name", "Inspectable draft");
    await renderRow({ session, ...lock, onExit: (value) => exits.push(value) });
    const cancel = document.querySelector('[data-action="cancel"]');
    if (!(cancel instanceof HTMLButtonElement)) {
      throw new Error("Cancel missing");
    }
    expect(cancel.disabled).toBe(false);
    await act(async () => cancel.click());
    expect(exits).toContain(session);
  }
  expect(exits).toStrictEqual(["cancel-0", "cancel-1"]);
});
