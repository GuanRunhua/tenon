import type { ActionProps } from "react-querybuilder";

import { Button } from "#/components/ui/button.tsx";
import { MAX_FILTER_RULES } from "@tenon/contracts";

// Adapted from the registry action; a bounded tree has no subgroup-adding action below the root.
export function QueryBuilderAction(props: ActionProps) {
  const { label, title, disabled, className = "", path, testID, context } = props;

  if (className.includes("ruleGroup-addGroup") && path.length > 0) {
    return null;
  }
  const state: unknown = context;
  const hasLimit =
    typeof state === "object" &&
    state !== null &&
    "ruleCount" in state &&
    typeof state.ruleCount === "number" &&
    state.ruleCount >= MAX_FILTER_RULES;
  return (
    <Button
      data-form-action=""
      type="button"
      variant="outline"
      className={`${className} h-10 pointer-coarse:h-11`}
      title={title}
      disabled={
        disabled || (hasLimit && (className.includes("addRule") || className.includes("addGroup")))
      }
      data-testid={testID}
      onClick={(event) => props.handleOnClick(event)}
    >
      {label}
    </Button>
  );
}
