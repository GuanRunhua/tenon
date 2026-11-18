import { RiDraggable } from "@remixicon/react";
import { motion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";
import { useSettingsColumnDrag } from "../../hooks/use-settings-column-drag.ts";
import { SettingsColumnRow } from "../settings-column-row/settings-column-row.tsx";

const SECTIONS = ["start", "center", "end"] as const;
type Section = (typeof SECTIONS)[number];
type SettingsColumnListProps = {
  value: ReconciledTableSettings;
  defaults: TableSettingsDefaults;
  label: (id: string) => string;
  onChange: (next: ReconciledTableSettings) => void;
  onReorder: (section: Section, ids: string[]) => void;
  onPin: (id: string, side: "start" | "end" | false) => void;
  showPins: boolean;
  announce: (text: string) => void;
};

// Visibility and reordering are independent; always-visible columns keep their grip and pins.
export function SettingsColumnList({
  value,
  defaults,
  label,
  onChange,
  onReorder,
  onPin,
  showPins,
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
    start: value.pinning.start.filter((id) => known.has(id)),
    center: value.order.filter(
      (id) => known.has(id) && !value.pinning.start.includes(id) && !value.pinning.end.includes(id),
    ),
    end: value.pinning.end.filter((id) => known.has(id)),
  };
  // A tap picks a row up as Space does; the next tap drops it, moving it to a tapped row of its group.
  function tap(id: string, section: Section) {
    if (!keyboardDrag) {
      setKeyboardDrag({ id, section, origin: [...sections[section]] });
      announce(t("table.settings.dragStarted", { column: label(id) }));
      return;
    }
    if (section === keyboardDrag.section && id !== keyboardDrag.id) {
      const ids = sections[section].filter((other) => other !== keyboardDrag.id);
      ids.splice(sections[section].indexOf(id), 0, keyboardDrag.id);
      onReorder(section, ids);
    }
    setKeyboardDrag(undefined);
    announce(t("table.settings.dragDropped", { column: label(keyboardDrag.id) }));
  }
  const drag = useSettingsColumnDrag(
    scrollerRef,
    sections,
    onReorder,
    // A pointer drag replaces the order, so a row picked up before it is put down unmoved.
    (id, canceled) => {
      setKeyboardDrag(undefined);
      announce(
        t(canceled ? "table.settings.dragCanceled" : "table.settings.dragDropped", {
          column: label(id),
        }),
      );
    },
    tap,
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
  }, [value.pinning]);
  // A pin moves its row to another group, so focus follows the row's new grip.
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
  // One adjacent move serves keyboard arrows.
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
  // Space creates an explicit keyboard drag; Escape rolls back that gesture without closing the popover.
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
    <>
      <div ref={scrollerRef} className="relative max-h-[min(70dvh,32rem)] min-w-0 overflow-y-auto">
        {SECTIONS.map(
          (section) =>
            // An empty pin group is not rendered; the unpinned group always is.
            (section === "center" || sections[section].length > 0) && (
              <section
                key={section}
                data-column-section={section}
                aria-label={t(`table.columns.${section}`)}
              >
                <h3 className="px-2 pt-2 pb-0.5 text-xs text-muted-foreground">
                  {t(`table.columns.${section}`)}
                </h3>
                <ul className="relative">
                  {sections[section].map((id) => {
                    const column = defaults.columns.find((entry) => entry.id === id);
                    if (!column) {
                      return null;
                    }
                    const labelId = `${listId}-${defaults.columns.indexOf(column)}`;
                    return (
                      <SettingsColumnRow
                        key={id}
                        column={column}
                        value={value}
                        section={section}
                        label={label(id)}
                        labelId={labelId}
                        hintId={`${listId}-hint`}
                        isDragging={drag.overlay?.id === id}
                        isKeyboardDragging={keyboardDrag?.id === id}
                        onChange={onChange}
                        onPin={pin}
                        showPins={showPins}
                        onPointerDown={(event) => drag.begin(event, id, section)}
                        onKeyDown={(event) => key(event, id, section)}
                      />
                    );
                  })}
                </ul>
              </section>
            ),
        )}
      </div>
      <p id={`${listId}-hint`} className="px-2 text-xs text-muted-foreground">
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
    </>
  );
}
