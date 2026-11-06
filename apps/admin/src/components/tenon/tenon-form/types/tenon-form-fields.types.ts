import type { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import type { RadioGroup } from "@base-ui/react/radio-group";
import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  Updater,
  UseFieldOptionsBound,
} from "@tanstack/react-form";
import type { QueryKey, UseQueryOptions } from "@tanstack/react-query";
import type { ComponentProps, ReactNode, Ref } from "react";
import type { NumericFormatProps } from "react-number-format";

import type { SelectOption } from "#/components/tenon/tenon-select-overflow/types/tenon-select-overflow.types.ts";
import type { Checkbox } from "#/components/ui/checkbox.tsx";
import type { ComboboxInput } from "#/components/ui/combobox.tsx";
import type { Input } from "#/components/ui/input.tsx";
import type { Switch } from "#/components/ui/switch.tsx";
import type { Textarea } from "#/components/ui/textarea.tsx";

import type { TenonFormItemPresentationProps } from "../components/tenon-form-field/tenon-form-field.tsx";

// Text controls write any string, so a leaf qualifies only when it accepts every string and holds
// nothing else besides a declared null or undefined; literal unions and branded strings use Select
// or a custom TenonFormItem.
export type TextFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [string]
    ? [string] extends [NonNullable<DeepValue<Model, Name>>]
      ? Name
      : never
    : never;
}[DeepKeys<Model>];
// The same two-way test without distribution rejects a true-only leaf, which cannot take false.
export type BooleanFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [boolean]
    ? [boolean] extends [NonNullable<DeepValue<Model, Name>>]
      ? Name
      : never
    : never;
}[DeepKeys<Model>];

// NumberInput writes any finite number or null, so an editable leaf accepts every number and holds
// null, plus any declared undefined; literal unions and branded numbers fail the two-way test.
export type NumberFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [number]
    ? [number] extends [NonNullable<DeepValue<Model, Name>>]
      ? null extends DeepValue<Model, Name>
        ? Name
        : never
      : never
    : never;
}[DeepKeys<Model>];
// Any leaf holding numbers can be shown; one that is not a NumberFieldName is shown only.
export type ReadOnlyNumberFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [never]
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [number]
      ? Name
      : never;
}[DeepKeys<Model>];
// A leaf the control cannot write, such as a non-nullable or literal number, needs a literal
// `readOnly`; check the whole name union so an editable name cannot hide an unwritable one.
export type NumberReadOnlyMode<Model, Name extends DeepKeys<Model>> = [Name] extends [
  NumberFieldName<Model>,
]
  ? unknown
  : { readOnly: true };

// Select option values are primitives, so the model keeps their exact identity; null is absence.
type SelectPrimitive = string | number | boolean;
// A single Select binds a scalar leaf of strings, numbers or booleans, literal unions included,
// with any declared null or undefined.
export type SelectFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [never]
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [SelectPrimitive]
      ? Name
      : never;
}[DeepKeys<Model>];
// A multiple Select binds an array leaf of those values. The leaf must accept an array of any
// length of its element type, which rules out tuples and unions of different array types.
export type MultipleSelectFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [readonly (infer Item)[]]
    ? [Item] extends [never]
      ? never
      : [Item] extends [SelectPrimitive]
        ? [Item[]] extends [NonNullable<DeepValue<Model, Name>>]
          ? Name
          : never
        : never
    : never;
}[DeepKeys<Model>];
// The value one option holds: the leaf itself for a single name, its element for a multiple name.
export type SelectOptionValue<Model, Name extends DeepKeys<Model>> =
  NonNullable<DeepValue<Model, Name>> extends readonly (infer Item)[]
    ? Item
    : NonNullable<DeepValue<Model, Name>>;

// A string label is also the option's search text; any other label needs its own text. An option
// may add fields, such as a role slug, which `renderOption` receives typed.
export type TenonFormSelectOption<Value> = SelectOption<Value>;
// Annotate a source's parameters with this type, such as `TenonFormSelectSourceParameters<number>`
// for a page number, so the page token stays exact. The first page's token is null.
export type TenonFormSelectSourceParameters<PageParam> = {
  search: string;
  pageParam: PageParam | null;
};
// One page's options, with any fields they add, and the next page's token; null ends the list.
export type TenonFormSelectPage<Option extends TenonFormSelectOption<unknown>, PageParam> = {
  options: readonly Option[];
  nextPageParam: PageParam | null;
  // The source intentionally stops before all matches; refine search rather than load another page.
  isTruncated?: boolean;
};
// The data one page's Query result holds, typed as TanStack types `useQueries` results: the select
// result when the options select, otherwise the query function's data. Pages are observed through
// `useQueries`, which keeps this type open for a generic source, so transform takes it as is.
export type TenonFormSelectQueryData<QueryFnData, QueryData> = unknown extends QueryData
  ? QueryFnData
  : QueryData;
