import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
} from "@tanstack/react-form";
import { use, useCallback } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonDateConfig } from "../../../hooks/use-tenon-date-config.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type {
  DateFieldName,
  DateMode,
  TenonFormDateProps,
} from "../../../types/tenon-form-date.types.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import { formatCalendarDate } from "../../../utils/date-format.util.ts";
import {
  getDateTimeValueIssue,
  resolveDateTimeBounds,
} from "../../../utils/date-time-value.util.ts";
import {
  getDateValueIssue,
  getLocalDateLimit,
  resolveDateBounds,
} from "../../../utils/date-value.util.ts";
import type { DateBounds, DateIssue } from "../../../utils/date-value.util.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import type { TenonFormDatePicker, formatDateReadOnly } from "../tenon-form-date-picker.tsx";

const datePickerModuleLoader = createLazyModuleLoader(
  () => import("../tenon-form-date-picker.tsx"),
);

function LazyDateControl<
  Model,
  Name extends DeepKeys<Model> &
    (DateFieldName<Model, boolean, "date"> | DateFieldName<Model, boolean, "string">),
>(props: ComponentProps<typeof TenonFormDatePicker<Model, Name>>) {
  const { TenonFormDatePicker: Control } = use(datePickerModuleLoader.load());
  return <Control {...props} />;
}

function LazyDateReadOnly({ args }: { args: Parameters<typeof formatDateReadOnly> }) {
  const { formatDateReadOnly: format } = use(datePickerModuleLoader.load());
  return format(...args);
}

// Binds DatePicker and DateRangePicker to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormDateMembers<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
) {
  // The two public members share only calendar interaction and native validator composition.
  function createDateMember<IsRange extends boolean>(isRange: IsRange) {
    return function TenonDateMember<
      const Name extends DeepKeys<Model> &
        (DateFieldName<Model, IsRange, "date"> | DateFieldName<Model, IsRange, "string">),
      OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnDynamicAsync extends
        | undefined
        | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    >(
      props: TenonFormFieldOptions<
        Model,
        Name,
        OnMount,
        OnChange,
        OnChangeAsync,
        OnBlur,
        OnBlurAsync,
        OnSubmit,
        OnSubmitAsync,
        OnDynamic,
        OnDynamicAsync
      > &
        DateMode<Model, Name, IsRange> &
        TenonFormDateProps<IsRange>,
    ) {
      const { t } = useTranslation(["common"]);
      const {
        valueType = "date",
        showTime = false,
        precision = "minute",
        openOnFocus,
        open,
        defaultOpen,
        onOpenChange,
        allowClear = false,
        allowOpenRange = false,
        format,
        timeZone,
        minDate,
        maxDate,
        placeholder,
        autoFocus,
        slotProps,
        renderReadOnly,
        validators,
        ...options
      } = props;
      const formConfig = useTenonFormConfig();
      const config = useTenonDateConfig({ format, timeZone }, valueType);
      const dateTimeBounds =
        showTime && !config.issue
          ? resolveDateTimeBounds(minDate, maxDate, valueType, config.timeZone, precision)
          : { issue: config.issue };
      const dayLimit = (limit: Date | string | null | undefined) =>
        valueType === "string" ? getLocalDateLimit(limit) : limit;
      let bounds: DateBounds;
      if (config.issue) {
        bounds = { issue: config.issue };
      } else {
        bounds = showTime
          ? (dateTimeBounds.days ?? { issue: dateTimeBounds.issue })
          : resolveDateBounds(dayLimit(minDate), dayLimit(maxDate), config.timeZone);
      }
      const exampleDate = config.compiled
        ? formatCalendarDate("2026-02-01", config.compiled)
        : "yyyy-mm-dd";
      const exampleClock = precision === "second" ? "09:30:00" : "09:30";
      // Stable per language and format, so the control's draft registration does not churn.
      const getMessage = useCallback(
        (issue: DateIssue) =>
          t(showTime ? `form.dateTime.${issue}` : `form.date.${issue}`, {
            example: exampleDate + (showTime ? ` ${exampleClock}` : ""),
          }),
        [t, exampleDate, exampleClock, showTime],
      );
      // Change/blur check committed values/business rules; showTime drafts own a separate submit blocker.
      const checkValue = (value: unknown) => {
        const issue =
          config.issue ??
          (showTime
            ? getDateTimeValueIssue(
                value,
                isRange,
                valueType,
                config.timeZone,
                precision,
                dateTimeBounds,
              )
            : getDateValueIssue(
                value,
                isRange,
                valueType,
                config.timeZone,
                bounds,
                allowOpenRange,
              ));
        return issue ? getMessage(issue) : undefined;
      };
      const validity = useFieldValidity(form, options.name, {
        kind: "temporal",
        checkValue,
        draftOnEdit: !showTime,
      });
      return (
        <TenonFormItem
          {...options}
          validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
          validity={validity}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) => (
              <LazyBoundary
                fallback={<TenonFormControlFallback />}
                variant="inline"
                onRetry={datePickerModuleLoader.reset}
              >
                <LazyDateReadOnly
                  args={[
                    value,
                    isRange,
                    valueType,
                    config,
                    getMessage("invalid"),
                    showTime,
                    precision,
                  ]}
                />
              </LazyBoundary>
            ))
          }
        >
          {({ field, controlProps }) => (
            <LazyBoundary
              fallback={<TenonFormControlFallback />}
              variant="inline"
              onRetry={datePickerModuleLoader.reset}
            >
              <LazyDateControl
                key={`${options.name}:${valueType}:${config.pattern}:${config.locale.code}:${config.timeZone}:${showTime}:${precision}:${options.disabled ?? formConfig.disabled}`}
                field={field}
                controlProps={controlProps}
                config={config}
                bounds={bounds}
                validationBounds={showTime ? dateTimeBounds : bounds}
                showTime={showTime}
                precision={precision}
                openOnFocus={openOnFocus}
                open={open}
                defaultOpen={defaultOpen}
                onOpenChange={onOpenChange}
                getMessage={getMessage}
                isRange={isRange}
                valueType={valueType}
                allowClear={allowClear}
                placeholder={placeholder}
                autoFocus={autoFocus}
                slotProps={slotProps}
                validity={validity}
              />
            </LazyBoundary>
          )}
        </TenonFormItem>
      );
    };
  }
  const TenonFormDatePicker = createDateMember(false);
  const TenonFormDateRangePicker = createDateMember(true);
  return { TenonFormDatePicker, TenonFormDateRangePicker };
}
