import { RiAddLine } from "@remixicon/react";
import { useSelector } from "@tanstack/react-form";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyHeader, EmptyTitle } from "#/components/ui/empty.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { ORDER_LINE_GRID } from "../../constants/form-list-demo.constants.ts";
import type { OrderForm } from "../../hooks/use-order-form.ts";
import { useOrderLineDrag } from "../../hooks/use-order-line-drag.ts";
import type { OrderLineBinding, OrderLineRow } from "../../types/form-list-demo.types.ts";
import { OrderLinePreview } from "../order-line-preview/order-line-preview.tsx";
import { OrderLine } from "../order-line/order-line.tsx";

type OrderLinesProps = {
  form: OrderForm;
  binding: OrderLineBinding;
  // The business submit and reset end a drag preview through this before they act.
  cancelDragRef: RefObject<() => void>;
  onKeysChange: (keys: string) => void;
};
// A control to focus once React has rendered the result of an action; no key means Add.
type FocusTarget = { key?: string; selector: string };

// The line items the List's render props compose: project Buttons, focus placement after each
// action and the Demo-owned drag. The List itself renders no row UI.
export function OrderLines({ form, binding, cancelDragRef, onKeysChange }: OrderLinesProps) {
  const { t, i18n } = useTranslation(["demo"]);
  const { TenonFormDependency } = useTenonFormFields(form);
  const { rows, add, readOnly, disabled } = binding;
  const listRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const lines = useRef(new Map<string, HTMLElement>());
  const focusTarget = useRef<FocusTarget | undefined>(undefined);
  const drag = useOrderLineDrag({
    listRef,
    keys: rows.map((row) => row.key),
    isEnabled: !readOnly && !disabled,
    onDrop: (key, destination) => rows.find((row) => row.key === key)?.moveTo(destination),
    onSettle: (key) => {
      focusTarget.current = { key, selector: '[data-line-action="drag"]' };
    },
  });
  const money = useMemo(
    () => new Intl.NumberFormat(i18n.language, { style: "currency", currency: "CNY" }),
    [i18n.language],
  );
  const formatMoney = (value: number) => money.format(Number.isFinite(value) ? value : 0);
  const items = useSelector(form.store, (state) => state.values.items);
  // UI keys beside business IDs, for the inspector only; they never enter the model.
  const keyText = JSON.stringify(
    rows.map((row) => ({ key: row.key, id: items[row.index]?.id ?? null })),
    null,
    2,
  );
  useEffect(() => onKeysChange(keyText), [onKeysChange, keyText]);
  useLayoutEffect(() => {
    cancelDragRef.current = drag.cancel;
  });
  // Focus moves only after an action taken from inside its row, never on unrelated updates.
  useLayoutEffect(() => {
    const target = focusTarget.current;
    if (!target) {
      return;
    }
    const element =
      target.key === undefined
        ? addRef.current
        : lines.current.get(target.key)?.querySelector<HTMLElement>(target.selector);
    // A drag slot hides its children, which cannot take focus; wait for the render that releases it.
    if (element?.closest("[data-drag-slot]")) {
      return;
    }
    focusTarget.current = undefined;
    element?.focus();
  });
  function hasFocus(row: OrderLineRow) {
    return lines.current.get(row.key)?.contains(document.activeElement) ?? false;
  }
  function addLine() {
    const added = add({ name: "", quantity: 1, price: 0 });
    if (added) {
      focusTarget.current = { key: added.key, selector: "input" };
    }
  }
  // Deleting the focused row moves to the next row's delete, then the previous row's, then Add.
  function removeLine(row: OrderLineRow) {
    if (hasFocus(row)) {
      const next = rows[row.index + 1] ?? rows[row.index - 1];
      focusTarget.current = { key: next?.key, selector: '[data-line-action="remove"]' };
    }
    row.remove();
  }
  // A move keeps focus on the same row's button, or its other direction at a boundary.
  function moveLine(row: OrderLineRow, direction: -1 | 1) {
    const destination = row.index + direction;
    if (hasFocus(row)) {
      const isEdge = direction === -1 ? destination === 0 : destination === rows.length - 1;
      const pressed = direction === -1 ? "up" : "down";
      const opposite = direction === -1 ? "down" : "up";
      focusTarget.current = {
        key: row.key,
        selector: `[data-line-action="${isEdge ? opposite : pressed}"]`,
      };
    }
    row.moveTo(destination);
  }
  const ordered = drag.order.flatMap((key) => rows.filter((row) => row.key === key));
  const dragged = rows.find((row) => row.key === drag.draggedKey);
  return (
    <div className="@container min-w-0 overflow-hidden rounded-xl border">
      <div
        aria-hidden="true"
        className={cn(
          ORDER_LINE_GRID,
          "hidden bg-muted text-xs font-medium text-muted-foreground @xl:grid",
        )}
      >
        <span />
        <span>{t("formDemo.listFields.columns.name")}</span>
        <span className="text-right">{t("formDemo.listFields.columns.quantity")}</span>
        <span className="text-right">{t("formDemo.listFields.columns.price")}</span>
        <span className="text-right">{t("formDemo.listFields.columns.subtotal")}</span>
        <span />
      </div>
      <div ref={listRef} className="relative">
        {ordered.map((row) => (
          <OrderLine
            key={row.key}
            form={form}
            row={row}
            rowCount={rows.length}
            hasStructure={!readOnly}
            isLocked={disabled || drag.isActive}
            isHandleDisabled={disabled}
            isSlot={drag.draggedKey === row.key}
            isReducedMotion={drag.isReducedMotion}
            formatMoney={formatMoney}
            lineRef={(element) => {
              if (!element) {
                return undefined;
              }
              lines.current.set(row.key, element);
              return () => {
                lines.current.delete(row.key);
              };
            }}
            onGrab={(event) => drag.begin(event, row.key)}
            onMove={(direction) => moveLine(row, direction)}
            onRemove={() => removeLine(row)}
          />
        ))}
        {dragged && (
          <OrderLinePreview
            form={form}
            row={dragged}
            y={drag.y}
            height={drag.draggedHeight}
            formatMoney={formatMoney}
          />
        )}
      </div>
      {rows.length === 0 && (
        <Empty size="compact" className="border-t">
          <EmptyHeader>
            <EmptyTitle>{t("formDemo.listFields.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      {drag.isActive && (
        <p className="border-t bg-(--brand-soft) px-3 py-1.5 text-sm">
          {t("formDemo.listFields.dragTip")}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 border-t py-2 pr-3 pl-2 @max-xl:flex-col-reverse @max-xl:items-stretch">
        {readOnly ? (
          <span />
        ) : (
          <Button
            ref={addRef}
            type="button"
            variant="outline"
            disabled={disabled || drag.isActive}
            onClick={addLine}
          >
            <RiAddLine aria-hidden="true" />
            {t("formDemo.listFields.add")}
          </Button>
        )}
        <TenonFormDependency names={["items[*].quantity", "items[*].price"]}>
          {(values) => (
            <span className="text-sm text-muted-foreground">
              {t("formDemo.listFields.total")}
              <output className="ml-1.5 font-semibold text-foreground tabular-nums">
                {formatMoney(
                  values["items[*].quantity"].reduce<number>(
                    (sum, quantity, index) =>
                      sum + (quantity ?? 0) * (values["items[*].price"][index] ?? 0),
                    0,
                  ),
                )}
              </output>
            </span>
          )}
        </TenonFormDependency>
      </div>
    </div>
  );
}