// An API-backed list: the module API's Query options for one page, and its decoded result turned
// into options. Page size belongs to the API input that getQueryOptions builds.
export type TenonFormSelectSource<
  Option extends TenonFormSelectOption<unknown>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
> = {
  getQueryOptions: (
    parameters: TenonFormSelectSourceParameters<PageParam>,
  ) => UseQueryOptions<QueryFnData, QueryError, QueryData, QueryKeyType>;
  transform: (
    data: TenonFormSelectQueryData<QueryFnData, QueryData>,
  ) => TenonFormSelectPage<Option, PageParam>;
};
// What `renderOption` gets beside the option: the search the shown rows answer, trimmed (the typed
// search for static options, the settled one for a source), and `highlight`, which marks that
// search in a text as string labels are marked.
export type TenonFormSelectRenderOptionContext = {
  search: string;
  highlight: (text: string) => ReactNode;
};
// Known option records for selected values, or a resolver called with only the values whose
// names are still missing.
export type TenonFormSelectSelectedOptions<Value> =
  | readonly TenonFormSelectOption<Value>[]
  | ((
      values: Value[],
    ) =>
      | readonly TenonFormSelectOption<Value>[]
      | Promise<readonly TenonFormSelectOption<Value>[]>);

// The native FieldApi parts a member control reads and writes; `form` carries the model type.
export type TenonFormFieldBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { state: { values: Model } };
  state: { value: DeepValue<Model, Name> };
  handleChange: (updater: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
};
// NumberInput also watches the field's touched state and marks an unfinished draft as touched; its
// field validity reports and clears the draft's own message.
export type TenonFormNumberFieldBinding<
  Model,
  Name extends DeepKeys<Model>,
> = TenonFormFieldBinding<Model, Name> & {
  form: { store: object };
  store: {
    subscribe: (listener: (state: { meta: { isTouched: boolean } }) => void) => {
      unsubscribe: () => void;
    };
  };
  state: { meta: { isTouched: boolean; errorMap: { onSubmit?: unknown } } };
  setMeta: (updater: <Meta extends { isTouched: boolean }>(previous: Meta) => Meta) => void;
};

// Tenon sets these from the field binding and the field's own props, so a member's control slot
// cannot supply them.
type TenonOwnedControlKey =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "checked"
  | "defaultChecked"
  | "readOnly"
  | "disabled"
  | "required"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-labelledby"
  | "aria-required";

type InputProps = ComponentProps<typeof Input>;
type InputTopLevelKey = "placeholder" | "autoComplete" | "maxLength" | "autoFocus";
export type TenonFormInputProps = Pick<InputProps, InputTopLevelKey> & {
  // Numbers belong to NumberInput, so Input keeps the text-entry types.
  type?: "text" | "email" | "password" | "url" | "tel" | "search";
  // With type="password": whether the value shows, held by the input unless the page passes it, and
  // each toggle of its show and hide button.
  passwordVisible?: boolean;
  onPasswordVisibleChange?: (isVisible: boolean) => void;
  slotProps?: { control?: Omit<InputProps, TenonOwnedControlKey | InputTopLevelKey | "type"> };
};

// NumberInput renders react-number-format over the shadcn Input. Tenon owns the value channel, the
// rendered element and its ref, the field associations and the modes; min, max and step are left
// out because ranges and integers belong to validators. The keys are rejected even on a
// predeclared object, and the slot spreads before Tenon's props at runtime.
type NumberInputControlProps = NumericFormatProps<InputProps>;
type NumberInputOwnedKey =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "valueIsNumericString"
  | "customInput"
  | "getInputRef"
  | "onValueChange"
  | "displayType"
  | "renderText"
  | "type"
  | "readOnly"
  | "disabled"
  | "required"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-labelledby"
  | "aria-required"
  | "min"
  | "max"
  | "step";
type NumberInputTopLevelKey =
  | "decimalScale"
  | "fixedDecimalScale"
  | "thousandSeparator"
  | "prefix"
  | "suffix"
  | "allowNegative"
  | "placeholder"
  | "autoFocus";
// The format props that both the editable and the read-only display apply.
export type TenonFormNumberFormat = Pick<
  NumberInputControlProps,
  | Exclude<NumberInputTopLevelKey, "placeholder" | "autoFocus">
  | "decimalSeparator"
  | "thousandsGroupStyle"
>;
// `ref` reaches the input element; react-number-format's own `getInputRef` accepts any element.
export type NumberInputControlSlot = Omit<
  NumberInputControlProps,
  NumberInputOwnedKey | NumberInputTopLevelKey
