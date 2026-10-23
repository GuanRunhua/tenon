import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { FILTER_TEXT_MAX_LENGTH, VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";

import { useReferenceField } from "../../../../hooks/use-reference-fields.ts";
import type { NormalFilterForm } from "../../hooks/use-normal-filter-form.ts";
import { encodeFilterName, getFilterMemberName } from "../../utils/normal-filter-model.util.ts";

type NormalFilterFieldsProps = {
  form: NormalFilterForm;
  fields: FilterFields;
  labelField: (name: string) => string;
  labelValue: (name: string, value: string | boolean) => string;
  valueGroups?: (
    name: string,
  ) => readonly { label: string; values: readonly (string | boolean)[] }[] | undefined;
};

// CSS owns the responsive column count; the label registry follows those actual rendered columns.
export function NormalFilterFields({
  form,
  fields,
  labelField,
  labelValue,
  valueGroups,
}: NormalFilterFieldsProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ columns: 1, labelWidthMax: 160 });
  const rootFontSize = useTenonConfig().tokens.typography.rootFontSizePx;
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const tracks = getComputedStyle(element).gridTemplateColumns.trim();
      const columns = tracks && tracks !== "none" ? tracks.split(/\s+/).length : 1;
      const labelWidthMax =
        (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * 10;
      setLayout((current) =>
        current.columns === columns && current.labelWidthMax === labelWidthMax
          ? current
          : { columns, labelWidthMax },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [rootFontSize]);
  return (
    <TenonFormConfigProvider
      layout="horizontal"
      labelAlign="right"
      labelWidth="auto"
      labelWidthMax={layout.labelWidthMax}
    >
      <div
        ref={grid}
        className="grid gap-x-6 gap-y-4 @min-[40rem]/normal-filter:grid-cols-2 @min-[64rem]/normal-filter:grid-cols-3"
      >
        {Object.entries(fields).map(([name, field], index) => (
          <NormalFilterMember
            key={encodeFilterName(name)}
            form={form}
            name={name}
            field={field}
            label={labelField(name)}
            labelGroup={`normal-${index % layout.columns}`}
            labelValue={(value) => labelValue(name, value)}
            groups={valueGroups?.(name)}
          />
        ))}
      </div>
    </TenonFormConfigProvider>
  );
}

type NormalFilterMemberProps = {
  form: NormalFilterForm;
  name: string;
  field: FilterFields[string];
  label: string;
  labelGroup: string;
  labelValue: (value: string | boolean) => string;
  groups?: readonly { label: string; values: readonly (string | boolean)[] }[];
};

// Per-kind dictionaries keep generated public member bindings honest without path/value casts.
function NormalFilterMember({
  form,
  name,
  field,
  label,
  labelGroup,
  labelValue,
  groups,
}: NormalFilterMemberProps) {
  const { t } = useTranslation(["common"]);
  const members = useTenonFormFields(form);
  const reference = useReferenceField(name);
  const key = encodeFilterName(name);
  const presentation = { label, labelGroup };
  switch (field.type) {
    case VALUE_TYPES.TEXT:
      return (
        <members.TenonFormInput
          name={getFilterMemberName("text", key)}
          {...presentation}
          maxLength={FILTER_TEXT_MAX_LENGTH}
        />
      );
    case VALUE_TYPES.NUMBER:
      return (
        <members.TenonFormNumberInput
          preserveDraftOnBlur
          name={getFilterMemberName("number", key)}
          {...presentation}
        />
      );
    case VALUE_TYPES.BOOLEAN:
      return (
        <members.TenonFormSelect
          name={getFilterMemberName("boolean", key)}
          {...presentation}
          allowClear
          placeholder={t("lists.all", { field: label })}
          options={[true, false].map((value) => ({
            value,
            label: t(value ? "form.yes" : "form.no"),
          }))}
        />
      );
    case VALUE_TYPES.ENUM:
      return (
        <members.TenonFormSelect
          name={getFilterMemberName("multiple", key)}
          {...presentation}
          multiple
          allowClear
          maxTagCount={3}
          placeholder={t("lists.all", { field: label })}
          options={field.values.map((value) => ({
            value,
            label: labelValue(value),
            group: groups?.find((group) => group.values.includes(value))?.label,
          }))}
        />
      );
    case VALUE_TYPES.DATE_TIME:
      return (
        <members.TenonFormDateRangePicker
          name={getFilterMemberName("date", key)}
          {...presentation}
          valueType="string"
          showTime={false}
          allowOpenRange
          allowClear
        />
      );
    case VALUE_TYPES.REFERENCE:
      if (!reference?.source) {
        return null;
      }
      return reference.source.withDefinition((source) => (
        <members.TenonFormSelect
          name={getFilterMemberName("multiple", key)}
          {...presentation}
          multiple
          allowClear
          maxTagCount={3}
          maxSelectedCount={100}
          placeholder={t("lists.all", { field: label })}
          source={source}
          selectedOptions={(ids) =>
            ids.map((id) => ({ ...reference.resolveOption(id), value: id }))
          }
          listeners={{
            onChange: ({ value }) =>
              reference.remember(
                value.flatMap((id) => {
                  const option = reference.source?.getOption(id);
                  return option ? [option] : [];
                }),
              ),
          }}
          renderOption={(option) => (
            <span className="min-w-0">
              <span className="block truncate">{option.label}</span>
              {option.description && (
                <span className="block truncate text-xs text-muted-foreground">
                  {option.description}
                </span>
              )}
              {option.deleted && (
                <span className="text-xs text-muted-foreground">{t("lists.referenceDeleted")}</span>
              )}
            </span>
          )}
        />
      ));
  }
}
