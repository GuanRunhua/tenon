import { useTranslation } from "react-i18next";
import type { ValueEditorProps } from "react-querybuilder";
import { useValueEditor } from "react-querybuilder";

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
  const feedback = isInvalid ? (
    <span className="w-full text-xs text-destructive">{t("lists.incompleteRule")}</span>
  ) : null;
  if (reference) {
    const selected = Array.isArray(current)
      ? current.filter((item: unknown): item is string => typeof item === "string")
      : [];
    // A retained rule whose field lost its page source still names its values, read-only.
    return (
      <div className="flex min-w-36 flex-1 flex-col gap-1">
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
        {feedback}
      </div>
    );
  }
  if (type === "select" || type === "multiselect") {
    return (
      <div className="flex min-w-36 flex-col gap-1">
        <QueryBuilderSelector
          {...props}
          options={values}
          multiple={type === "multiselect"}
          value={typeof current === "boolean" ? String(current) : value}
          testID={testID}
        />
        {feedback}
      </div>
    );
  }
  if (operator === "between") {
    return (
      <div className={`${className} flex min-w-48 flex-1 flex-wrap items-start gap-2`}>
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
        {feedback}
      </div>
    );
  }
  return (
    <div className="flex min-w-36 flex-1 flex-col gap-1">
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
      {feedback}
    </div>
  );
}