> & { ref?: Ref<HTMLInputElement> } & {
  [Key in NumberInputOwnedKey | NumberInputTopLevelKey]?: never;
};
export type TenonFormNumberInputProps = Pick<NumberInputControlProps, NumberInputTopLevelKey> & {
  // Opt in when a workflow must not silently discard an unfinished sign or decimal on blur.
  preserveDraftOnBlur?: boolean;
  slotProps?: { control?: NumberInputControlSlot };
};

type TextareaProps = ComponentProps<typeof Textarea>;
type TextareaTopLevelKey = "placeholder" | "rows" | "maxLength" | "autoFocus";
export type TenonFormTextareaProps = Pick<TextareaProps, TextareaTopLevelKey> & {
  slotProps?: { control?: Omit<TextareaProps, TenonOwnedControlKey | TextareaTopLevelKey> };
};

// Inline text renders beside the control and joins its accessible name.
export type TenonFormCheckboxProps = {
  children?: ReactNode;
  slotProps?: {
    control?: Omit<ComponentProps<typeof Checkbox>, TenonOwnedControlKey | "children">;
  };
};
// The field size selects the Switch size, so the slot cannot set it.
export type TenonFormSwitchProps = {
  children?: ReactNode;
  slotProps?: {
    control?: Omit<ComponentProps<typeof Switch>, TenonOwnedControlKey | "children" | "size">;
  };
};

// Tenon renders the Combobox parts and owns the selection, the item list and its filtering, the
// search text, the open state, the hover highlight a typed search's first row relies on and the
// field associations. The keys are rejected even on a predeclared object, and the slot spreads
// before Tenon's props at runtime.
type SelectOwnedControlKey =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "multiple"
  | "items"
  | "filteredItems"
  | "filter"
  | "limit"
  | "virtualized"
  | "inline"
  | "inputValue"
  | "defaultInputValue"
  | "onInputValueChange"
  | "open"
  | "defaultOpen"
  | "itemToStringLabel"
  | "itemToStringValue"
  | "isItemEqualToValue"
  | "highlightItemOnHover"
  | "actionsRef"
  | "readOnly"
  | "disabled"
  | "required"
  | "children";
export type SelectControlSlot<Value, Multiple extends boolean> = Omit<
  ComboboxPrimitive.Root.Props<Value, Multiple>,
  SelectOwnedControlKey
> & { [Key in SelectOwnedControlKey]?: never };
// Exactly one data owner: a static option array or an API-backed source.
type SelectDataProps<
  Option extends TenonFormSelectOption<unknown>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
> =
  | { options: readonly Option[]; source?: never }
  | {
      source: TenonFormSelectSource<
        Option,
        PageParam,
        QueryFnData,
        QueryError,
        QueryData,
        QueryKeyType
      >;
      options?: never;
    };
// A single field clears to null only when its model declares null.
export type SingleSelectModeProps<Value, Nullable extends boolean> = {
  multiple?: false;
  allowClear?: Nullable extends true ? boolean : false;
  maxTagCount?: never;
  maxSelectedCount?: never;
  slotProps?: { control?: SelectControlSlot<Value, false> };
};
// Multiple fields clear to []; tag and selection counts are nonnegative integers.
export type MultipleSelectModeProps<Value> = {
  multiple: true;
  allowClear?: boolean;
  maxTagCount?: number;
  maxSelectedCount?: number;
  slotProps?: { control?: SelectControlSlot<Value, true> };
};
// `multiple` must match the leaf: true for an array name, omitted or false for a scalar name. The
// mode props stay a plain union, discriminated by `multiple`, so slot callbacks follow the mode.
type SelectModeMatch<Model, Name extends DeepKeys<Model>> =
  Name extends MultipleSelectFieldName<Model> ? { multiple: true } : { multiple?: false };
// `Option` is the option type that `options` or the source's `transform` gives, with any fields it
// adds; its value stays the field's option value.
export type TenonFormSelectProps<
  Model,
  Name extends DeepKeys<Model>,
  Option extends TenonFormSelectOption<SelectOptionValue<Model, Name>>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
> = Pick<ComponentProps<typeof ComboboxInput>, "placeholder" | "autoFocus"> & {
  selectedOptions?: TenonFormSelectSelectedOptions<SelectOptionValue<Model, Name>>;
  // False turns the field into pick-only: no typing and no search.
  showSearch?: boolean;
  // Renders the menu's rows through TanStack Virtual; unset inherits the Form or Provider
  // `select.virtual`, else false. A change applies the next time the menu opens.
  virtual?: boolean;
  // Renders one menu row's content, such as a rich label whose parts highlight the search, from
  // the option with its added fields; Tenon keeps the row, its selection indicator and its sizing.
  // Unset, a string label highlights the search by itself and a rich label renders as given.
  renderOption?: (option: Option, context: TenonFormSelectRenderOptionContext) => ReactNode;
} & SelectDataProps<Option, PageParam, QueryFnData, QueryError, QueryData, QueryKeyType> &
  (
    | SingleSelectModeProps<
        SelectOptionValue<Model, Name>,
        null extends DeepValue<Model, Name> ? true : false
      >
    | MultipleSelectModeProps<SelectOptionValue<Model, Name>>
  ) &
  SelectModeMatch<Model, Name>;

