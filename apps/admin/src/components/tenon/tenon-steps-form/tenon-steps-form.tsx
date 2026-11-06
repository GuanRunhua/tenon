import type {
  DeepKeys,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { getBy, useSelector } from "@tanstack/react-form";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentProps, ReactNode, Ref, ReactElement } from "react";
import { useTranslation } from "react-i18next";

import type { FormSubmissionToken } from "#/components/tenon/tenon-form/factories/form-submission.factory.ts";
import { useTenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import {
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { TenonFormDraftStep } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonFormInstance,
  TenonFormUnsavedChangesWarning,
} from "#/components/tenon/tenon-form/tenon-form.tsx";
import { runOwnedFormEvent } from "#/components/tenon/tenon-form/utils/owned-form-event.util.ts";
import { Button } from "#/components/ui/button.tsx";

export type TenonStepsFormHandle<Result = undefined> = {
  next: () => Promise<boolean>;
  previous: () => boolean;
  goTo: (stepId: string) => Promise<boolean>;
  submit: () => Promise<void>;
  reset: () => boolean;
  prepareSuccess: () => ((result?: Result) => Promise<boolean>) | undefined;
};

export type TenonStepsFormSuccess<Model, Result> = {
  values: Model;
  result: Result | undefined;
};

export type TenonStepsFormActions<Model, Result> = TenonStepsFormHandle<Result> & {
  values: Model;
  currentStepId: string;
  isFirstStep: boolean;
  isLastStep: boolean;
  isChecking: boolean;
  isSubmitting: boolean;
  isCompleted: boolean;
  readOnly: boolean;
  disabled: boolean;
};

export type TenonFormStep<Model> = {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  fields?: readonly DeepKeys<Model>[];
  render: (context: { values: Model }) => ReactNode;
};

export type TenonStepsFormProps<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
  Result,
> = Omit<
  ComponentProps<"form">,
  keyof TenonFormConfig | "children" | "onSubmit" | "onReset" | "ref"
> &
  TenonFormConfig & {
    form: ReactFormExtendedApi<
      Model,
      FormOnMount,
      FormOnChange,
      FormOnChangeAsync,
      FormOnBlur,
      FormOnBlurAsync,
      FormOnSubmit,
      FormOnSubmitAsync,
      FormOnDynamic,
      FormOnDynamicAsync,
      FormOnServer,
      SubmitMeta
    >;
    steps: readonly TenonFormStep<NoInfer<Model>>[];
    stepperOrientation?: "horizontal" | "vertical";
    readOnly?: boolean;
    disabled?: boolean;
    // TenonForm's page protection; the success state reads clean until a reset resumes editing.
    warnWhenUnsavedChanges?: TenonFormUnsavedChangesWarning;
    renderActions?: (context: TenonStepsFormActions<NoInfer<Model>, NoInfer<Result>>) => ReactNode;
    renderSuccess?: (
      context: TenonStepsFormSuccess<NoInfer<Model>, NoInfer<Result>> &
        Pick<TenonStepsFormHandle<Result>, "reset">,
    ) => ReactNode;
    onSuccess?: (
      context: TenonStepsFormSuccess<NoInfer<Model>, NoInfer<Result>>,
    ) => void | Promise<void>;
    ref?: Ref<TenonStepsFormHandle<Result>>;
  };

// The original native instance remains the only validation and business submission owner.
export function TenonStepsForm<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
  Result = undefined,
>(
  props: TenonStepsFormProps<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta,
    Result
  >,
): ReactElement {
  const {
    form,
    steps,
    ref,
    renderActions,
    renderSuccess,
    onSuccess,
    onKeyDown,
    onSubmitCapture,
    onResetCapture,
    ...presentation
  } = props;
  const actions = useRef<(TenonStepsFormHandle<Result> & { enter: () => Promise<void> }) | null>(
    null,
  );
  useImperativeHandle(
    ref,
    () => ({
      next: () => actions.current?.next() ?? Promise.resolve(false),
      previous: () => actions.current?.previous() ?? false,
      goTo: (id) => actions.current?.goTo(id) ?? Promise.resolve(false),
      submit: () => actions.current?.submit() ?? Promise.resolve(),
      reset: () => actions.current?.reset() ?? false,
      prepareSuccess: () => actions.current?.prepareSuccess(),
    }),
    [],
  );
  return (
    <TenonForm
      form={form}
      {...presentation}
      // React events from a caller's portal, such as a Dialog in a step, keep their own handling.
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (
          event.defaultPrevented ||
          event.key !== "Enter" ||
          event.nativeEvent.isComposing ||
          !(event.target instanceof HTMLElement) ||
          !event.currentTarget.contains(event.target) ||
          // Multiline text, buttons, links, disclosure summaries and editable content own Enter.
          event.target.isContentEditable ||
          event.target.closest("textarea, button, a[href], summary")
        ) {
          return;
        }
        event.preventDefault();
        void actions.current?.enter();
      }}
      onSubmitCapture={(event) => {
        runOwnedFormEvent(event, onSubmitCapture, () => {
          void actions.current?.submit();
        });
      }}
      onResetCapture={(event) => {
        runOwnedFormEvent(event, onResetCapture, () => {
          actions.current?.reset();
        });
      }}
    >
      <StepsWorkflow
        form={form}
        steps={steps}
        ref={actions}
        renderActions={renderActions}
        renderSuccess={renderSuccess}
        onSuccess={onSuccess}
      />
    </TenonForm>
  );
}

