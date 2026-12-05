import type { CellContext, CellData } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";

import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { Button } from "#/components/ui/button.tsx";

import {
  useOptionalEditableSession,
  useEditableTableContext,
} from "../../hooks/use-editable-table-context.ts";

const CARD_ACTION_CLASSES =
  "-my-1 in-data-[slot=table-card-actions]:my-0 in-data-[slot=table-card-actions]:flex-1";

// One stable native cell component keeps the action group independent of column factory identities.
// In an edited card's actions row, Cancel and Save drop the row margin and share its width.
export function EditableTableActions<Data extends { id: string }, Value extends CellData>({
  row,
}: CellContext<typeof TENON_TABLE_FEATURES, Data, Value>) {
  const { t } = useTranslation(["common"]);
  const table = useEditableTableContext();
  const session = useOptionalEditableSession();
  if (session?.id === row.original.id) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={CARD_ACTION_CLASSES}
          data-editable-cancel=""
          disabled={!session.canCancel}
          onClick={session.cancel}
        >
          {t("actions.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          className={CARD_ACTION_CLASSES}
          disabled={!session.canSave}
          aria-busy={session.isPending}
        >
          {t("actions.save")}
        </Button>
      </div>
    );
  }
  const state = table.getEditState(row.original.id);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="-my-1"
      data-editable-row-id={row.original.id}
      disabled={session?.isPending || table.isSealed || !state.canEdit || state.isDeleted}
      title={state.reason}
      onClick={() => {
        void table.edit(row.original.id);
      }}
    >
      {t("form.editableTable.edit")}
    </Button>
  );
}