// A radio writes only its offered primitive values; absence-only and unknown leaves cannot bind.
export type RadioFieldName<Model> = {
  [Name in DeepKeys<Model>]: 0 extends 1 & DeepValue<Model, Name>
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [never]
      ? never
      : [NonNullable<DeepValue<Model, Name>>] extends [string | number | boolean]
        ? Name
        : never;
}[DeepKeys<Model>];
// A dynamic name must accept every offered value at each possible leaf.
export type RadioOptionValue<Model, Name extends DeepKeys<Model>> = (
  Name extends DeepKeys<Model> ? (value: NonNullable<DeepValue<Model, Name>>) => void : never
) extends (value: infer Value) => void
  ? Value
  : never;
type ClearableRadioName<Model> = {
  [Name in RadioFieldName<Model>]: null extends DeepValue<Model, Name> ? Name : never;
}[RadioFieldName<Model>];
export type TenonFormRadioGroupOption<Value> = {
  value: Value;
  label: ReactNode;
  disabled?: boolean;
};
type RadioGroupOwnedKey = TenonOwnedControlKey | "children" | "render" | "role";
export type TenonFormRadioGroupProps<Model, Name extends DeepKeys<Model>> = {
  options: readonly TenonFormRadioGroupOption<RadioOptionValue<Model, Name>>[];
  optionStyle?: "radio" | "segment";
  allowClear?: [Name] extends [ClearableRadioName<Model>] ? boolean : false;
  slotProps?: {
    control?: Omit<RadioGroup.Props<DeepValue<Model, Name>>, RadioGroupOwnedKey> & {
      [Key in RadioGroupOwnedKey]?: never;
    };
  };
};

// An exact writable primitive array rejects tuples and incompatible separate-array unions.
export type CheckboxGroupFieldName<Model> = {
  [Name in DeepKeys<Model>]: 0 extends 1 & DeepValue<Model, Name>
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [readonly (infer Item)[]]
      ? [Item] extends [never]
        ? never
        : [Item] extends [string | number | boolean]
          ? [Item[]] extends [NonNullable<DeepValue<Model, Name>>]
            ? Name
            : never
          : never
      : never;
}[DeepKeys<Model>];
type ElementOf<Value> = NonNullable<Value> extends readonly (infer Item)[] ? Item : never;
// Every possible dynamic name must accept every offered value.
export type CheckboxGroupValue<Model, Name extends DeepKeys<Model>> = (
  Name extends DeepKeys<Model> ? (value: ElementOf<DeepValue<Model, Name>>) => void : never
) extends (value: infer Value) => void
  ? Value
  : never;
export type TenonFormCheckboxGroupOption<Value> = {
  value: Value;
  label: ReactNode;
  disabled?: boolean;
};
export type TenonFormCheckboxGroupProps<Model, Name extends DeepKeys<Model>> = {
  options: readonly TenonFormCheckboxGroupOption<CheckboxGroupValue<Model, Name>>[];
  allowClear?: boolean;
  showSelectAll?: boolean;
  minSelected?: number;
  maxSelected?: number;
  orientation?: "vertical" | "horizontal";
};

// Field options shared by the Item and every member. Separate validator generics retain native
// callback, schema and inferred error types for the selected name.
export type TenonFormFieldOptions<
  Model,
  Name extends DeepKeys<Model>,
  OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
> = Pick<
  UseFieldOptionsBound<
    Model,
    Name,
    DeepValue<Model, Name>,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync
  >,
  "name" | "validators" | "listeners" | "asyncAlways" | "asyncDebounceMs" | "mode"
> &
  TenonFormItemPresentationProps<DeepValue<Model, Name>, Name> & {
    defaultValue?: never;
    defaultMeta?: never;
    disableErrorFlat?: never;
    form?: never;
    value?: never;
    errorMap?: never;
    error?: never;
    isTouched?: never;
    isValid?: never;
    store?: never;
    controlProps?: never;
  };
// A member accepts only names of its value kind and adds its control's props.
export type TenonFormMember<Model, Kind extends DeepKeys<Model>, MemberProps> = <
  const Name extends Kind,
  OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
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
    MemberProps,
) => ReactNode;
