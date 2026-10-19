import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ReactNode, CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";

import { TenonFormConfigProvider } from "./components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import {
  TENON_AUTO_LABEL_WIDTH_MAX,
  TENON_FORM_CONTROL_HEIGHTS,
} from "./constants/tenon-form-config.constants.ts";
import { useServerFeedback } from "./hooks/use-server-feedback.ts";
import { useTenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import type { TenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormContext,
  TenonFormPresentedFailureContext,
  TenonFormStepContext,
} from "./hooks/use-tenon-form-scope.ts";
import type {
  FieldDraftProbe,
  FieldPresentation,
  TenonFormSubmitStatus,
} from "./hooks/use-tenon-form-scope.ts";
import { focusFormControl } from "./utils/form-focus.util.ts";
import { getSummaryContent, isSameSummaryContent } from "./utils/form-summary.util.ts";
import type { ServerFeedback } from "./utils/server-feedback.util.ts";

type TenonFormState<Model> = {
  values: Model;
  submissionAttempts: number;
  isSubmitSuccessful: boolean;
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
};
type TenonFormProps<Model> = Omit<
  ComponentProps<"form">,
  keyof TenonFormConfig | "onSubmit" | "onReset" | "children"
> &
  TenonFormConfig & { form: TenonFormInstance<Model>; children: ReactNode };

// The supplied native useForm is the sole owner of validation, reset and business submission.
export function TenonForm<Model>({
  form,
  children,
  layout,
  labelWidth,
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
  ...props
}: TenonFormProps<Model>) {
  return (
    <TenonFormConfigProvider
      layout={layout}
      labelWidth={labelWidth}
      labelAlign={labelAlign}
      requiredMark={requiredMark}
      variant={variant}
      size={size}
      labelWrap={labelWrap}
      hasColon={hasColon}
      readOnly={readOnly}
      disabled={disabled}
      description={description}
      select={select}
      date={date}
      upload={upload}
      radioGroup={radioGroup}
      checkboxGroup={checkboxGroup}
      cascader={cascader}
      stepperOrientation={stepperOrientation}
    >
      <FormScope form={form} {...props}>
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

// Only visibility and labels live here; values and native errors always come from the native store,
// and server feedback from the form's one shared source.
function FormScope<Model>({
  form,
  children,
  className,
  style,
  ref,
  ...props
}: { form: TenonFormInstance<Model>; children: ReactNode } & ComponentProps<"form">) {
  const profile = useTenonFormConfig();
  const serverFeedback = useServerFeedback(form);
  const isPresentedFailure = useContext(TenonFormPresentedFailureContext);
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
  const [labelWidths, setLabelWidths] = useState<ReadonlyMap<string, number>>(new Map());
  const registerLabelWidth = useCallback((name: string, width: number) => {
    setLabelWidths((before) =>
      before.get(name) === width ? before : new Map(before).set(name, width),
    );
    return () => {
      setLabelWidths((before) => {
        if (!before.has(name)) {
          return before;
        }
        const next = new Map(before);
        next.delete(name);
        return next;
      });
    };
  }, []);
  // Before any row has measured, the project width avoids an empty label column.
  const autoLabelWidth =
    labelWidths.size > 0
      ? Math.min(Math.max(...labelWidths.values()), TENON_AUTO_LABEL_WIDTH_MAX)
      : DEFAULT_FORM_PRESENTATION.labelWidth;
  // Probes are read only when the form submits, so registering one never re-renders the form.
  const drafts = useRef(new Map<string, FieldDraftProbe>());
  const registerDraft = useCallback((name: string, probe: FieldDraftProbe) => {
    drafts.current.set(name, probe);
    return () => {
      if (drafts.current.get(name) === probe) {
        drafts.current.delete(name);
      }
    };
  }, []);
  const hasDraft = useCallback((name: string) => drafts.current.get(name)?.hasDraft() ?? false, []);
  // Asks every probe without reporting, so the answer leaves messages and focus untouched.
  const hasAnyDraft = useCallback(
    () => [...drafts.current.values()].some((probe) => probe.hasDraft()),
    [],
  );
  const getDraftError = useCallback((name: string) => drafts.current.get(name)?.getError?.(), []);
  // A failed submit through the form moves focus once the fields have rendered their errors.
  const [focusRequest, setFocusRequest] = useState<{
    form: HTMLFormElement;
    draftNames: ReadonlySet<string>;
  } | null>(null);
  useEffect(() => {
    if (focusRequest) {
      focusFirstError(focusRequest.form, focusRequest.draftNames);
    }
  }, [focusRequest]);
  // Check mounted control drafts before native validation can submit their stale model values.
  const checkDrafts = useCallback((names?: readonly string[]) => {
    const drafted = [...drafts.current].filter(
      ([name, probe]) => (!names || names.includes(name)) && probe.hasDraft(),
    );
    for (const [, probe] of drafted) {
      probe.reportDraft();
    }
    const draftNames = new Set(drafted.map(([name]) => name));
    if (draftNames.size && elementRef.current) {
      setFocusRequest({ form: elementRef.current, draftNames });
    }
    return draftNames;
  }, []);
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
  // A real reset retires late server continuations and their feedback before the native reset.
  const reset = useCallback(() => {
    serverFeedback.retire();
    form.reset();
    resetOwner.reset();
    setRevealed(new Set());
  }, [form, resetOwner, serverFeedback]);
  // Resolves which native attempt ran and whether the current attempt failed, so its owner can
  // position the failure before one focusErrors call. A draft stop has already requested its own
  // focus and starts no native attempt.
  const submitWithStatus = useCallback(async (): Promise<TenonFormSubmitStatus> => {
    if (checkDrafts().size > 0) {
      return { submissionAttempt: undefined, isFailed: false };
    }
    // A managed form's accepted attempt clears prior server feedback before native validation and
    // carries its own metadata, from the latest committed options, through it; a plain native form
    // submits unchanged.
    const attempt = serverFeedback.begin();
    const submission = attempt ? attempt.submission : form.handleSubmit();
    // Native submission counts its attempt synchronously, before it validates.
    const submissionAttempt = form.store.get().submissionAttempts;
    try {
      await submission;
    } catch (error) {
      // A plain form's native rejection skips its caller's positioning, so it asks for focus
      // before propagating.
      if (!attempt) {
        focusErrors();
      }
      throw error;
    }
    // A captured failure resolves as a native success; a retired attempt is no current failure.
    if (!attempt) {
      return { submissionAttempt, isFailed: !form.store.get().isSubmitSuccessful };
    }
    return {
      submissionAttempt,
      isFailed:
        attempt.isCurrent() &&
        (!form.store.get().isSubmitSuccessful || attempt.hasCapturedFailure()),
    };
  }, [form, checkDrafts, focusErrors, serverFeedback]);
  const submit = useCallback(async () => (await submitWithStatus()).isFailed, [submitWithStatus]);
  const scope = useMemo(
    () => ({
      store: form.store,
      serverFeedback,
      registerReset,
      registerPresentation,
      registerLabelWidth,
      autoLabelWidth,
      registerDraft,
      hasDraft,
      getDraftError,
      checkDrafts,
      hasAnyDraft,
      reset,
      submit,
      submitWithStatus,
      focusErrors,
      revealErrors,
    }),
    [
      form.store,
      serverFeedback,
      registerReset,
      registerPresentation,
      registerLabelWidth,
      autoLabelWidth,
      registerDraft,
      hasDraft,
      getDraftError,
      checkDrafts,
      hasAnyDraft,
      reset,
      submit,
      submitWithStatus,
      focusErrors,
      revealErrors,
    ],
  );
  const scopeStyle: CSSProperties & { "--form-control-height": string } = {
    "--form-control-height": TENON_FORM_CONTROL_HEIGHTS[profile.size],
    ...style,
  };
  return (
    <TenonFormContext.Provider value={scope}>
      <form
        {...props}
        ref={setElement}
        noValidate
        data-form-presentation=""
        data-form-variant={profile.variant}
        data-form-size={profile.size}
        className={cn("tenon-form-presentation", className)}
        style={scopeStyle}
        // A portalled descendant form bubbles here through React and owns its own submit/reset.
        onSubmit={(event) => {
          if (event.target !== event.currentTarget) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          void submit().then((isFailed) => {
            if (isFailed) {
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
  return (
    // While it has content, the summary can take focus after a failed submit.
    <div
      aria-live="polite"
      aria-atomic="true"
      data-slot="form-summary"
      tabIndex={hasSummary ? -1 : undefined}
    >
      {hasSummary && (
        <div className="mb-5 rounded-lg bg-destructive/8 px-3 py-2.5 text-sm">
          <p className="font-medium">{t("form.summary")}</p>
          <ul className="mt-1 grid gap-1">
            {rootMessages.map((message) => (
              <li key={message}>{message}</li>
            ))}
            {rows.map((entry) => (
              <li key={entry.name}>
                {entry.label}: {entry.feedback}
              </li>
            ))}
          </ul>
          {references.map(([key, error]) => (
            <ErrorReference key={key} error={error} />
          ))}
        </div>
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
