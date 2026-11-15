import { RiArrowLeftLine, RiRestartLine } from "@remixicon/react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";

import type { useTableSettings } from "../../../../hooks/use-table-settings.ts";
import { tableSettingsSchema } from "../../../../schemas/table-settings.schema.ts";
import type { getColumnLabels } from "../../../../utils/column-labels.util.ts";
import { pinTableColumn, reconcileTableSettings } from "../../../../utils/table-settings.util.ts";
import { ColumnDetails } from "../column-details/column-details.tsx";
import { SettingsColumnList } from "../settings-column-list/settings-column-list.tsx";

type TableSettingsEditorProps = {
  settings: ReturnType<typeof useTableSettings>;
  labels: ReturnType<typeof getColumnLabels>;
  isCapped: boolean;
  enableColumnResizing: boolean;
  onClose: () => void;
};
const DENSITY_KEYS = {
  compact: "table.density.compact",
  standard: "table.density.standard",
  comfortable: "table.density.comfortable",
} as const;

// Only this mounted editor changes the draft; its owner receives one fully validated Save.
export function TableSettingsEditor({
  settings,
  labels,
  isCapped,
  enableColumnResizing,
  onClose,
}: TableSettingsEditorProps) {
  const { t } = useTranslation(["common"]);
  const fieldId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnsButtonRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(settings.value);
  const [selected, setSelected] = useState(settings.value.order[0]);
  const [resetVersion, setResetVersion] = useState(0);
  const [announcement, setAnnouncement] = useState({ text: "", sequence: 0 });
  const column =
    settings.defaults.columns.find((entry) => entry.id === selected) ??
    settings.defaults.columns[0];
  const isValid =
    tableSettingsSchema.safeParse(draft).success &&
    settings.defaults.columns.every((entry) => {
      const width = draft.sizes[entry.id] ?? entry.size;
      return Number.isFinite(width) && width >= entry.minSize && width <= entry.maxSize;
    });
  const next = isValid ? reconcileTableSettings(settings.defaults, draft) : undefined;
  const hasChanges = next !== undefined && JSON.stringify(next) !== JSON.stringify(settings.value);
  // Label renderers remain opaque, including native display columns.
  function label(id: string) {
    return labels.get(id)?.label ?? id;
  }
  // Narrow screens bring the selected details and their return action into the same viewport.
  function selectColumn(id: string) {
    setSelected(id);
    if (!window.matchMedia("(min-width: 640px)").matches) {
      columnsButtonRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
      columnsButtonRef.current?.focus({ preventScroll: true });
    }
  }
  // Resolve the current row after draft reordering or pinning rather than retaining a stale node.
  function returnToColumns() {
    if (!column) {
      return;
    }
    const selector = [
      ...(scrollRef.current?.querySelectorAll<HTMLButtonElement>("[data-column-id] button") ?? []),
    ].find(
      (button) =>
        button.closest<HTMLElement>("[data-column-id]")?.dataset.columnId === column.id &&
        button.getAttribute("aria-label") === label(column.id),
    );
    selector?.scrollIntoView({ block: "nearest", behavior: "instant" });
    selector?.focus({ preventScroll: true });
  }
  // Repeated moves are individually announced without moving keyboard focus.
  function announce(text: string) {
    setAnnouncement((previous) => ({ text, sequence: previous.sequence + 1 }));
  }
  function reorder(section: "start" | "center" | "end", ids: string[]) {
    setDraft((value) => {
      let index = 0;
      return section === "center"
        ? {
            ...value,
            order: value.order.map((id) => (ids.includes(id) ? (ids[index++] ?? id) : id)),
          }
        : { ...value, pinning: { ...value.pinning, [section]: ids } };
    });
  }
  // Pin actions affect saved choices; temporary viewport caps belong to the native grid.
  function pin(id: string, side: "start" | "end" | false) {
    setDraft((value) => pinTableColumn(value, id, side));
    let key: "table.columns.pinnedStart" | "table.columns.pinnedEnd" | "table.columns.unpinned" =
      "table.columns.unpinned";
    if (side === "start") {
      key = "table.columns.pinnedStart";
    }
    if (side === "end") {
      key = "table.columns.pinnedEnd";
    }
    announce(t(key, { column: label(id) }));
  }
  // Full reset is local and leaves absent-column preservation to the existing owner at Save.
  function reset() {
    setDraft(reconcileTableSettings(settings.defaults, null));
    setResetVersion((version) => version + 1);
  }
  return (
    <>
      <DialogHeader className="shrink-0 px-5 pt-6 pb-5 sm:px-6">
        <DialogTitle>{t("table.settings.title")}</DialogTitle>
        <DialogDescription className="pr-5">{t("table.settings.description")}</DialogDescription>
      </DialogHeader>
      <div ref={scrollRef} className="min-h-0 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 border-y bg-muted/30 px-5 py-4 sm:px-6">
          <fieldset
            aria-describedby={`${fieldId}-density-description`}
            className="m-0 min-w-0 border-0 p-0"
          >
            <legend className="mb-2 text-sm font-medium">{t("table.tools.density")}</legend>
            <div className="flex flex-wrap gap-1 rounded-lg border bg-background p-1">
              {tableSettingsSchema.shape.density.unwrap().options.map((density) => (
                <Button
                  key={density}
                  type="button"
                  variant="ghost"
                  aria-pressed={draft.density === density}
                  className="h-8 px-3 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-tn-brand-selected aria-pressed:text-primary aria-pressed:inset-ring aria-pressed:inset-ring-tn-brand-selected-edge aria-pressed:hover:bg-tn-brand-selected aria-pressed:hover:text-primary dark:aria-pressed:hover:bg-tn-brand-selected dark:aria-pressed:hover:text-primary forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:-outline-offset-2 forced-colors:aria-pressed:outline-[Highlight] forced-colors:aria-pressed:outline-solid pointer-coarse:h-11"
                  onClick={() => setDraft((value) => ({ ...value, density }))}
                >
                  {t(DENSITY_KEYS[density])}
                </Button>
              ))}
            </div>
            <p id={`${fieldId}-density-description`} className="mt-2 text-sm text-muted-foreground">
              {t(`table.density.${draft.density}Description`)}
            </p>
          </fieldset>
          <label className="flex min-h-10 items-center gap-2 pointer-coarse:min-h-11">
            <Checkbox
              aria-labelledby={`${fieldId}-resizing`}
              checked={enableColumnResizing && draft.enableColumnResizing}
              disabled={!enableColumnResizing}
              onCheckedChange={(checked) =>
                setDraft((value) => ({ ...value, enableColumnResizing: checked === true }))
              }
            />
            <span id={`${fieldId}-resizing`} className="text-sm font-medium">
              {t("table.settings.resizing")}
            </span>
          </label>
        </div>
        {!enableColumnResizing && (
          <p className="px-5 pt-3 text-sm text-muted-foreground sm:px-6">
            {t("table.settings.resizingDisabled")}
          </p>
        )}
        <div className="grid min-w-0 sm:grid-cols-[minmax(0,1.2fr)_minmax(240px,1fr)]">
          <SettingsColumnList
            key={resetVersion}
            draft={draft}
            defaults={settings.defaults}
            selected={column?.id}
            label={label}
            onSelect={selectColumn}
            onChange={setDraft}
            onReorder={reorder}
            onPin={pin}
            announce={announce}
          />
          {column && (
            <div className="min-w-0 sm:contents">
              <Button
                ref={columnsButtonRef}
                type="button"
                variant="ghost"
                className="mx-5 mt-4 h-11 gap-2 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid sm:hidden forced-colors:focus-visible:outline-[Highlight]"
                onClick={returnToColumns}
              >
                <RiArrowLeftLine aria-hidden="true" />
                {t("table.columns.title")}
              </Button>
              <ColumnDetails
                key={`${column.id}:${resetVersion}`}
                column={column}
                label={label(column.id)}
                draft={draft}
                onChange={setDraft}
              />
            </div>
          )}
        </div>
        {isCapped && (
          <div className="space-y-2 border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">
            <p>{t("table.columns.capNote")}</p>
          </div>
        )}
      </div>
      <DialogFooter className="m-0 shrink-0 px-5 sm:m-0 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          className="h-10 gap-2 focus-visible:outline-2 focus-visible:outline-ring sm:mr-auto pointer-coarse:h-11"
          onClick={reset}
        >
          <RiRestartLine aria-hidden="true" />
          {t("table.columns.reset")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11"
          onClick={onClose}
        >
          {t("actions.cancel")}
        </Button>
        <Button
          type="button"
          className="h-10 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11"
          disabled={!isValid || !hasChanges}
          onClick={() => {
            if (next) {
              settings.save(next);
              onClose();
            }
          }}
        >
          {t("actions.save")}
        </Button>
      </DialogFooter>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        <span key={announcement.sequence}>{announcement.text}</span>
      </div>
    </>
  );
}
