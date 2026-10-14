import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { useCallback, useMemo, useState } from "react";
import type { ComponentProps, ReactNode, CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";

import { TenonFormConfigProvider } from "./components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import {
  TENON_AUTO_LABEL_WIDTH_MAX,
  TENON_FORM_CONTROL_HEIGHTS,
} from "./constants/tenon-form-config.constants.ts";
import { useTenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import type { TenonFormConfig } from "./hooks/use-tenon-form-config.ts";
import { TenonFormContext } from "./hooks/use-tenon-form-scope.ts";
import type { FieldPresentation } from "./hooks/use-tenon-form-scope.ts";
import { getSummaryContent, isSameSummaryContent } from "./utils/form-summary.util.ts";

type TenonFormState<Model> = {
  values: Model;
  submissionAttempts: number;
  errorMap: unknown;
  fieldMeta: unknown;
};
// The semantic root reads only native submission/feedback; the bound family retains full validator types.
export type TenonFormInstance<Model> = {
  store: {
    get: () => TenonFormState<Model>;
    subscribe: (listener: (state: TenonFormState<Model>) => void) => { unsubscribe: () => void };
  };
  handleSubmit: () => Promise<void>;
  reset: (values?: Model) => void;
};
type TenonFormProps<Model> = Omit<ComponentProps<"form">, "onSubmit" | "onReset" | "children"> &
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
    >
      <FormScope form={form} {...props}>
        {children}
      </FormScope>
    </TenonFormConfigProvider>
  );
}

// Only visibility and labels live here; values and errors always come from the native store.
function FormScope<Model>({
  form,
  children,
  className,
  style,
  ...props
}: { form: TenonFormInstance<Model>; children: ReactNode } & ComponentProps<"form">) {
  const profile = useTenonFormConfig();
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
  const scope = useMemo(
    () => ({ store: form.store, registerPresentation, registerLabelWidth, autoLabelWidth }),
    [form.store, registerPresentation, registerLabelWidth, autoLabelWidth],
  );
  const scopeStyle: CSSProperties & { "--form-control-height": string } = {
    "--form-control-height": TENON_FORM_CONTROL_HEIGHTS[profile.size],
    ...style,
  };
  return (
    <TenonFormContext.Provider value={scope}>
      <form
        {...props}
        noValidate
        data-form-presentation=""
        data-form-variant={profile.variant}
        data-form-size={profile.size}
        className={cn("tenon-form-presentation", className)}
        style={scopeStyle}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
        onReset={(event) => {
          event.preventDefault();
          form.reset();
        }}
      >
        <FormSummary form={form} presentations={presentations} />
        {children}
      </form>
    </TenonFormContext.Provider>
  );
}

// Hidden/unrendered/root failures remain actionable without repeating visible fields' feedback.
function FormSummary<Model>({
  form,
  presentations,
}: {
  form: TenonFormInstance<Model>;
  presentations: ReadonlyMap<string, FieldPresentation>;
}) {
  const { t } = useTranslation(["common"]);
  // Select the rendered feedback, so edits that keep the same issues do not re-render the summary.
  const { rootMessages, rows, references } = useSelector(
    form.store,
    (state) => getSummaryContent(state, presentations, t),
    { compare: isSameSummaryContent },
  );
  return (
    <div aria-live="polite" aria-atomic="true" data-slot="form-summary">
      {(rows.length > 0 || rootMessages.length > 0) && (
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
