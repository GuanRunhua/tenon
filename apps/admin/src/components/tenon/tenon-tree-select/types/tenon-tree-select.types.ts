import type { ReactNode } from "react";

import type {
  TenonTreeDataProps,
  TreeCheckedStrategy,
} from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";

// What the field shows for a selected node: its path from the top level, or its name alone.
export type TreeSelectDisplay = "path" | "name";

// What TenonTreeSelect shares with TenonFormTreeSelect, which sets the value, state and
// associations from its field instead.
export type TenonTreeSelectOptions<TNode> = TenonTreeDataProps<TNode> & {
  // Expanded when the popup opens; opening also expands the path to every selected node.
  defaultExpandedKeys?: readonly string[];
  showLine?: boolean;
  icon?: (node: TNode) => ReactNode;
  // Default path; a long path truncates its ancestors first, so the node's name stays visible.
  display?: TreeSelectDisplay;
  placeholder?: string;
  // Display text for selected keys whose nodes the tree has not loaded, such as a value in an
  // unexpanded lazy branch, often the path or name a record API returns beside the key. The field,
  // its tags and read-only display show it until the node loads, then the tree's own path or name;
  // a key without either shows as itself.
  valueLabels?: Readonly<Record<string, string>>;
};

type TenonTreeSelectFieldProps = {
  allowClear?: boolean;
  disabled?: boolean;
  // Shows the selection as text and tags, without the popup.
  readOnly?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  // Runs when focus leaves the field and its popup.
  onBlur?: () => void;
  // Controls the popup; without it the field keeps its own open state. onOpenChange receives the
  // field's open and close requests in both modes.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

// One node. A row click or Enter selects and closes the popup; `leafOnly` makes parents expand
// instead. Clear writes null.
export type TenonTreeSelectSingleProps = {
  multiple?: false;
  leafOnly?: boolean;
  value: string | null;
  onValueChange: (value: string | null) => void;
};

// Checked nodes as the tree reports them (`checkedStrategy`, or exactly the checked nodes with
// `checkStrictly`). Removing a tag unchecks its node with the cascade; Clear writes [].
export type TenonTreeSelectMultipleProps = {
  multiple: true;
  checkStrictly?: boolean;
  checkedStrategy?: TreeCheckedStrategy;
  value: readonly string[];
  onValueChange: (value: string[]) => void;
};

export type TenonTreeSelectProps<TNode> = TenonTreeSelectOptions<TNode> &
  TenonTreeSelectFieldProps &
  (TenonTreeSelectSingleProps | TenonTreeSelectMultipleProps);