// The private workflow reads public native operations without narrowing the public Form signature.
type WorkflowForm<Model> = TenonFormInstance<Model> & {
  validateField: (name: DeepKeys<Model>, cause: "submit") => unknown;
  getFieldMeta: (
    name: DeepKeys<Model>,
  ) => { errors: readonly unknown[]; isTouched: boolean } | undefined;
};
// Retiring an owner settles its navigation even if native teardown cancels a validator timer.
function createLifetime() {
  let retire = () => {};
  const promise = new Promise<void>((resolve) => {
    retire = resolve;
  });
  return { promise, retire };
}

type Attempt<Model> = {
  values: Model;
  retired: boolean;
  issued: boolean;
  acknowledged: boolean;
  // The submission this attempt started; set once submit() returns, before business code runs.
  token: FormSubmissionToken | undefined;
  notification?: Promise<void>;
};

// Synchronous interaction guards and lifetime identity belong to this one mounted workflow.
function createWorkflowOwner<Model>(form: WorkflowForm<Model>) {
  let mounted = true;
  let pending = false;
  let completed = false;
  let current = 0;
  let reached = 0;
  let topology: string | undefined;
  let attempt: Attempt<Model> | undefined;
  let lifetime = createLifetime();
  return {
    form,
    assertTopology(next: string) {
      if (topology !== undefined && topology !== next) {
        throw new Error("TenonStepsForm step IDs and field ownership must remain fixed");
      }
      topology = next;
    },
    mount() {
      mounted = true;
      lifetime = createLifetime();
    },
    retire() {
      mounted = false;
      lifetime.retire();
      if (attempt) {
        attempt.retired = true;
      }
    },
    isMounted: () => mounted,
    isPending: () => pending,
    isCompleted: () => completed,
    complete() {
      completed = true;
    },
    getCurrent: () => current,
    getReached: () => reached,
    getAttempt: () => attempt,
    getLifetime: () => lifetime.promise,
    move(target: number) {
      current = target;
      reached = Math.max(reached, target);
    },
    start(next: Attempt<Model>) {
      pending = true;
      attempt = next;
    },
    settle() {
      pending = false;
    },
    reset() {
      current = 0;
      reached = 0;
      attempt = undefined;
      completed = false;
    },
  };
}

