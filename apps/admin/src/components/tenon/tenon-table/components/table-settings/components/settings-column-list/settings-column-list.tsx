import { RiDraggable } from "@remixicon/react";
import { motion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Empty, EmptyHeader, EmptyTitle } from "#/components/ui/empty.tsx";

import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";
import { useSettingsColumnDrag } from "../../hooks/use-settings-column-drag.ts";
import { SettingsColumnRow } from "../settings-column-row/settings-column-row.tsx";

const SECTIONS = ["start", "center", "end"] as const;
type Section = (typeof SECTIONS)[number];
type SettingsColumnListProps = {
  draft: ReconciledTableSettings;
  defaults: TableSettingsDefaults;
  selected?: string;
  label: (id: string) => string;
  onSelect: (id: string) => void;
  onChange: (next: ReconciledTableSettings) => void;
  onReorder: (section: Section, ids: string[]) => void;
  onPin: (id: string, side: "start" | "end" | false) => void;
  announce: (text: string) => void;
};

// Visibility, selection and reordering are independent; always-visible columns keep their grip and menu.
export function SettingsColumnList({
  draft,
  defaults,
  selected,
  label,
  onSelect,
  onChange,
  onReorder,
  onPin,
  announce,
}: SettingsColumnListProps) {
  const { t } = useTranslation(["common"]);
  const listId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const focusAfterPin = useRef<string | undefined>(undefined);
  const [keyboardDrag, setKeyboardDrag] = useState<{
    id: string;
    section: Section;
    origin: string[];
  }>();
  const known = new Set(defaults.columns.map((column) => column.id));
  const sections = {
    start: draft.pinning.start.filter((id) => known.has(id)),
    center: draft.order.filter(
      (id) => known.has(id) && !draft.pinning.start.includes(id) && !draft.pinning.end.includes(id),
    ),
    end: draft.pinning.end.filter((id) => known.has(id)),
  };
  const drag = useSettingsColumnDrag(scrollerRef, sections, onReorder, (id, canceled) =>
    announce(
      t(canceled ? "table.settings.dragCanceled" : "table.settings.dragDropped", {
        column: label(id),
      }),
    ),
  );
  // Cross-section moves replace their row; resolve its new grip after React commits.
  useLayoutEffect(() => {
    const id = focusAfterPin.current;
    focusAfterPin.current = undefined;
    if (id === undefined) {
      return;
    }
    const row = [
      ...(scrollerRef.current?.querySelectorAll<HTMLElement>("[data-column-id]") ?? []),
    ].find((element) => element.dataset.columnId === id);
    row?.querySelector<HTMLElement>("[data-settings-grip]")?.focus({ preventScroll: true });
  }, [draft.pinning]);
  // Inline pin controls may unmount; menu focus resolves its replacement through the native popup.
  function pin(id: string, side: "start" | "end" | false) {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest<HTMLElement>("[data-column-id]")?.dataset.columnId === id
    ) {
      focusAfterPin.current = id;
    }
    setKeyboardDrag(undefined);
    onPin(id, side);
  }
  // One adjacent move serves keyboard arrows and the accessible tap menu.
  function move(id: string, section: Section, direction: -1 | 1) {
    const ids = [...sections[section]];
    const index = ids.indexOf(id);
    const neighbor = ids[index + direction];
    if (!neighbor) {
      return;
    }
    ids[index] = neighbor;
    ids[index + direction] = id;
    onReorder(section, ids);
    announce(
      t(direction === -1 ? "table.columns.movedUp" : "table.columns.movedDown", {
        column: label(id),
      }),
    );
  }
  // Space creates an explicit keyboard drag; Escape rolls back that gesture without closing the dialog.
  function key(event: KeyboardEvent<HTMLElement>, id: string, section: Section) {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      move(id, section, event.key === "ArrowUp" ? -1 : 1);
      event.currentTarget.focus({ preventScroll: true });
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (keyboardDrag) {
        setKeyboardDrag(undefined);
        announce(t("table.settings.dragDropped", { column: label(id) }));
      } else {
        setKeyboardDrag({ id, section, origin: [...sections[section]] });
        announce(t("table.settings.dragStarted", { column: label(id) }));
      }
    } else if (event.key === "Escape" && keyboardDrag) {
      event.preventDefault();
      event.stopPropagation();
      onReorder(keyboardDrag.section, keyboardDrag.origin);
      setKeyboardDrag(undefined);
      announce(t("table.settings.dragCanceled", { column: label(id) }));
    }
  }
  return (
    <div
      ref={scrollerRef}
      className="relative min-w-0 px-4 py-5 sm:max-h-[min(50dvh,460px)] sm:overflow-y-auto sm:px-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("table.columns.title")}</h3>
        <span className="text-sm text-muted-foreground">
          {t("table.settings.visibleCount", {
            visible: defaults.columns.length - draft.hidden.filter((id) => known.has(id)).length,
            total: defaults.columns.length,
          })}
        </span>
      </div>
      <div className="space-y-5">
        {SECTIONS.map((section) => (
          <section
            key={section}
            data-column-section={section}
            aria-label={t(`table.columns.${section}`)}
          >
            <h4 className="mb-2 text-xs font-medium text-muted-foreground">
              {t(`table.columns.${section}`)}
            </h4>
            <ul className="relative space-y-1">
              {sections[section].map((id, index) => {
                const column = defaults.columns.find((entry) => entry.id === id);
                if (!column) {
                  return null;
                }
                const labelId = `${listId}-${defaults.columns.indexOf(column)}`;
                return (
                  <SettingsColumnRow
                    listRef={scrollerRef}
                    key={id}
                    column={column}
                    draft={draft}
                    section={section}
                    index={index}
                    count={sections[section].length}
                    selected={selected}
                    label={label(id)}
                    labelId={labelId}
                    hintId={`${listId}-hint`}
                    isDragging={drag.overlay?.id === id}
                    isKeyboardDragging={keyboardDrag?.id === id}
                    onSelect={onSelect}
                    onChange={onChange}
                    onPin={pin}
                    onMove={(direction) => move(id, section, direction)}
                    onPointerDown={(event) => drag.begin(event, id, section)}
                    onKeyDown={(event) => key(event, id, section)}
                  />
                );
              })}
            </ul>
            {sections[section].length === 0 && (
              <Empty size="compact">
                <EmptyHeader>
                  <EmptyTitle>{t("table.settings.emptySection")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </section>
        ))}
      </div>
      <p id={`${listId}-hint`} className="mt-5 text-sm text-muted-foreground">
        {t("table.settings.dragHint")}
      </p>
      {drag.overlay &&
        createPortal(
          <motion.div
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 z-(--tn-z-drag) flex items-center gap-2 rounded-lg bg-popover px-3 text-sm shadow-lg"
            style={{ x: drag.x, y: drag.y, width: drag.overlay.width, height: drag.overlay.height }}
          >
            <RiDraggable aria-hidden="true" className="size-4" />
            {label(drag.overlay.id)}
          </motion.div>,
          document.body,
        )}
    </div>
  );
}
