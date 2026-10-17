import type { DeepKeys, DeepValue } from "@tanstack/react-form";

import type { TenonTreeSelectOptions } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";
import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";

import type { TextFieldName } from "./tenon-form-fields.types.ts";
import type { TagFieldName } from "./tenon-form-tag.types.ts";

// TreeSelect writes node keys, which are strings of any content: a single name is a leaf that
// takes every string, as Input's, and a multiple name an ordinary string array, as TagInput's,
// each with any declared null or undefined. Literal unions and branded keys do not qualify.
export type TreeSelectFieldName<Model> = TextFieldName<Model> | TagFieldName<Model>;

// A single field clears to null only when its model declares null.
type SingleTreeSelectModeProps<Nullable extends boolean> = {
  multiple?: false;
  leafOnly?: boolean;
  allowClear?: Nullable extends true ? boolean : false;
  checkStrictly?: never;
  checkedStrategy?: never;
};
// Multiple fields clear to [].
type MultipleTreeSelectModeProps = {
  multiple: true;
  allowClear?: boolean;
  checkStrictly?: boolean;
  checkedStrategy?: TreeCheckedStrategy;
  leafOnly?: never;
};
// `multiple` must match the leaf: true for a string-array name, omitted or false for a string name.
type TreeSelectModeMatch<Model, Name extends DeepKeys<Model>> =
  Name extends TagFieldName<Model> ? { multiple: true } : { multiple?: false };

// The node type comes from `treeData`, which `loadChildren` and `icon` then receive typed.
export type TenonFormTreeSelectProps<
  Model,
  Name extends DeepKeys<Model>,
  TNode,
> = TenonTreeSelectOptions<TNode> &
  (
    | SingleTreeSelectModeProps<null extends DeepValue<Model, Name> ? true : false>
    | MultipleTreeSelectModeProps
  ) &
  TreeSelectModeMatch<Model, Name>;