// Workflow state never mirrors native values or errors; mounted panels only change presentation.
function StepsWorkflow<Model, Result>({
  form,
  steps,
  ref,
  renderActions,
  renderSuccess,
  onSuccess,
}: {
  form: WorkflowForm<Model>;
  steps: readonly TenonFormStep<Model>[];
  ref: Ref<TenonStepsFormHandle<Result> & { enter: () => Promise<void> }>;
  renderActions?: (context: TenonStepsFormActions<Model, Result>) => ReactNode;
  renderSuccess?: (
    context: TenonStepsFormSuccess<Model, Result> & Pick<TenonStepsFormHandle<Result>, "reset">,
  ) => ReactNode;
  onSuccess?: (context: TenonStepsFormSuccess<Model, Result>) => void | Promise<void>;
}) {
  const scope = useTenonFormScope(form.store);
  const config = useTenonFormConfig();
  const { t } = useTranslation(["common"]);
  const values = useSelector(form.store, (state) => state.values);
  const topology = JSON.stringify(steps.map(({ id, fields }) => [id, fields ?? []]));
  const owner = useMemo(() => createWorkflowOwner(form), [form]);
  owner.assertTopology(topology);
  const ids = new Set<string>();
  const fields = new Set<string>();
  for (const step of steps) {
    if (!step.id || ids.has(step.id)) {
      throw new Error("TenonStepsForm requires unique nonempty step IDs");
    }
    ids.add(step.id);
    for (const name of step.fields ?? []) {
      if (
        [...fields].some(
          (previous) =>
            name === previous ||
            name.startsWith(`${previous}.`) ||
            name.startsWith(`${previous}[`) ||
            previous.startsWith(`${name}.`) ||
            previous.startsWith(`${name}[`),
        )
      ) {
        throw new Error(`TenonStepsForm overlapping field ownership: ${name}`);
      }
      fields.add(name);
    }
  }
  if (!steps.length) {
    throw new Error("TenonStepsForm requires at least one step");
  }
  const [view, setView] = useState<{
    owner: typeof owner;
    current: number;
    focusHeading?: boolean;
    completedSteps?: readonly number[];
    checking: boolean;
    submitting: boolean;
    success?: TenonStepsFormSuccess<Model, Result>;
  }>({ owner, current: 0, checking: false, submitting: false });
  if (view.owner !== owner) {
    setView({ owner, current: 0, checking: false, submitting: false });
  }
  const current = view.owner === owner ? view.current : 0;
  const success = view.owner === owner ? view.success : undefined;
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    owner.mount();
    return () => owner.retire();
  }, [owner]);
  useEffect(() => {
    for (const [name, field] of Object.entries<unknown>(form.fieldInfo)) {
      if (
        field &&
        typeof field === "object" &&
        "instance" in field &&
        field.instance &&
        !fields.has(name)
      ) {
        throw new Error(`TenonStepsForm missing field owner: ${name}`);
      }
    }
  });
  useEffect(() => {
    if (view.focusHeading) {
      heading.current?.focus();
    }
  }, [current, view.focusHeading]);
  // Editing a step's fields retires its own and every later completion mark.
  const retireCompletion = useEffectEvent((previous: Model, next: Model) => {
    const changed = steps.findIndex((step) =>
      step.fields?.some((name) => !Object.is(getBy(previous, name), getBy(next, name))),
    );
    if (changed >= 0) {
      setView((before) => ({
        ...before,
        completedSteps: before.completedSteps?.filter((index) => index < changed),
      }));
    }
  });
  // One subscription per binding, so an inline steps list never drops a change between renders.
  useEffect(() => {
    let previous = form.store.get().values;
    const subscription = form.store.subscribe(() => {
      const next = form.store.get().values;
      if (previous !== next) {
        retireCompletion(previous, next);
        previous = next;
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);
  // A page tab draft records the shown step and returns to it when the draft replays, skipping the
  // step checks: the replayed values are the user's own, and nothing is announced or focused.
  const stepDraft = useRef<TenonFormDraftStep | undefined>(undefined);
  useLayoutEffect(() => {
    stepDraft.current = {
      read: () => (owner.isCompleted() ? undefined : steps[owner.getCurrent()]?.id),
      restore: (id) => {
        const target = steps.findIndex((step) => step.id === id);
        if (target <= 0 || !owner.isMounted() || owner.isPending() || owner.isCompleted()) {
          return;
        }
        owner.move(target);
        setView((previous) => ({
          ...previous,
          current: target,
          focusHeading: false,
          completedSteps: Array.from({ length: target }, (_, index) => index),
        }));
      },
    };
  });
  const { registerDraftStep } = scope;
  useLayoutEffect(
    () =>
      registerDraftStep({
        read: () => stepDraft.current?.read(),
        restore: (id) => stepDraft.current?.restore(id),
      }),
    [registerDraftStep],
  );
  // Synchronous refs close the gap before disabled attributes and portals have rerendered.
  function canNavigate() {
    return owner.isMounted() && !owner.isPending() && !owner.isCompleted() && !config.disabled;
  }
  function move(target: number, focusHeading = true) {
    owner.move(target);
    setView((previous) => ({ ...previous, current: target, focusHeading }));
  }
  // Value replacement and touched retirement invalidate the operation without patching native validation.
  function observe(attempt: Attempt<Model>, names: readonly DeepKeys<Model>[]) {
    const touched = new Set(names.filter((name) => form.getFieldMeta(name)?.isTouched));
    return form.store.subscribe(() => {
      if (form.store.get().values !== attempt.values) {
        attempt.retired = true;
      }
      for (const name of names) {
        if (form.getFieldMeta(name)?.isTouched) {
          touched.add(name);
        } else if (touched.has(name)) {
          attempt.retired = true;
        }
      }
    });
  }
  function isFresh(attempt: Attempt<Model>) {
    return (
      owner.isMounted() &&
      owner.getAttempt() === attempt &&
      !attempt.retired &&
      form.store.get().values === attempt.values
    );
  }
  // A final failure belongs to the first step owning a native error or an applicable server issue;
  // root and unregistered issues have no owning step.
  function findFailedStep() {
    const serverFields = scope.serverFeedback.get().fields;
    return steps.findIndex((step) =>
      step.fields?.some(
        (name) => serverFields.has(name) || Boolean(form.getFieldMeta(name)?.errors.length),
      ),
    );
  }
  async function goTo(id: string, allowNext = false) {
    const target = steps.findIndex((step) => step.id === id);
    if (
      !canNavigate() ||
      target < 0 ||
      target === owner.getCurrent() ||
      (!config.readOnly &&
        target > owner.getReached() &&
        !(allowNext && target === owner.getCurrent() + 1))
    ) {
      return false;
    }
    if (target < owner.getCurrent() || config.readOnly) {
      move(target);
      return true;
    }
    const names = steps[owner.getCurrent()]?.fields ?? [];
    if (scope.checkDrafts(names).size) {
      return false;
    }
    const attempt: Attempt<Model> = {
      values: form.store.get().values,
      retired: false,
      issued: false,
      acknowledged: false,
      token: undefined,
    };
    owner.start(attempt);
    setView((previous) => ({ ...previous, checking: true }));
    const subscription = observe(attempt, names);
    try {
      for (const name of names) {
        await Promise.race([form.validateField(name, "submit"), owner.getLifetime()]);
        if (!isFresh(attempt)) {
          return false;
        }
      }
      if (
        names.some((name) => form.getFieldMeta(name)?.errors.length) ||
        scope.checkDrafts(names).size
      ) {
        scope.revealErrors(names);
        return false;
      }
      const completedIndex = owner.getCurrent();
      setView((previous) => ({
        ...previous,
        completedSteps: [...new Set([...(previous.completedSteps ?? []), completedIndex])],
      }));
      move(target);
      return true;
    } finally {
      subscription.unsubscribe();
      if (owner.isMounted() && owner.getAttempt() === attempt) {
        owner.settle();
        setView((previous) => ({ ...previous, checking: false }));
      }
    }
  }
  const handle: TenonStepsFormHandle<Result> = {
    next: () => {
      const next = steps[owner.getCurrent() + 1];
      return next ? goTo(next.id, true) : Promise.resolve(false);
    },
    previous: () => {
      if (!canNavigate() || owner.getCurrent() === 0) {
        return false;
      }
      move(owner.getCurrent() - 1);
      return true;
    },
    goTo,
    reset: () => {
      if (!owner.isMounted() || owner.isPending()) {
        return false;
      }
      const attempt = owner.getAttempt();
      if (attempt) {
        attempt.retired = true;
      }
      owner.reset();
      scope.reset();
      setView({ owner, current: 0, checking: false, submitting: false });
      return true;
    },
    submit: async () => {
      if (!canNavigate() || config.readOnly || owner.getCurrent() !== steps.length - 1) {
        return;
      }
      // Reached-step jumps can leave an unfinished draft in an inactive panel.
      const draftNames = scope.checkDrafts();
      if (draftNames.size) {
        const failed = steps.findIndex((step) => step.fields?.some((name) => draftNames.has(name)));
        if (failed >= 0) {
          move(failed, false);
        }
        scope.focusErrors(draftNames);
        return;
      }
      const attempt: Attempt<Model> = {
        values: form.store.get().values,
        retired: false,
        issued: false,
        acknowledged: false,
        token: undefined,
      };
      owner.start(attempt);
      setView((previous) => ({ ...previous, submitting: true }));
      const names = steps.flatMap((step) => [...(step.fields ?? [])]);
      const subscription = observe(attempt, names);
      // A plain form's business code may write native field errors and resolve without the
      // receipt, so every unacknowledged plain attempt is positioned; a managed one only on failure.
      const isManaged = scope.serverFeedback.isManaged();
      try {
        const submission = scope.submit();
        attempt.token = submission.token;
        const isFailed = (await submission.result) === "failed";
        // The receipt already reports a notification failure to business code; only await settling.
        await attempt.notification?.catch(() => undefined);
        // Only this live, unacknowledged attempt positions its failure: the owning step activates
        // first, then the Form focuses once. A failure without an owning step stays here with the
        // summary. Native submit success is not persistence; only the receipt completes.
        if ((isFailed || !isManaged) && isFresh(attempt) && !attempt.acknowledged) {
          const failed = findFailedStep();
          if (failed >= 0) {
            move(failed, false);
          }
          scope.focusErrors();
        }
      } finally {
        subscription.unsubscribe();
        if (owner.isMounted() && owner.getAttempt() === attempt) {
          owner.settle();
          setView((previous) => ({ ...previous, submitting: false }));
        }
      }
    },
    prepareSuccess: () => {
      const attempt = owner.getAttempt();
      if (
        !attempt ||
        !owner.isPending() ||
        !isFresh(attempt) ||
        attempt.issued ||
        !scope.isCurrentSubmission(attempt.token)
      ) {
        return undefined;
      }
      attempt.issued = true;
      const submitted = form.store.get().values;
      return async (result) => {
        if (!isFresh(attempt) || attempt.acknowledged) {
          return false;
        }
        attempt.acknowledged = true;
        owner.complete();
        // The acknowledged write leaves nothing unsaved, so page protection releases the form.
        scope.markSettled();
        // The write is acknowledged, so a later business failure, such as a rejected notification,
        // is not feedback about it: retiring the managed attempt keeps it out of server feedback.
        scope.serverFeedback.retire();
        const context = { values: submitted, result };
        setView((previous) => ({ ...previous, success: context }));
        attempt.notification = Promise.resolve().then(() => onSuccess?.(context));
        await attempt.notification;
        return true;
      };
    },
  };
  useImperativeHandle(ref, () => ({
    ...handle,
    enter: async () => {
      if (owner.getCurrent() === steps.length - 1) {
        await handle.submit();
      } else {
        await handle.next();
      }
    },
  }));
  // Status reflects the actual owned operation, with no artificial timing.
  function getActionLabel() {
    if (success) {
      return t("form.steps.completed");
    }
    if (view.checking) {
      return t("form.steps.checking");
    }
    if (view.submitting) {
      return t("form.steps.submitting");
    }
    return current === steps.length - 1 ? t("form.steps.submit") : t("form.steps.next");
  }
  const locked = owner.isPending() || Boolean(success);
  const activeStep = steps[current];
  return success && renderSuccess ? (
    <div className="tenon-steps-success">{renderSuccess({ ...success, reset: handle.reset })}</div>
  ) : (
    <div
      className="tenon-steps-form"
      data-slot="steps-form"
      data-orientation={config.stepperOrientation}
    >
      <div className="tenon-steps-compact">
        <div className="tenon-steps-compact-row">
          {/* The body heading stays the step's one heading and focus target in every layout. */}
          <strong className="tenon-steps-compact-title">{activeStep?.title}</strong>
          <span className="tenon-steps-count">
            {t("form.steps.count", { current: current + 1, total: steps.length })}
          </span>
        </div>
        <nav className="tenon-steps-segments" aria-label={t("form.steps.navigation")}>
          {steps.map((step, index) => (
            <button
              key={step.id}
              type="button"
              aria-label={
                typeof step.title === "string"
                  ? step.title
                  : t("form.steps.step", { number: index + 1 })
              }
              aria-current={index === current ? "step" : undefined}
              data-state={view.completedSteps?.includes(index) ? "completed" : "upcoming"}
              disabled={!canNavigate() || (!config.readOnly && index > owner.getReached())}
              onClick={() => {
                void handle.goTo(step.id);
              }}
            >
              <span />
            </button>
          ))}
        </nav>
      </div>
      <div className="tenon-steps-grid">
        <nav className="tenon-steps-nav" aria-label={t("form.steps.navigation")}>
          <ol>
            {steps.map((step, index) => (
              <li key={step.id}>
                <button
                  type="button"
                  aria-current={index === current ? "step" : undefined}
                  data-completed={view.completedSteps?.includes(index) ?? false}
                  disabled={!canNavigate() || (!config.readOnly && index > owner.getReached())}
                  onClick={() => {
                    void handle.goTo(step.id);
                  }}
                >
                  <span className="tenon-step-number" aria-hidden="true">
                    {view.completedSteps?.includes(index) ? "✓" : index + 1}
                  </span>
                  <span className="tenon-step-label">{step.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="tenon-steps-body">
          <h2 className="tenon-steps-heading" tabIndex={-1} ref={heading}>
            {activeStep?.title}
          </h2>
          {activeStep?.description && (
            <div className="tenon-steps-description">{activeStep.description}</div>
          )}
          {steps.map((step, index) => (
            <TenonFormStepContext.Provider
              key={step.id}
              value={{
                isActive: index === current,
                isLocked: locked,
                disablesWhenLocked: true,
                canInteract: () =>
                  owner.isMounted() &&
                  !owner.isPending() &&
                  !owner.isCompleted() &&
                  owner.getCurrent() === index,
                ownsField: (name) => step.fields?.some((field) => field === name) ?? false,
              }}
            >
              <fieldset
                hidden={index !== current}
                inert={index !== current || locked}
                disabled={locked}
                className="tenon-steps-panel"
                data-step-id={step.id}
              >
                {step.render({ values })}
              </fieldset>
            </TenonFormStepContext.Provider>
          ))}
          {renderActions ? (
            renderActions({
              ...handle,
              values,
              currentStepId: activeStep?.id ?? "",
              isFirstStep: current === 0,
              isLastStep: current === steps.length - 1,
              isChecking: view.checking,
              isSubmitting: view.submitting,
              isCompleted: Boolean(success),
              readOnly: config.readOnly,
              disabled: config.disabled,
            })
          ) : (
            <div className="tenon-steps-actions">
              <Button
                type="button"
                variant="outline"
                disabled={!canNavigate() || current === 0}
                onClick={() => handle.previous()}
              >
                {t("form.steps.previous")}
              </Button>
              {(!config.readOnly || current < steps.length - 1) && (
                <Button
                  type="button"
                  className="tenon-steps-primary"
                  aria-busy={view.checking || view.submitting}
                  disabled={!canNavigate()}
                  onClick={() => {
                    void (current === steps.length - 1 ? handle.submit() : handle.next());
                  }}
                >
                  {(view.checking || view.submitting) && (
                    <span
                      aria-hidden="true"
                      className="tenon-steps-busy animate-spin motion-reduce:animate-none"
                    />
                  )}
                  {getActionLabel()}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
