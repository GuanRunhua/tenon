import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";

import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  TenonFormTreeSelectProps,
  TreeSelectFieldName,
} from "../../../types/tenon-form-tree-select.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormTreeSelect as TreeSelectControl,
  TreeSelectReadOnly,
} from "../tenon-form-tree-select.tsx";
import type { TreeSelectSelection } from "../tenon-form-tree-select.tsx";

// Binds TreeSelect to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTreeSelect<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
>(
  form: ReactFormExtendedApi<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
  TenonFormItem: TenonFormItemComponent<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
) {
  // TreeSelect takes a string name, or a string-array name with `multiple`; its node type comes
  // from `treeData`, and read-only shows the path or name as `display` asks.
  function TenonFormTreeSelect<
    const Name extends TreeSelectFieldName<Model>,
    TNode extends object,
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
      TenonFormTreeSelectProps<Model, Name, TNode>,
  ) {
    const {
      treeData,
      fieldNames,
      loadChildren,
      defaultExpandedKeys,
      showLine,
      icon,
      display,
      placeholder,
      valueLabels,
      multiple,
      allowClear = false,
      leafOnly,
      checkStrictly,
      checkedStrategy,
      renderReadOnly,
      ...itemOptions
    } = props;
    const options = {
      treeData,
      fieldNames,
      loadChildren,
      defaultExpandedKeys,
      showLine,
      icon,
      display,
      placeholder,
      valueLabels,
    };
    const selection: TreeSelectSelection =
      multiple === true
        ? { isMultiple: true, isClearable: allowClear, checkStrictly, checkedStrategy }
        : { isMultiple: false, isClearable: allowClear, leafOnly };
    return (
      <TenonFormItem
        {...itemOptions}
        renderReadOnly={
          renderReadOnly ??
          (({ value }) => (
            <TreeSelectReadOnly value={value} options={options} isMultiple={selection.isMultiple} />
          ))
        }
      >
        {({ field, controlProps }) => (
          <TreeSelectControl
            field={field}
            controlProps={controlProps}
            options={options}
            selection={selection}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTreeSelect;
}
