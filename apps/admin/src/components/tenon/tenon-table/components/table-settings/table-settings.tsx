import { RiSettings3Line } from "@remixicon/react";
import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTrigger } from "#/components/ui/dialog.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";
import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import { getColumnLabels } from "../../utils/column-labels.util.ts";
import { TableSettingsEditor } from "./components/table-settings-editor/table-settings-editor.tsx";

type TableSettingsProps<Row extends RowData, Value extends CellData> = {
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[];
  settings: ReturnType<typeof useTableSettings>;
  isCapped: boolean;
  enableColumnResizing: boolean;
  disabled?: boolean;
};

// Each opening owns a fresh draft; every native dismissal retires it and restores trigger focus.
export function TableSettings<Row extends RowData, Value extends CellData>({
  columns,
  settings,
  isCapped,
  enableColumnResizing,
  disabled = false,
}: TableSettingsProps<Row, Value>) {
  const { t } = useTranslation(["common"]);
  const [isOpen, setIsOpen] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);
  // Retire the old draft before unlock; the primitive still owns its mounted exit.
  if (disabled && isOpen) {
    setIsOpen(false);
  }
  // Reopening during the native exit animation still creates a fresh committed draft.
  function changeOpen(open: boolean) {
    if (disabled && open) {
      return;
    }
    if (open) {
      setDraftVersion((version) => version + 1);
    }
    setIsOpen(open);
  }
  return (
    <Dialog open={isOpen && !disabled} onOpenChange={changeOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button
                  type="button"
                  disabled={disabled}
                  variant="ghost"
                  aria-label={t("table.tools.settings")}
                  className={`${TABLE_TOOLBAR_ICON_CLASSES} focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50`}
                />
              }
            />
          }
        >
          <RiSettings3Line
            aria-hidden="true"
            className={cn(TABLE_ICON_FEEDBACK_CLASSES, isOpen && "text-primary")}
          />
        </TooltipTrigger>
        <TooltipContent>{t("table.tools.settings")}</TooltipContent>
      </Tooltip>
      <DialogContent
        inert={disabled || !isOpen}
        className="max-w-4xl gap-0 overflow-hidden p-0 sm:p-0"
      >
        <TableSettingsEditor
          key={draftVersion}
          settings={{
            ...settings,
            save: (next) => {
              if (!disabled && isOpen) {
                settings.save(next);
              }
            },
          }}
          labels={getColumnLabels(columns)}
          isCapped={isCapped}
          enableColumnResizing={enableColumnResizing}
          onClose={() => setIsOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
