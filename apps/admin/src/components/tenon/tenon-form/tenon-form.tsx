import { useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { useOptionalPageTabsStore } from "#/hooks/use-page-tabs.ts";
import { getCachedAccount } from "#/lib/apis/account/utils/cached-account.util.ts";
import type { PageGuardOwner, PageGuardTarget } from "#/lib/types/page-guard.types.ts";
import type { TabDraft, TabDraftForm } from "#/lib/types/tabs.types.ts";

import { TenonFormConfigProvider } from "./components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { TENON_FORM_CONTROL_HEIGHTS } from "./constants/tenon-form-config.constants.ts";
import { createFormDraftOwner } from "./factories/form-draft.factory.ts";
import { getFormSubmissionModule } from "./factories/form-submission.factory.ts";
import type { FormSubmission, FormSubmissionToken } from "./factories/form-submission.factory.ts";
import { useServerFeedback } from "./hooks/use-server-feedback.ts";
import { useTenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import type { TenonFormDeclaration } from "./hooks/use-tenon-form-config.ts";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormContext,
  TenonFormPresentedFailureContext,
  TenonFormRetentionContext,
  TenonFormStepContext,
} from "./hooks/use-tenon-form-scope.ts";
import type { FieldPresentation, TenonFormDraftStep } from "./hooks/use-tenon-form-scope.ts";
import { focusFormControl } from "./utils/form-focus.util.ts";
import { getSummaryContent, isSameSummaryContent } from "./utils/form-summary.util.ts";
import type { ServerFeedback } from "./utils/server-feedback.util.ts";
import { readChangedFields, writeChangedFields } from "./utils/tab-draft.util.ts";

type TenonFormState<Model> = {
  values: Model;
  submissionAttempts: number;
  isSubmitSuccessful: boolean;
  isSubmitting: boolean;
  isDirty: boolean;
  isDefaultValue: boolean;
  errorMap: unknown;
  fieldMeta: unknown;
};
// The semantic root reads only native submission/feedback; the bound family retains full validator
// types. A managed attempt submits through useTenonForm's port in the feedback source instead.
export type TenonFormInstance<Model> = {
  store: {
    get: () => TenonFormState<Model>;
    subscribe: (listener: (state: TenonFormState<Model>) => void) => { unsubscribe: () => void };
  };
  fieldInfo: Record<string, unknown>;
  handleSubmit: () => Promise<void>;
  reset: (values?: Model) => void;
  // A page tab draft replays recorded paths through the native write, as a user change would.
  setFieldValue(name: string, value: unknown): void;
};
// Page protection for the form's unsaved input: leaving the page, refreshing it or a local
// replacement asks before discarding it. `affects` narrows the targets to those that drop the form.
// With page tabs shown, a departure that keeps the page's tab open keeps the input with that tab
// instead; `draftKey` tells apart the page's protected forms when it has more than one.
export type TenonFormUnsavedChangesWarning =
  | true
  | { affects?: (target: PageGuardTarget) => boolean; draftKey?: string };
// The key of a page's single protected form.
const DEFAULT_DRAFT_KEY = "form";
type TenonFormProps<Model> = Omit<
  ComponentProps<"form">,
  keyof TenonFormDeclaration | "onSubmit" | "onReset" | "children"
> &
  TenonFormDeclaration & {
    form: TenonFormInstance<Model>;
    children: ReactNode;
    warnWhenUnsavedChanges?: TenonFormUnsavedChangesWarning;
    // Form-level failures the page presents itself, such as above the form, stay out of the
    // summary; field issues stay on their fields.
    isPresentedFailure?: (failure: unknown) => boolean;
  };

// The supplied native useForm is the sole owner of validation, reset and business submission.
export function TenonForm<Model>({
  form,
  children,
  layout,
  labelWidth,
  labelGroup,
  labelWidthMax,
  labelAlign,
  requiredMark,
  variant,
  size,
  labelWrap,
  hasColon,
  readOnly,
  disabled,
  description,
  select,
  date,
  upload,
  radioGroup,
  checkboxGroup,
  cascader,
  stepperOrientation,
  warnWhenUnsavedChanges,
  ...props
}: TenonFormProps<Model>) {
  // A protected form's members render disabled while the page seal holds an accepted departure.
  const [isSealed, setIsSealed] = useState(false);
  return (
    <TenonFormConfigProvider
      layout={layout}
      labelWidth={labelWidth}
      labelGroup={labelGroup}
      labelWidthMax={labelWidthMax}
      labelAlign={labelAlign}
      requiredMark={requiredMark}
      variant={variant}
      size={size}
      labelWrap={labelWrap}
      hasColon={hasColon}
      readOnly={readOnly}
      disabled={isSealed || disabled}
      description={description}
      select={select}
      date={date}
      upload={upload}
      radioGroup={radioGroup}
      checkboxGroup={checkboxGroup}
      cascader={cascader}
      stepperOrientation={stepperOrientation}
    >
      <FormScope
        form={form}
        warnWhenUnsavedChanges={warnWhenUnsavedChanges}
        onSealedChange={setIsSealed}
        {...props}
      >
        {children}
      </FormScope>
    </TenonFormConfigProvider>
  );
}

// Members register view cleanup that the semantic Reset runs after the native reset.
function createResetOwner() {
  const listeners = new Set<() => void>();
  return {
    register(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset() {
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

// What page protection reads from the form beyond its native store: input since mount, the settled
// mark and the shared seal, which only a protected form attaches.
function createGuardState() {
  let interactionRevision = 0;
  let isSettled = false;
  let readSeal = () => false;
  const listeners = new Set<() => void>();
  function setSettled(next: boolean) {
    if (isSettled !== next) {
      isSettled = next;
      for (const listener of listeners) {
        listener();
      }
    }
  }
  return {
    getInteractionRevision: () => interactionRevision,
    countInteraction() {
      interactionRevision += 1;
    },
    isSettled: () => isSettled,
    markSettled(this: void) {
      setSettled(true);
    },
    clearSettled() {
      setSettled(false);
    },
    // A settled form stops reading dirty without a native store change.
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isSealed: () => readSeal(),
    attachSeal(reader: () => boolean) {
      readSeal = reader;
      return () => {
        if (readSeal === reader) {
          readSeal = () => false;
        }
      };
    },
  };
}
type GuardState = ReturnType<typeof createGuardState>;

// Controls' unfinished local work, such as uploads in progress, that a page tab cannot retain.
function createLocalWork() {
  const probes = new Set<() => boolean>();
  const listeners = new Set<() => void>();
  function notify() {
    for (const listener of listeners) {
      listener();
    }
  }
  return {
    register(this: void, isActive: () => boolean) {
      const probe = () => isActive();
      probes.add(probe);
      notify();
      return () => {
        if (probes.delete(probe)) {
          notify();
        }
      };
    },
    isActive: () => [...probes].some((probe) => probe()),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
type LocalWork = ReturnType<typeof createLocalWork>;

// The form's step workflow, if any, which a page tab draft records and restores.
function createDraftStepOwner() {
  let current: TenonFormDraftStep | undefined;
  return {
    register(this: void, step: TenonFormDraftStep) {
      current = step;
      return () => {
        if (current === step) {
          current = undefined;
        }
      };
    },
    get: () => current,
  };
}
type DraftStepOwner = ReturnType<typeof createDraftStepOwner>;

// Only visibility and labels live here; values and native errors always come from the native store,
// and server feedback from the form's one shared source.
function FormScope<Model>({
  form,
  warnWhenUnsavedChanges,
  isPresentedFailure: isPagePresentedFailure,
  onSealedChange,
  children,
  className,
  style,
  ref,
  onInputCapture,
  ...props
}: {
  form: TenonFormInstance<Model>;
  warnWhenUnsavedChanges: TenonFormUnsavedChangesWarning | undefined;
  isPresentedFailure?: (failure: unknown) => boolean;
  onSealedChange: (isSealed: boolean) => void;
  children: ReactNode;
} & ComponentProps<"form">) {
  const profile = useTenonFormConfig();
  const serverFeedback = useServerFeedback(form);
  const isWorkflowPresentedFailure = useContext(TenonFormPresentedFailureContext);
  const isPresentedFailure = isPagePresentedFailure ?? isWorkflowPresentedFailure;
  const elementRef = useRef<HTMLFormElement | null>(null);
  // The element is shared with the caller's ref; a stable callback reattaches only when that ref
  // changes, rather than on every render.
  const setElement = useCallback(
    (element: HTMLFormElement | null) => {
      elementRef.current = element;
      if (typeof ref === "function") {
        return ref(element);
      }
      if (ref) {
        ref.current = element;
      }
    },
    [ref],
  );
  // Semantic reset is an explicit view action even when native values and metadata stay equal.
  const [resetOwner] = useState(createResetOwner);
  const [guard] = useState(createGuardState);
  const [localWork] = useState(createLocalWork);
  const [draftSteps] = useState(createDraftStepOwner);
  const registerReset = resetOwner.register;
  const [presentations, setPresentations] = useState<ReadonlyMap<string, FieldPresentation>>(
    new Map(),
  );
  const registerPresentation = useCallback((name: string, presentation: FieldPresentation) => {
    setPresentations((before) => new Map(before).set(name, presentation));
    // An unmounted row keeps its last label, so its remaining issues stay readable in the summary.
    return () => {
      setPresentations((before) =>
        before.get(name) === presentation
          ? new Map(before).set(name, { label: presentation.label, isVisible: false })
          : before,
      );
    };
  }, []);
  const [labelWidths, setLabelWidths] = useState<
    ReadonlyMap<string, { width: number; group: string }>
  >(new Map());
  const registerLabelWidth = useCallback((name: string, width: number, group: string) => {
    const entry = { width, group };
    setLabelWidths((before) => new Map(before).set(name, entry));
    return () => {
      setLabelWidths((before) => {
        if (before.get(name) !== entry) {
          return before;
        }
        const next = new Map(before);
        next.delete(name);
        return next;
      });
    };
  }, []);
  // Groups share natural widths; each presentation scope applies its own automatic-width cap.
  const autoLabelWidths = useMemo(() => {
    const widths = new Map<string, number>();
    for (const { width, group } of labelWidths.values()) {
      widths.set(group, Math.max(widths.get(group) ?? 0, width));
    }
    return widths;
  }, [labelWidths]);
  // Binding lifetimes and local-only changes publish a revision; native fields still own text.
  const draftOwner = useMemo(() => createFormDraftOwner(form.store), [form.store]);
  const {
    register: registerDraft,
    hasDraft,
    hasAnyDraft,
    getDraftError,
    getRevision: getDraftRevision,
    subscribe: subscribeDrafts,
  } = draftOwner;
  // A failed submit through the form moves focus once the fields have rendered their errors.
  const [focusRequest, setFocusRequest] = useState<{
    form: HTMLFormElement;
    draftNames: ReadonlySet<string>;
  } | null>(null);
  useEffect(() => {
    if (!focusRequest) {
      return;
    }
    const { form: formElement, draftNames } = focusRequest;
    focusFirstError(formElement, draftNames);
    const pendingTarget = findPendingInvalidField(formElement, draftNames);
    if (!pendingTarget || typeof MutationObserver === "undefined") {
      return;
    }
    // Only wait for the first invalid field whose lazy control is still suspending, rather than
    // waiting on unrelated lazy fields elsewhere in the form.
    const initialActive = document.activeElement;
    let userMovedFocus = false;
    function markUserMoved() {
      userMovedFocus = true;
    }
    const observer = new MutationObserver(() => {
      if (hasOwnLazyPlaceholder(pendingTarget)) {
        return;
      }
      observer.disconnect();
      cleanupListeners();
      if (!userMovedFocus && document.activeElement === initialActive) {
        focusFirstError(formElement, draftNames);
      }
    });
    function cleanupListeners() {
      document.removeEventListener("pointerdown", markUserMoved, true);
      document.removeEventListener("keydown", markUserMoved, true);
    }
    document.addEventListener("pointerdown", markUserMoved, true);
    document.addEventListener("keydown", markUserMoved, true);
    observer.observe(pendingTarget, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cleanupListeners();
    };
  }, [focusRequest]);
  // Check mounted control drafts before native validation can submit their stale model values.
  const checkDrafts = useCallback(
    (names?: readonly string[]) => {
      const drafted = draftOwner
        .entries()
        .filter(([name, probe]) => (!names || names.includes(name)) && probe.hasDraft());
      for (const [, probe] of drafted) {
        probe.reportDraft();
      }
      const draftNames = new Set(drafted.map(([name]) => name));
      if (draftNames.size && elementRef.current) {
        setFocusRequest({ form: elementRef.current, draftNames });
      }
      return draftNames;
    },
    [draftOwner],
  );
  const focusErrors = useCallback((draftNames: ReadonlySet<string> = new Set()) => {
    if (elementRef.current) {
      setFocusRequest({ form: elementRef.current, draftNames });
    }
  }, []);
  // A step check never counts as a submission, so its failed names opt into the summary early.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const revealErrors = useCallback(
    (names: readonly string[]) => {
      setRevealed((before) =>
        names.every((name) => before.has(name)) ? before : new Set([...before, ...names]),
      );
      focusErrors();
    },
    [focusErrors],
  );
  // A real reset retires late server continuations and their feedback before the native reset, and
  // returns a settled form to editing.
  const resetForm = useCallback(() => {
    serverFeedback.retire();
    form.reset();
    resetOwner.reset();
    setRevealed(new Set());
    guard.clearSettled();
  }, [form, guard, resetOwner, serverFeedback]);
  // The page seal refuses a reset while an accepted departure completes; its discard resets directly.
  const reset = useCallback(() => {
    if (!guard.isSealed()) {
      resetForm();
    }
  }, [guard, resetForm]);
  // Submits through the form. A pending submission, a sealed page or an unfinished draft, which has
  // already requested its own focus, starts nothing and resolves "blocked"; the pending check runs
  // first, so a repeated Enter reports no draft and moves no focus. The caller positions a failure,
  // such as a step activating its owner, then calls focusErrors; only a plain form's native
  // rejection asks for focus here, before it propagates.
  const submit = useCallback((): FormSubmission => {
    if (getFormSubmissionModule(form).isPending() || guard.isSealed() || checkDrafts().size > 0) {
      return { token: undefined, result: Promise.resolve("blocked") };
    }
    const isManaged = serverFeedback.isManaged();
    const { token, result } = getFormSubmissionModule(form).start();
    if (isManaged) {
      return { token, result };
    }
    return {
      token,
      result: result.catch((error: unknown) => {
        focusErrors();
        throw error;
      }),
    };
  }, [form, guard, checkDrafts, focusErrors, serverFeedback]);
  const isCurrentSubmission = useCallback(
    (token: FormSubmissionToken | undefined) => getFormSubmissionModule(form).isCurrent(token),
    [form],
  );
  const scope = useMemo(
    () => ({
      store: form.store,
      serverFeedback,
      registerReset,
      registerPresentation,
      registerLabelWidth,
      autoLabelWidths,
      registerDraft,
      getDraftRevision,
      subscribeDrafts,
      hasDraft,
      getDraftError,
      checkDrafts,
      hasAnyDraft,
      reset,
      markSettled: guard.markSettled,
      submit,
      isCurrentSubmission,
      focusErrors,
      revealErrors,
      registerLocalWork: localWork.register,
      registerDraftStep: draftSteps.register,
    }),
    [
      form.store,
      serverFeedback,
      registerReset,
      registerPresentation,
      registerLabelWidth,
      autoLabelWidths,
      registerDraft,
      getDraftRevision,
      subscribeDrafts,
      hasDraft,
      getDraftError,
      checkDrafts,
      hasAnyDraft,
      reset,
      guard,
      submit,
      isCurrentSubmission,
      focusErrors,
      revealErrors,
      localWork,
      draftSteps,
    ],
  );
  const scopeStyle: CSSProperties & { "--form-control-height": string } = {
    "--form-control-height": TENON_FORM_CONTROL_HEIGHTS[profile.size],
    ...style,
  };
  return (
    <TenonFormContext.Provider value={scope}>
      {warnWhenUnsavedChanges && (
        <UnsavedChangesOwner
          form={form}
          warning={warnWhenUnsavedChanges}
          guard={guard}
          hasAnyDraft={hasAnyDraft}
          subscribeDrafts={subscribeDrafts}
          localWork={localWork}
          draftSteps={draftSteps}
          discard={resetForm}
          onSealedChange={onSealedChange}
        />
      )}
      <form
        {...props}
        ref={setElement}
        noValidate
        data-form-presentation=""
        data-form-variant={profile.variant}
        data-form-size={profile.size}
        className={cn("tenon-form-presentation", className)}
        style={scopeStyle}
        // Input under the page seal stops before any field handles it; other input counts as an
        // interaction that retires a pending departure decision.
        onInputCapture={(event) => {
          if (guard.isSealed()) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          guard.countInteraction();
          onInputCapture?.(event);
        }}
        // A portalled descendant form bubbles here through React and owns its own submit/reset.
        onSubmit={(event) => {
          if (event.target !== event.currentTarget) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          void submit().result.then((result) => {
            if (result === "failed") {
              focusErrors();
            }
          });
        }}
        onReset={(event) => {
          if (event.target !== event.currentTarget) {
            return;
          }
          event.preventDefault();
          reset();
        }}
      >
        <FormSummary
          form={form}
          serverFeedback={serverFeedback}
          isPresentedFailure={isPresentedFailure}
          presentations={presentations}
          revealed={revealed}
        />
        {/* A form nested in a step, such as in a portalled Dialog, is not that step's member. */}
        <TenonFormStepContext.Provider value={TENON_FORM_IDLE_STEP}>
          <TenonFormPresentedFailureContext.Provider value={isNeverPresented}>
            {children}
          </TenonFormPresentedFailureContext.Provider>
        </TenonFormStepContext.Provider>
      </form>
    </TenonFormContext.Provider>
  );
}

// Registers a protected form as one page guard owner for its lifetime. The native store supplies its
// revision and input its interaction revision; it is dirty for a changed value or a control draft
// until a workflow marks it settled. `affects` and the discard are read at call time, so a new
// closure never re-registers. Protection ends with the cached session, as every owner's does.
// Under page tabs, a page form also keeps its input with its tab: it reports itself live while a
// departure would retain it, stores its changed fields as an accepted retaining departure unmounts
// it, and replays the tab's draft for its key once when it mounts.
function UnsavedChangesOwner<Model>({
  form,
  warning,
  guard,
  hasAnyDraft,
  subscribeDrafts,
  localWork,
  draftSteps,
  discard,
  onSealedChange,
}: {
  form: TenonFormInstance<Model>;
  warning: TenonFormUnsavedChangesWarning;
  guard: GuardState;
  hasAnyDraft: () => boolean;
  subscribeDrafts: (listener: () => void) => () => void;
  localWork: LocalWork;
  draftSteps: DraftStepOwner;
  discard: () => void;
  onSealedChange: (isSealed: boolean) => void;
}) {
  const { store } = form;
  const page = usePageGuardScope();
  const isSealed = usePageGuardIsSealed();
  const queryClient = useQueryClient();
  const tabs = useOptionalPageTabsStore();
  const canTabRetain = useContext(TenonFormRetentionContext) && tabs !== undefined;
  const draftKey = (warning === true ? undefined : warning.draftKey) ?? DEFAULT_DRAFT_KEY;
  const latest = useRef({ warning, discard });
  useLayoutEffect(() => {
    latest.current = { warning, discard };
  });
  // The form's registration with its tab's drafts, absent outside page tabs or for a duplicate key.
  const draftForm = useRef<TabDraftForm | undefined>(undefined);
  const owner = useMemo<PageGuardOwner>(() => {
    const readRevision = createRevisionReader(store);
    return {
      read: () => {
        const native = store.get();
        const hasSession = getCachedAccount(queryClient) !== undefined;
        return {
          session: store,
          revision: readRevision(),
          interactionRevision: guard.getInteractionRevision(),
          isDirty:
            hasSession &&
            !guard.isSettled() &&
            ((native.isDirty && !native.isDefaultValue) || hasAnyDraft()),
          isPending: hasSession && native.isSubmitting,
        };
      },
      discard: () => latest.current.discard(),
      affects: (target) => {
        const current = latest.current.warning;
        return current === true || (current.affects?.(target) ?? true);
      },
      // A control's unfinished text or an upload in progress cannot outlive the mounted form.
      canRetain: canTabRetain
        ? () => draftForm.current !== undefined && !hasAnyDraft() && !localWork.isActive()
        : undefined,
    };
  }, [store, guard, hasAnyDraft, localWork, queryClient, canTabRetain]);
  usePageGuardOwner(owner);
  useLayoutEffect(() => guard.attachSeal(page.isSealed), [guard, page]);
  useLayoutEffect(() => {
    onSealedChange(isSealed);
  }, [isSealed, onSealedChange]);
  useLayoutEffect(() => () => onSealedChange(false), [onSealedChange]);
  useLayoutEffect(() => {
    const registration = canTabRetain ? tabs.getState().registerDraftForm(draftKey) : undefined;
    if (!registration) {
      return;
    }
    draftForm.current = registration;
    const publish = () => {
      const state = owner.read();
      registration.setLive(state.isDirty && !state.isPending && (owner.canRetain?.() ?? false));
    };
    publish();
    const subscription = store.subscribe(publish);
    const unsubscribers = [
      subscribeDrafts(publish),
      localWork.subscribe(publish),
      guard.subscribe(publish),
    ];
    return () => {
      subscription.unsubscribe();
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
      // Owner cleanup has run, but the accepted departure still lists this owner as retained.
      if (page.isRetained(owner) && owner.read().isDirty) {
        const draft: TabDraft = { fields: readChangedFields(form) };
        const step = draftSteps.get()?.read();
        registration.put(step === undefined ? draft : { ...draft, step });
      }
      registration.unregister();
      draftForm.current = undefined;
    };
  }, [
    canTabRetain,
    tabs,
    draftKey,
    owner,
    store,
    form,
    page,
    guard,
    subscribeDrafts,
    localWork,
    draftSteps,
  ]);
  // Fields and a step workflow register in layout effects, so the replay waits for them.
  useEffect(() => {
    const draft = draftForm.current?.take();
    if (!draft) {
      return;
    }
    writeChangedFields(form, draft.fields);
    if (draft.step !== undefined) {
      draftSteps.get()?.restore(draft.step);
    }
  }, [form, draftSteps, draftKey, canTabRetain]);
  return null;
}

// Counts value replacements in the native store as each read observes them.
function createRevisionReader<Model>(store: TenonFormInstance<Model>["store"]) {
  let previous = store.get().values;
  let revision = 0;
  return () => {
    const { values } = store.get();
    if (values !== previous) {
      previous = values;
      revision += 1;
    }
    return revision;
  };
}

// A nested Form presents every form-level failure of its own.
function isNeverPresented() {
  return false;
}

// Hidden/unrendered/root failures remain actionable without repeating visible fields' feedback.
// Form-level failures the surrounding workflow presents itself stay out.
function FormSummary<Model>({
  form,
  serverFeedback,
  isPresentedFailure,
  presentations,
  revealed,
}: {
  form: TenonFormInstance<Model>;
  serverFeedback: ServerFeedback;
  isPresentedFailure: (failure: unknown) => boolean;
  presentations: ReadonlyMap<string, FieldPresentation>;
  revealed: ReadonlySet<string>;
}) {
  const { t } = useTranslation(["common"]);
  const feedback = useSelector(serverFeedback);
  const server = useMemo(
    () =>
      feedback.formErrors.some(isPresentedFailure)
        ? {
            ...feedback,
            formErrors: feedback.formErrors.filter((failure) => !isPresentedFailure(failure)),
          }
        : feedback,
    [feedback, isPresentedFailure],
  );
  // Select the rendered feedback, so edits that keep the same issues do not re-render the summary.
  const { rootMessages, rows, references } = useSelector(
    form.store,
    (state) => getSummaryContent(state, presentations, revealed, t, server),
    { compare: isSameSummaryContent },
  );
  const hasSummary = rows.length > 0 || rootMessages.length > 0;
  const isLoneRootMessage = rows.length === 0 && rootMessages.length === 1;
  const referenceLines =
    references.length > 0
      ? references.map(([key, error]) => <ErrorReference key={key} error={error} />)
      : undefined;
  return (
    // While it has content, the summary can take focus after a failed submit.
    <div
      aria-live="polite"
      aria-atomic="true"
      data-slot="form-summary"
      tabIndex={hasSummary ? -1 : undefined}
      // The alert's margin collapses through this wrapper, so the ring hugs the alert.
      className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {hasSummary && (
        <TenonAlert
          status="error"
          className="mb-5"
          // A lone form-level failure is its own title rather than a row under a generic one.
          title={isLoneRootMessage ? rootMessages[0] : t("form.summary")}
          description={
            isLoneRootMessage ? (
              referenceLines
            ) : (
              <>
                <ul className="grid gap-1">
                  {rootMessages.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                  {rows.map((entry) => (
                    <li key={entry.name}>
                      {entry.label}: {entry.feedback}
                    </li>
                  ))}
                </ul>
                {referenceLines}
              </>
            )
          }
        />
      )}
    </div>
  );
}

// The focus moved after a failed submit asks for a visible indicator, which a pointer-initiated
// submit would otherwise leave off for checkboxes and switches; browsers without the option ignore
// it. Scrolling is left to the target's row, so its label shows too.
const FOCUS_AFTER_SUBMIT: FocusOptions = { preventScroll: true, focusVisible: true };

// Focuses the first invalid control a user can reach, in document order; a control that cannot take
// focus, such as one inside collapsed content, is passed over rather than revealed. After a submit
// stopped by drafts, the drafted controls come first: focusing another field would blur a draft
// away and write null. With none, the summary takes focus when hidden or root issues remain.
function focusFirstError(element: HTMLFormElement, draftNames: ReadonlySet<string>) {
  const controls = [
    ...element.querySelectorAll(
      ':is([aria-invalid="true"], [data-form-invalid="true"]):not([aria-hidden="true"])',
    ),
  ].filter((control) => control instanceof HTMLElement);
  const drafted = controls.filter(
    (control) =>
      draftNames.has(control.getAttribute("name") ?? "") ||
      draftNames.has(control.closest("[data-form-name]")?.getAttribute("data-form-name") ?? ""),
  );
  if (focusFirstReachable(drafted) || focusFirstReachable(controls)) {
    return;
  }
  const summary = element.querySelector('[data-slot="form-summary"][tabindex]');
  if (summary instanceof HTMLElement) {
    summary.focus(FOCUS_AFTER_SUBMIT);
    summary.scrollIntoView?.({ block: "nearest" });
  }
}

function hasOwnLazyPlaceholder(field: HTMLElement) {
  for (const placeholder of field.querySelectorAll("[data-tenon-form-loading]")) {
    if (placeholder.closest("[data-form-field]") === field) {
      return true;
    }
  }
  return false;
}

// Finds the first invalid field whose lazy control is still suspending and precedes whatever
// control currently holds focus (if any).
function findPendingInvalidField(element: HTMLFormElement, draftNames: ReadonlySet<string>) {
  const invalidFields = [
    ...element.querySelectorAll<HTMLElement>('[data-form-field][data-invalid="true"]'),
  ];
  if (invalidFields.length === 0) {
    return null;
  }
  const draftedFields = draftNames.size
    ? invalidFields.filter((field) =>
        draftNames.has(field.closest("[data-form-name]")?.getAttribute("data-form-name") ?? ""),
      )
    : [];
  const ordered = draftedFields.length ? draftedFields : invalidFields;
  const active = document.activeElement;
  const focusedInvalid =
    active instanceof HTMLElement &&
    element.contains(active) &&
    active.matches(':is([aria-invalid="true"], [data-form-invalid="true"])')
      ? active
      : null;
  for (const field of ordered) {
    if (!hasOwnLazyPlaceholder(field)) {
      continue;
    }
    if (
      !focusedInvalid ||
      (field.compareDocumentPosition(focusedInvalid) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    ) {
      return field;
    }
    return null;
  }
  return null;
}

// Focuses the first control that accepts focus and reports whether one did. Its whole field row,
// label, ring and error included, then scrolls into view; the page's scroll-padding-top keeps it
// below a sticky header.
function focusFirstReachable(controls: readonly HTMLElement[]) {
  for (const control of controls) {
    if (focusFormControl(control, FOCUS_AFTER_SUBMIT)) {
      (control.closest("[data-form-field]") ?? control).scrollIntoView?.({ block: "nearest" });
      return true;
    }
  }
  return false;
}
