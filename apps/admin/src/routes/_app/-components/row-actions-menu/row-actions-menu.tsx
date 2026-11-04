import { useContext } from "react";
import { useTranslation } from "react-i18next";

import {
  TableActionsContext,
  useTableRowState,
} from "#/components/tenon/tenon-table/hooks/use-table-actions-context.ts";
import { Button } from "#/components/ui/button.tsx";
import { ActionsMenu } from "#/routes/_app/-components/actions-menu/actions-menu.tsx";
import type { ActionsMenuItem } from "#/routes/_app/-components/actions-menu/actions-menu.tsx";

export type RowActionsMenuItem = ActionsMenuItem;
type RowActionsMenuProps = { rowId: string; label: string; items: readonly RowActionsMenuItem[] };
// Modules declare operations; the shared menu retains trigger, grouping and keyboard primitives.
// The row's busy state drives the trigger, and a closing menu returns focus through the table.
export function RowActionsMenu({ rowId, label, items }: RowActionsMenuProps) {
  const { t } = useTranslation(["common"]);
  const { isBusy } = useTableRowState(rowId);
  const actions = useContext(TableActionsContext);
  return (
    <ActionsMenu
      label={t("actions.forRow", { name: label })}
      items={items}
      isBusy={isBusy}
      // Base UI otherwise snapshots a detached trigger or focuses a table's first tabbable child.
      onReturnFocus={actions ? (trigger) => actions.returnFocus(rowId, trigger) : undefined}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          data-row-action-id={rowId}
          className="size-8 pointer-coarse:size-11"
        />
      }
    />
  );
}
