import { Field } from "@base-ui/react/field";
import type { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { cn } from "cn";
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  FORM_CONTROL_HEIGHTS,
  useFormPresentation,
} from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";

type FormFieldProps = Omit<ComponentProps<"div">, "children" | "ref"> & {
  label: string;
  labelId?: string;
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
  const { appearance } = useAppearance();
  const profile = useFormPresentation();
  const { t } = useTranslation(["common"]);
  const root = useRef<HTMLDivElement>(null);
  const labelText = useRef<HTMLSpanElement>(null);
  const tooltipActions = useRef<TooltipPrimitive.Root.Actions>(null);
  const [geometry, setGeometry] = useState({
    isStacked: false,
    isCoarse: false,
    isTruncated: false,
  });
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isFocusPopupDismissed, setIsFocusPopupDismissed] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  useEffect(() => {
    const element = root.current;
    if (!element) {
      return;
    }
    const media = window.matchMedia?.("(pointer: coarse)");
    // Measure this field, so a narrow dialog also stacks in a wide viewport and after font loading.
    function measure() {
      if (!element) {
        return;
      }
      const fieldStyles = getComputedStyle(element);
      const fontSize = Number.parseFloat(fieldStyles.fontSize) || 14;
      const width = element.getBoundingClientRect().width;
      const labelElement = element.querySelector<HTMLElement>(":scope > .tenon-form-label");
      const text = labelText.current;
      let naturalLabelWidth = 0;
      if (text) {
        // Only the label is measured unwrapped; allocated stacked width must not block recovery.
        const previousStyle = text.getAttribute("style");
        text.style.position = "absolute";
        text.style.width = "max-content";
        text.style.whiteSpace = "nowrap";
        naturalLabelWidth = text.scrollWidth;
        if (previousStyle === null) {
          text.removeAttribute("style");
        } else {
          text.setAttribute("style", previousStyle);
        }
      }
      const adornments = labelElement?.querySelectorAll<HTMLElement>(
        ":scope > [data-form-mark], :scope > [data-form-colon-mark]",
      );
      for (const adornment of adornments ?? []) {
        naturalLabelWidth += adornment.getBoundingClientRect().width;
      }
      naturalLabelWidth +=
        (Number.parseFloat(labelElement ? getComputedStyle(labelElement).columnGap : "0") || 0) *
        (adornments?.length ?? 0);
      let controlMinimum = fontSize * 13;
      // Respect declared minima without treating the currently allocated control width as a minimum.
      const controls = element.querySelectorAll<HTMLElement>(
        ".tenon-form-control-group, .tenon-form-control-group > *, .tenon-form-control-group :is([data-slot=input], [data-slot=select-trigger], [data-form-control], [data-slot=input-group])",
      );
      for (const control of controls) {
        const minimum = getComputedStyle(control).minWidth;
        if (minimum.endsWith("px")) {
          controlMinimum = Math.max(controlMinimum, Number.parseFloat(minimum) || 0);
        }
      }
      const labelWidth = profile.layout === "horizontal" ? profile.labelWidth : naturalLabelWidth;
      const gap = Number.parseFloat(fieldStyles.columnGap) || 0;
      const isStacked =
        profile.layout !== "vertical" && width > 0 && width < labelWidth + gap + controlMinimum;
      const isCoarse = media?.matches ?? false;
      const isTruncated =
        (labelText.current?.scrollWidth ?? 0) > (labelText.current?.clientWidth ?? 0);
      if (isStacked || isCoarse || profile.labelWrap !== "ellipsis" || !isTruncated) {
        setIsPopupOpen(false);
      }
      setGeometry({ isStacked, isCoarse, isTruncated });
    }
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    if (labelText.current) {
      observer?.observe(labelText.current);
    }
    window.addEventListener("resize", measure);
    media?.addEventListener("change", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      media?.removeEventListener("change", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [
    profile.layout,
    profile.labelWidth,
    profile.labelWrap,
    profile.requiredMark,
    profile.hasColon,
    profile.size,
    required,
    label,
    t,
    appearance.themeProfile,
    appearance.fontSize,
  ]);
  const effectiveLayout = geometry.isStacked ? "stacked" : profile.layout;
  const effectiveWrap = geometry.isStacked || geometry.isCoarse ? "wrap" : profile.labelWrap;
  const hasColon =
    profile.hasColon && (effectiveLayout === "horizontal" || effectiveLayout === "inline");
  const hasFullNamePopup = effectiveWrap === "ellipsis" && geometry.isTruncated;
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
      <div
        className="tenon-form-control-group"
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
