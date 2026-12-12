import type { DeepValue, FieldAsyncValidateOrFn, FieldValidateOrFn } from "@tanstack/react-form";
import { use } from "react";
import type { ComponentProps } from "react";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  TenonFormTreeSelectProps,
  TreeSelectFieldName,
} from "../../../types/tenon-form-tree-select.types.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import type {
  TenonFormTreeSelect,
  TreeSelectReadOnly,
  TreeSelectSelection,
} from "../tenon-form-tree-select.tsx";

const treeSelectModuleLoader = createLazyModuleLoader(
  () => import("../tenon-form-tree-select.tsx"),
);

function LazyTreeSelectControl<
  Model,
  Name extends TreeSelectFieldName<Model>,
  TNode extends object,
>(props: ComponentProps<typeof TenonFormTreeSelect<Model, Name, TNode>>) {
  const { TenonFormTreeSelect: Control } = use(treeSelectModuleLoader.load());
  return <Control {...props} />;
}

function LazyTreeSelectReadOnly<TNode extends object>(
  props: ComponentProps<typeof TreeSelectReadOnly<TNode>>,
) {
  const { TreeSelectReadOnly: ReadOnly } = use(treeSelectModuleLoader.load());
  return <ReadOnly {...props} />;
}

// Binds TreeSelect to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTreeSelect<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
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
            <LazyBoundary
              fallback={<TenonFormControlFallback />}
              variant="inline"
              onRetry={treeSelectModuleLoader.reset}
            >
              <LazyTreeSelectReadOnly
                value={value}
                options={options}
                isMultiple={selection.isMultiple}
              />
            </LazyBoundary>
          ))
        }
      >
        {({ field, controlProps }) => (
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={treeSelectModuleLoader.reset}
          >
            <LazyTreeSelectControl
              field={field}
              controlProps={controlProps}
              options={options}
              selection={selection}
            />
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTreeSelect;
}
