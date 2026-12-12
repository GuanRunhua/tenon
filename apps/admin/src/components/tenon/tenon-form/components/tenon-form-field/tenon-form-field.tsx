import { RiInformationLine } from "@remixicon/react";
import { cn } from "cn";
import { isValidElement, useEffect, useId, useState } from "react";
import type { ReactNode, CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { useFormFieldLayout } from "#/components/form/form-field/hooks/use-form-field-layout.ts";
import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { Field, FieldLabel, FieldDescription, FieldError } from "#/components/ui/field.tsx";
import { Popover, PopoverTrigger, PopoverContent } from "#/components/ui/popover.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

import { TENON_FORM_CONTROL_HEIGHTS } from "../../constants/tenon-form-config.constants.ts";
import { useTenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import type { TenonFormConfig, TenonDescriptionConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import { resolveDescriptionConfig } from "../../utils/description-config.util.ts";
import {
  getTenonFieldErrors,
  getTenonFieldFeedback,
  getTenonServerFeedback,
} from "../../utils/form-feedback.util.ts";
import { focusFormControl } from "../../utils/form-focus.util.ts";
import { hasContent } from "../../utils/react-node.util.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Plain and info helpers read as quiet guidance in the description colour; only warning and error
// add a status colour. The alert role belongs to native validation errors.
const HELPER_TONES = {
  info: "text-muted-foreground",
  warning: "text-tn-warning-fg",
  error: "text-tn-error-fg",
} satisfies Record<"info" | "warning" | "error", string>;

// Read-only text uses the control's type and padding, so a row keeps its height in either mode. A
// Select's name Retry moves focus here, as a page heading takes it, without a ring. Tests select the
// tenon-form-read-only class.
const READ_ONLY_CLASS =
  "tenon-form-read-only min-h-(--form-control-height) py-[max(calc(0.25rem+1px),calc((var(--form-control-height)-var(--form-read-only-line))/2))] text-sm/(--form-read-only-line) wrap-anywhere outline-none [--form-read-only-line:1.25rem] max-md:text-[max(1rem,16px)] max-md:[--form-read-only-line:1.5rem] [[data-slot=field][data-form-size=small]_&]:py-[max(calc(0.1875rem+1px),calc((var(--form-control-height)-var(--form-read-only-line))/2))]";

export type TenonControlAssociations = {
  id: string;
  name: string;
  "aria-labelledby": string;
  "aria-describedby"?: string;
  "aria-invalid": boolean;
  "aria-required": boolean;
  required: boolean;
  readOnly: boolean;
  disabled: boolean;
};
export type TenonFormItemPresentationProps<Value = unknown, Name extends string = string> = Omit<
  TenonFormConfig,
  "description" | "select" | "cascader" | "date" | "upload" | "radioGroup" | "checkboxGroup"
> & {
  label: ReactNode;
  // Content at the end of the label row, outside the label, such as a recovery link.
  labelAction?: ReactNode;
  required?: boolean;
  hidden?: boolean;
  description?: ReactNode | ({ content: ReactNode } & TenonDescriptionConfig);
  helperText?: ReactNode | { content: ReactNode; type: "info" | "warning" | "error" };
  renderReadOnly?: (binding: { value: Value; name: Name }) => ReactNode;
};
type TenonFormFieldProps<Value, Name extends string> = TenonFormItemPresentationProps<
  Value,
  Name
> & {
  name: Name;
  store: object;
  value: Value;
  errorMap: unknown;
  // This field's applicable issues from the form's server feedback; native metadata never holds them.
  serverErrors: readonly unknown[];
  isTouched: boolean;
  isValid: boolean;
  // A structural List's control composes its row fields. Read-only keeps composing them, since
  // the row members present read-only themselves (a page's renderReadOnly still replaces them),
  // and without a label the rows take the whole field instead of a label column.
  composesRows?: boolean;
  children: (controlProps: TenonControlAssociations, errors: readonly unknown[]) => ReactNode;
};

// Presentation scopes are separate from the native registration, which stays mounted when hidden.
export function TenonFormField<Value, Name extends string>(
  props: TenonFormFieldProps<Value, Name>,
) {
  const {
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
    ...item
  } = props;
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
      disabled={disabled}
    >
      <ItemPresentation {...item} />
    </TenonFormConfigProvider>
  );
}

// The actual control receives stable generated associations; its adapter retains value/event ownership.
function ItemPresentation<Value, Name extends string>({
  name,
  store,
  value,
  errorMap,
  serverErrors,
  isTouched,
  isValid,
  label,
  labelAction,
  required = false,
  hidden = false,
  description,
  helperText,
  renderReadOnly,
  composesRows = false,
  children,
}: TenonFormFieldProps<Value, Name>) {
  const profile = useTenonFormConfig();
  const interaction = useTenonFormInteraction();
  if (!interaction.ownsField(name)) {
    throw new Error(`TenonStepsForm field is rendered outside its declared step: ${name}`);
  }
  const { registerPresentation, registerLabelWidth, autoLabelWidths } = useTenonFormScope(store);
  // An automatic width shares its label group; a number fixes this row's column.
  const isAutoLabelWidth = profile.labelWidth === "auto";
  const labelWidth =
    profile.labelWidth === "auto"
      ? Math.min(
          autoLabelWidths.get(profile.labelGroup) ?? DEFAULT_FORM_PRESENTATION.labelWidth,
          profile.labelWidthMax,
        )
      : profile.labelWidth;
  const { t } = useTranslation(["common"]);
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const helperId = `${id}-helper`;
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
    naturalLabelWidth,
  } = useFormFieldLayout({ ...profile, labelWidth }, label, required, !hidden);
  useEffect(
    () => registerPresentation(name, { label, isVisible: !hidden && interaction.isActive }),
    [registerPresentation, name, label, hidden, interaction.isActive],
  );
  // Only visible horizontal rows with an automatic width contribute to the shared column.
  useEffect(() => {
    if (
      isAutoLabelWidth &&
      !hidden &&
      interaction.isActive &&
      profile.layout === "horizontal" &&
      naturalLabelWidth > 0
    ) {
      return registerLabelWidth(name, Math.ceil(naturalLabelWidth), profile.labelGroup);
    }
    return undefined;
  }, [
    registerLabelWidth,
    name,
    isAutoLabelWidth,
    hidden,
    interaction.isActive,
    profile.layout,
    profile.labelGroup,
    naturalLabelWidth,
  ]);
  // Native errors show once touched; an applicable server issue shows until a relevant edit, the
  // next managed attempt or a real reset retires it. Both translate only here.
  const errors = [...(isTouched ? getTenonFieldErrors(errorMap) : []), ...serverErrors];
  const messages = [
    ...new Set([
      ...(isTouched ? getTenonFieldFeedback(errorMap, t) : []),
      ...getTenonServerFeedback(serverErrors, t),
    ]),
  ];
  const isInvalid = (isTouched && !isValid) || serverErrors.length > 0;
  const helper: { content: ReactNode; type: keyof typeof HELPER_TONES } = isFeedbackConfig(
    helperText,
  )
    ? helperText
    : { content: helperText, type: "info" };
  const instructions = isDescriptionConfig(description) ? description : { content: description };
  const resolvedDescription = resolveDescriptionConfig(
    profile.description,
    isDescriptionConfig(description) ? description : undefined,
  );
  const type = resolvedDescription.type ?? "text";
  const resolvedPosition = resolvedDescription.position;
  const descriptionContent = instructions.content;
  const feedback = messages.length > 0 ? messages.join(" · ") : helper.content;
  // A workflow lock that keeps controls enabled holds their values: they turn natively read-only,
  // so even an IME composition cannot write, while colours and focus stay.
  const isHeld = interaction.isLocked && !interaction.disablesWhenLocked;
  // Requiredness reaches assistive technology through aria-required on the control alone.
  const associations: TenonControlAssociations = {
    id,
    name,
    "aria-labelledby": labelId,
    "aria-describedby":
      [
        hasContent(descriptionContent) ? descriptionId : undefined,
        hasContent(feedback) ? helperId : undefined,
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    "aria-invalid": isInvalid,
    "aria-required": required,
    required,
    readOnly: profile.readOnly || isHeld,
    disabled: profile.disabled || (interaction.isLocked && interaction.disablesWhenLocked),
  };
  const style: CSSProperties & { "--form-label-width": string; "--form-control-height": string } = {
    "--form-label-width": `${labelWidth}px`,
    "--form-control-height": TENON_FORM_CONTROL_HEIGHTS[profile.size],
  };
  // Required and optional marks guide entry, so read-only display shows none.
  let mark: string | undefined;
  if (profile.readOnly) {
    mark = undefined;
  } else if (profile.requiredMark === "tag") {
    mark = t(required ? "form.required" : "form.optional");
  } else if (profile.requiredMark === "optional" && !required) {
    mark = t("form.optional");
  } else if (profile.requiredMark === "default" && required) {
    mark = "*";
  }
  if (hidden) {
    return null;
  }
  // The control group's 8px gap spaces the description; shadcn's pull-up before a final sibling
  // would leave 4px whenever helper text or an error follows.
  const descriptionNode = hasContent(descriptionContent) ? (
    <FieldDescription id={descriptionId} className="nth-last-2:mt-0">
      {descriptionContent}
    </FieldDescription>
  ) : null;
  const popup = hasContent(descriptionContent) ? (
    <DescriptionPopup
      available={interaction.isActive && !interaction.isLocked}
      content={descriptionContent}
      label={t("form.descriptionFor", { name: typeof label === "string" ? label : name })}
    />
  ) : null;
  // A List of rows without a label takes no label column or gap, unless its description sits at
  // the label; every other field keeps its label region.
  const hasLabelRegion =
    !composesRows ||
    hasContent(label) ||
    (hasContent(descriptionContent) &&
      (resolvedPosition === "label-block-end" || resolvedPosition === "label-inline-end"));
  return (
    <Field
      data-form-field=""
      data-form-name={name}
      data-form-layout={profile.layout}
      data-form-effective-layout={effectiveLayout}
      data-form-label-align={profile.labelAlign}
      data-form-variant={profile.variant}
      data-form-size={profile.size}
      data-form-effective-wrap={effectiveWrap}
      data-form-effective-colon={String(hasColon)}
      data-form-required={String(required)}
      data-invalid={isInvalid}
      data-disabled={profile.disabled}
      data-form-held={isHeld || undefined}
      className="tenon-form-field"
      style={style}
      ref={root}
      onFocusCapture={(event) => {
        if (event.currentTarget.contains(event.target)) {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsFocusPopupDismissed(false);
          }
          setHasFocus(true);
        }
      }}
      onBlurCapture={(event) => {
        if (
          event.currentTarget.contains(event.target) &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setHasFocus(false);
          setIsFocusPopupDismissed(false);
        }
      }}
      onKeyDownCapture={(event) => {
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
      }}
    >
      {hasLabelRegion && (
        <div className="tenon-form-label-region">
          {/* Antd order: text, mark, description trigger, colon; the trigger stays outside the label's name. */}
          <div className="tenon-form-label-row">
            <FieldLabel
              id={labelId}
              htmlFor={profile.readOnly ? undefined : id}
              onClick={(event) => {
                const target = event.currentTarget.ownerDocument.getElementById(id);
                if (!profile.readOnly && target?.hasAttribute("data-form-composite")) {
                  event.preventDefault();
                  focusFormControl(target);
                }
              }}
              className="tenon-form-label"
            >
              <Tooltip
                actionsRef={tooltipActions}
                disabled={!hasFullNamePopup || !interaction.isActive || interaction.isLocked}
                open={
                  interaction.isActive &&
                  !interaction.isLocked &&
                  hasFullNamePopup &&
                  (isPopupOpen || (hasFocus && !isFocusPopupDismissed))
                }
                onOpenChange={(open, details) => {
                  setIsPopupOpen(open);
                  if (!open && details.reason !== "trigger-hover") {
                    setIsFocusPopupDismissed(true);
                  }
                }}
              >
                <TooltipTrigger render={<span />} className="tenon-form-label-text" delay={0}>
                  <span ref={labelText}>{label}</span>
                </TooltipTrigger>
                {hasFullNamePopup && <TooltipContent>{label}</TooltipContent>}
              </Tooltip>
            </FieldLabel>
            {/* The word joiner keeps this tail on the label's last line instead of wrapping alone. */}
            <span className="tenon-form-label-tail">
              {"\u2060"}
              {mark && (
                <span
                  data-form-mark=""
                  data-tag={profile.requiredMark === "tag"}
                  aria-hidden="true"
                >
                  {mark}
                </span>
              )}
              {type === "tooltip" && resolvedPosition === "label-inline-end" && popup}
              {profile.hasColon && (
                <span data-form-colon-mark="" aria-hidden="true">
                  :
                </span>
              )}
            </span>
            {/* A label-less List has no label row of its own, so it shows no action. */}
            {hasContent(labelAction) && (!composesRows || hasContent(label)) && (
              <div data-form-label-action="" className="ms-auto shrink-0 ps-3">
                {labelAction}
              </div>
            )}
          </div>
          {type === "text" && resolvedPosition === "label-block-end" && descriptionNode}
        </div>
      )}
      <div
        className={cn(
          "tenon-form-control-group grid min-w-0 gap-2",
          !hasLabelRegion && "col-span-full",
        )}
      >
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1" data-form-control-slot="">
            {profile.readOnly && (!composesRows || renderReadOnly) ? (
              // ARIA names only roled elements, so the value region is a labelled group.
              <div
                role="group"
                id={id}
                aria-labelledby={labelId}
                aria-describedby={associations["aria-describedby"]}
                data-form-invalid={isInvalid}
                tabIndex={isInvalid ? -1 : undefined}
                className={READ_ONLY_CLASS}
              >
                {renderReadOnly ? renderReadOnly({ value, name }) : formatReadOnly(value)}
              </div>
            ) : (
              children(associations, errors)
            )}
          </div>
          {type === "tooltip" && resolvedPosition === "control-inline-end" && popup}
        </div>
        {type === "text" && resolvedPosition === "control-block-end" && descriptionNode}
        {type === "tooltip" && hasContent(descriptionContent) && (
          <div hidden id={descriptionId}>
            {descriptionContent}
          </div>
        )}
        {hasContent(feedback) &&
          (messages.length > 0 ? (
            <FieldError id={helperId}>{feedback}</FieldError>
          ) : (
            <div
              id={helperId}
              data-slot="field-helper"
              className={cn("text-sm", HELPER_TONES[helper.type])}
            >
              {feedback}
            </div>
          ))}
      </div>
    </Field>
  );
}

// React elements and arrays remain content, never configuration objects.
function isFeedbackConfig(
  value: TenonFormItemPresentationProps["helperText"],
): value is { content: ReactNode; type: "info" | "warning" | "error" } {
  return (
    !!value &&
    typeof value === "object" &&
    !isValidElement(value) &&
    "content" in value &&
    "type" in value
  );
}
// The content key distinguishes description configuration from ordinary React content.
function isDescriptionConfig(
  value: TenonFormItemPresentationProps["description"],
): value is { content: ReactNode } & TenonDescriptionConfig {
  return !!value && typeof value === "object" && !isValidElement(value) && "content" in value;
}
// Custom model objects need their semantic renderer; empty scalar text consistently uses the empty marker.
function formatReadOnly(value: unknown): ReactNode {
  const text =
    typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";
  return text || <TenonFormValueSymbol type="empty" />;
}

// Hover is transient; explicit click/keyboard activation stays open until primitive dismissal.
function DescriptionPopup({
  content,
  label,
  available,
}: {
  content: ReactNode;
  label: string;
  available: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  if (!available && isOpen) {
    setIsOpen(false);
    setIsPinned(false);
  }
  return (
    <Popover
      open={isOpen && available}
      onOpenChange={(open, details) => {
        if (details.reason === "trigger-hover" && isPinned) {
          return;
        }
        if (details.reason === "trigger-press") {
          setIsPinned(open || !isPinned);
          setIsOpen(open || !isPinned);
          return;
        }
        setIsOpen(open);
        if (!open) {
          setIsPinned(false);
        }
      }}
    >
      <PopoverTrigger
        type="button"
        openOnHover
        disabled={!available}
        aria-label={label}
        className="touch-target relative inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <RiInformationLine className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        aria-label={label}
        className="motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
      >
        {content}
      </PopoverContent>
    </Popover>
  );
}
