import { useTranslation } from "react-i18next";
import type { ValueEditorProps } from "react-querybuilder";
import { useValueEditor } from "react-querybuilder";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { FILTER_TEXT_MAX_LENGTH } from "@tenon/contracts";

import { useReferenceField } from "../../hooks/use-reference-fields.ts";
import { QueryBuilderSelector } from "../query-builder-selector/query-builder-selector.tsx";
import { ReferencePicker } from "../reference-picker/reference-picker.tsx";

// Adapted from the RQB shadcn registry: keep its range hook and editors for declared scalar types;
// reference fields edit their ID set through the table's page-owned source.
export function QueryBuilderValueEditor(props: ValueEditorProps) {
  const { t } = useTranslation(["common"]);
  const {
    operator,
    value,
    title,
    className,
    disabled,
    type,
    inputType,
    values = [],
    testID,
    validation,
  } = props;
  const { valueAsArray, multiValueHandler, inputTypeCoerced } = useValueEditor(props);
  const reference = useReferenceField(props.field);
  if (operator === "null" || operator === "notNull") {
    return null;
  }
  const current: unknown = value;
  const isInvalid = validation === false || (typeof validation === "object" && !validation.valid);
  const feedback = isInvalid ? t("lists.incompleteRule") : undefined;
  if (reference) {
    const selected = Array.isArray(current)
      ? current.filter((item: unknown): item is string => typeof item === "string")
      : [];
    // A retained rule whose field lost its page source still names its values, read-only.
    return (
      <FormField
        label={title ?? t("lists.value")}
        required
        isGroup
        invalid={isInvalid}
        error={feedback}
        className="min-w-36 flex-1"
      >
        {reference.source ? (
          <ReferencePicker
            source={reference.source}
            label={props.fieldData.label}
            value={selected}
            resolveOption={reference.resolveOption}
            onPick={reference.remember}
            invalid={isInvalid}
            onChange={(ids) => props.handleOnChange(ids)}
          />
        ) : (
          <Input
            readOnly
            aria-label={title}
            className="h-10 pointer-coarse:h-11"
            value={selected.map((id) => reference.resolveOption(id).label).join(", ")}
          />
        )}
      </FormField>
    );
  }
  if (type === "select" || type === "multiselect") {
    return (
      <div className="flex min-w-36 flex-col gap-1">
        <QueryBuilderSelector
          {...props}
          error={feedback}
          options={values}
          multiple={type === "multiselect"}
          value={typeof current === "boolean" ? String(current) : value}
          testID={testID}
        />
      </div>
    );
  }
  if (operator === "between") {
    return (
      <FormField
        label={title ?? t("lists.value")}
        required
        isGroup
        invalid={isInvalid}
        error={feedback}
        className={`${className} min-w-48 flex-1 [&>.tenon-form-control-group]:flex [&>.tenon-form-control-group]:flex-wrap`}
      >
        {["from", "to"].map((bound, index) => (
          <Input
            key={bound}
            type={inputTypeCoerced}
            className="h-10 min-w-36 flex-1 pointer-coarse:h-11"
            aria-label={t(index === 0 ? "lists.from" : "lists.to")}
            aria-invalid={isInvalid}
            value={valueAsArray[index] ?? ""}
            disabled={disabled}
            onChange={(event) => multiValueHandler(event.target.value, index)}
          />
        ))}
      </FormField>
    );
  }
  return (
    <FormField
      label={title ?? t("lists.value")}
      required
      isGroup
      invalid={isInvalid}
      error={feedback}
      className="min-w-36 flex-1"
    >
      <Input
        type={inputTypeCoerced}
        aria-label={title}
        aria-invalid={isInvalid}
        className={`${className} h-10 pointer-coarse:h-11`}
        maxLength={inputType === "text" ? FILTER_TEXT_MAX_LENGTH : undefined}
        value={typeof current === "string" || typeof current === "number" ? current : ""}
        disabled={disabled}
        onChange={(event) =>
          props.handleOnChange(
            inputType === "number" && event.target.value !== ""
              ? Number(event.target.value)
              : event.target.value,
          )
        }
      />
    </FormField>
  );
}
