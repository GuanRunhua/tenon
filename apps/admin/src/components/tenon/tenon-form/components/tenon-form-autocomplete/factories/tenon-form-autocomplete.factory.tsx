import { use } from "react";
import type { ComponentProps } from "react";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import type { TenonFormAutoCompleteProps } from "../../../types/tenon-form-autocomplete.types.ts";
import type { TenonFormMember, TextFieldName } from "../../../types/tenon-form-fields.types.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import { formatInputReadOnly } from "../../tenon-form-input/tenon-form-input.tsx";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import type { TenonFormAutoComplete } from "../tenon-form-autocomplete.tsx";

const autoCompleteModuleLoader = createLazyModuleLoader(
  () => import("../tenon-form-autocomplete.tsx"),
);

function LazyAutoCompleteControl<Model, Name extends TextFieldName<Model>>(
  props: ComponentProps<typeof TenonFormAutoComplete<Model, Name>>,
) {
  const { TenonFormAutoComplete: Control } = use(autoCompleteModuleLoader.load());
  return <Control {...props} />;
}

// Binds AutoComplete to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormAutoComplete<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
  // Autocomplete retains native free text and event details while sharing one bound Item.
  const TenonFormAutoComplete: TenonFormMember<
    Model,
    TextFieldName<Model>,
    TenonFormAutoCompleteProps
  > = ({
    items,
    loading,
    allowClear,
    placeholder,
    autoComplete,
    maxLength,
    autoFocus,
    slotProps,
    renderReadOnly,
    ...options
  }) => (
    <TenonFormItem
      {...options}
      renderReadOnly={renderReadOnly ?? (({ value }) => formatInputReadOnly(value, "text"))}
    >
      {({ field, controlProps }) => (
        <LazyBoundary
          fallback={<TenonFormControlFallback />}
          variant="inline"
          onRetry={autoCompleteModuleLoader.reset}
        >
          <LazyAutoCompleteControl
            key={options.name}
            field={field}
            controlProps={controlProps}
            items={items}
            loading={loading}
            allowClear={allowClear}
            placeholder={placeholder}
            autoComplete={autoComplete}
            maxLength={maxLength}
            autoFocus={autoFocus}
            slotProps={slotProps}
          />
        </LazyBoundary>
      )}
    </TenonFormItem>
  );
  return TenonFormAutoComplete;
}
