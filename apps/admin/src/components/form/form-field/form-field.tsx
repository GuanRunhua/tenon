import { Field } from "@base-ui/react/field";
import { cn } from "cn";
import { useId } from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  FORM_CONTROL_HEIGHTS,
  useFormPresentation,
} from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

import { useFormFieldLayout } from "./hooks/use-form-field-layout.ts";

type FormFieldProps = Omit<ComponentProps<"div">, "children" | "ref"> & {
  label: string;
  labelId?: string;
  labelAction?: ReactNode;
  /** Full semantic name when a compact visible label needs its owning field/column context. */
  accessibleLabel?: string;
  error?: ReactNode;
  required: boolean;
  children: ReactNode;
  invalid?: boolean;
  disabled?: boolean;
  /** Compound pickers keep their internal choice labels and receive a labelled group. */
  isGroup?: boolean;
};

// Requiredness is declared from the owner's actual validation rule, never from its current value.
export function FormField({
  label,
  labelAction,
  labelId: explicitLabelId,
  accessibleLabel,
  error,
  "aria-describedby": describedBy,
  required,
  children,
  className,
  style,
  invalid,
  disabled,
  isGroup = false,
  ...props
}: FormFieldProps) {
  const generatedLabelId = useId();
  const labelId = explicitLabelId ?? generatedLabelId;
  const requiredDescriptionId = `${generatedLabelId}-required`;
  const errorId = `${generatedLabelId}-error`;
  const profile = useFormPresentation();
  const { t } = useTranslation(["common"]);
  const {
    root,
    labelText,
    tooltipActions,
    effectiveLayout,
    effectiveWrap,
    hasColon,
    hasFullNamePopup,
    isPopupOpen,
    setIsPopupOpen,
    isFocusPopupDismissed,
    setIsFocusPopupDismissed,
    hasFocus,
    setHasFocus,
  } = useFormFieldLayout(profile, label, required);
  let mark: string | undefined;
  if (profile.requiredMark === "tag") {
    mark = t(required ? "form.required" : "form.optional");
  } else if (profile.requiredMark === "optional" && !required) {
    mark = t("form.optional");
  } else if (profile.requiredMark === "default" && required) {
    mark = "*";
  }
  const fieldStyle: CSSProperties & {
    "--form-label-width": string;
    "--form-control-height": string;
  } = {
    "--form-label-width": `${profile.labelWidth}px`,
    "--form-control-height": FORM_CONTROL_HEIGHTS[profile.size],
    ...style,
  };
  // Compound groups must not register a Field label/description on every nested choice control.
  const Container = isGroup ? "div" : Field.Root;
  const Label = isGroup ? "div" : Field.Label;
  const RequiredDescription = isGroup ? "span" : Field.Description;
  const fieldState = isGroup ? {} : { invalid, disabled };
  const fieldLabel = (
    <Label id={labelId} className="tenon-form-label">
      <Tooltip
        actionsRef={tooltipActions}
        disabled={!hasFullNamePopup}
        open={hasFullNamePopup && (isPopupOpen || (hasFocus && !isFocusPopupDismissed))}
        onOpenChange={(open, details) => {
          setIsPopupOpen(open);
          if (!open && details.reason !== "trigger-hover") {
            setIsFocusPopupDismissed(true);
          }
        }}
      >
        <TooltipTrigger render={<span />} className="tenon-form-label-text" delay={0}>
          <span
            ref={labelText}
            data-form-label-name=""
            aria-hidden={accessibleLabel ? true : undefined}
          >
            {label}
          </span>
        </TooltipTrigger>
        {hasFullNamePopup && <TooltipContent>{label}</TooltipContent>}
      </Tooltip>
      {accessibleLabel && <span className="sr-only">{accessibleLabel}</span>}
      {mark && (
        <span data-form-mark="" data-tag={profile.requiredMark === "tag"} aria-hidden="true">
          {mark}
        </span>
      )}
      {profile.hasColon && (
        <span data-form-colon-mark="" aria-hidden="true">
          :
        </span>
      )}
    </Label>
  );
  return (
    <Container
      {...props}
      {...fieldState}
      aria-describedby={isGroup ? undefined : describedBy}
      ref={root}
      data-form-field=""
      data-form-layout={profile.layout}
      data-form-effective-layout={effectiveLayout}
      data-form-label-align={profile.labelAlign}
      data-form-variant={profile.variant}
      data-form-size={profile.size}
      data-form-wrap={profile.labelWrap}
      data-form-effective-wrap={effectiveWrap}
      data-form-colon={String(profile.hasColon)}
      data-form-effective-colon={String(hasColon)}
      data-form-required={String(required)}
      className={cn("tenon-form-field", className)}
      style={fieldStyle}
      onKeyDownCapture={(event) => {
        // Consume discovery Escape before the containing dialog can discard a dirty draft.
        if (
          event.key === "Escape" &&
          !event.nativeEvent.isComposing &&
          event.target instanceof Node &&
          event.currentTarget.contains(event.target) &&
          event.currentTarget.contains(event.currentTarget.ownerDocument.activeElement) &&
          hasFullNamePopup &&
          (isPopupOpen || (hasFocus && !isFocusPopupDismissed))
        ) {
          event.preventDefault();
          event.stopPropagation();
          tooltipActions.current?.close();
        }
        props.onKeyDownCapture?.(event);
      }}
      onFocusCapture={(event) => {
        if (event.currentTarget.contains(event.target)) {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsFocusPopupDismissed(false);
          }
          setHasFocus(true);
        }
        props.onFocusCapture?.(event);
      }}
      onBlurCapture={(event) => {
        if (
          event.currentTarget.contains(event.target) &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setHasFocus(false);
          setIsFocusPopupDismissed(false);
        }
        props.onBlurCapture?.(event);
      }}
    >
      {labelAction !== undefined ? (
        <div className="tenon-form-label-region tenon-form-label-with-action">
          {fieldLabel}
          {labelAction}
        </div>
      ) : (
        fieldLabel
      )}
      <div
        className="tenon-form-control-group grid min-w-0 gap-2"
        role={isGroup ? "group" : undefined}
        aria-labelledby={isGroup ? labelId : undefined}
        aria-invalid={isGroup ? invalid : undefined}
        aria-disabled={isGroup ? disabled : undefined}
        aria-describedby={
          isGroup
            ? [
                required ? requiredDescriptionId : undefined,
                describedBy,
                error ? errorId : undefined,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            : undefined
        }
      >
        {children}
        {error &&
          (isGroup ? (
            <p id={errorId} className="text-sm text-destructive">
              {error}
            </p>
          ) : (
            <Field.Error id={errorId} match className="text-sm text-destructive">
              {error}
            </Field.Error>
          ))}
        {required && (
          <RequiredDescription id={requiredDescriptionId} className="sr-only">
            {t("form.required")}
          </RequiredDescription>
        )}
      </div>
    </Container>
  );
}
