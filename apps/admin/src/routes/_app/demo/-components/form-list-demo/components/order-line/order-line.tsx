import { RiArrowDownSLine, RiArrowUpSLine, RiDeleteBinLine, RiDraggable } from "@remixicon/react";
import { m } from "motion/react";
import type { PointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { ORDER_LINE_EASE, ORDER_LINE_GRID } from "../../constants/form-list-demo.constants.ts";
import type { OrderForm } from "../../hooks/use-order-form.ts";
import type { OrderLineRow } from "../../types/form-list-demo.types.ts";

// In the table layout a read-only number aligns right under its column header, as the input it
// replaces does; phones' stacked cards keep it under its label, like the subtotal. Errors keep the
// field's own alignment.
const NUMBER_CELL =
  "min-w-0 [&_.tenon-form-read-only]:tabular-nums @xl:[&_.tenon-form-read-only]:text-right";

type OrderLineProps = {
  form: OrderForm;
  row: OrderLineRow;
  rowCount: number;
  // Structural controls: hidden when read-only, disabled when disabled or while a drag runs.
  hasStructure: boolean;
  isLocked: boolean;
  isHandleDisabled: boolean;
  isSlot: boolean;
  isReducedMotion: boolean;
  formatMoney: (value: number) => string;
  lineRef: (element: HTMLDivElement | null) => void;
  onGrab: (event: PointerEvent<HTMLElement>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

// One order line: its fields are bound members, its subtotal a Dependency of the same row.
export function OrderLine({
  form,
  row,
  rowCount,
  hasStructure,
  isLocked,
  isHandleDisabled,
  isSlot,
  isReducedMotion,
  formatMoney,
  lineRef,
  onGrab,
  onMove,
  onRemove,
}: OrderLineProps) {
  const { t } = useTranslation(["demo"]);
  const { TenonFormInput, TenonFormNumberInput, TenonFormDependency } = useTenonFormFields(form);
  const number = row.index + 1;
  const names = {
    name: row.getFieldName("name"),
    quantity: row.getFieldName("quantity"),
    price: row.getFieldName("price"),
  };
  return (
    <m.div
      ref={lineRef}
      data-line-key={row.key}
      data-drag-slot={isSlot || undefined}
      layout={isSlot ? false : "position"}
      transition={{ layout: { duration: isReducedMotion ? 0 : 0.18, ease: ORDER_LINE_EASE } }}
      className={cn(
        ORDER_LINE_GRID,
        "relative items-start border-t bg-card @xl:[&_.tenon-form-label-region]:sr-only",
        // Opacity, not visibility: a Button transitions visibility, so a released handle would stay
        // unfocusable for a frame and the drop could not return focus to it.
        "data-drag-slot:bg-muted/60 data-drag-slot:*:pointer-events-none data-drag-slot:*:opacity-0",
      )}
    >
      {hasStructure ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-line-action="drag"
          aria-label={t("formDemo.listFields.drag", { index: number })}
          disabled={isHandleDisabled}
          className="row-span-3 cursor-grab touch-none text-muted-foreground active:cursor-grabbing @xl:row-span-1"
          onPointerDown={onGrab}
        >
          <RiDraggable aria-hidden="true" />
        </Button>
      ) : (
        <span className="row-span-3 @xl:row-span-1" />
      )}
      <TenonFormConfigProvider layout="vertical">
        <div className="col-span-2 min-w-0 @xl:col-span-1">
          <TenonFormInput
            name={names.name}
            label={t("formDemo.listFields.nameLabel", { index: number })}
            required
            validators={{
              onBlur: ({ value }) =>
                value.trim() ? undefined : t("formDemo.listFields.nameRequired"),
            }}
          />
        </div>
        <div className={NUMBER_CELL}>
          <TenonFormNumberInput
            name={names.quantity}
            label={t("formDemo.listFields.quantityLabel", { index: number })}
            required
            slotProps={{ control: { className: "text-right tabular-nums" } }}
            validators={{
              onBlur: ({ value }) =>
                Number.isInteger(value) && value !== null && value > 0
                  ? undefined
                  : t("formDemo.listFields.quantityInvalid"),
            }}
          />
        </div>
        <div className={NUMBER_CELL}>
          <TenonFormNumberInput
            name={names.price}
            label={t("formDemo.listFields.priceLabel", { index: number })}
            decimalScale={2}
            slotProps={{ control: { className: "text-right tabular-nums" } }}
          />
        </div>
      </TenonFormConfigProvider>
      <div className="grid min-w-0 gap-1 @xl:py-1.5 @xl:text-right">
        <span className="text-xs text-muted-foreground @xl:sr-only">
          {t("formDemo.listFields.columns.subtotal")}
        </span>
        <TenonFormDependency names={[names.quantity, names.price]}>
          {(values) => (
            <output className="text-sm tabular-nums">
              {formatMoney((values[names.quantity] ?? 0) * (values[names.price] ?? 0))}
            </output>
          )}
        </TenonFormDependency>
      </div>
      <div className="flex items-start justify-end self-end @xl:self-start">
        {hasStructure && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-line-action="up"
              aria-label={t("formDemo.listFields.moveUp", { index: number })}
              disabled={isLocked || row.index === 0}
              className="text-muted-foreground"
              onClick={() => onMove(-1)}
            >
              <RiArrowUpSLine aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-line-action="down"
              aria-label={t("formDemo.listFields.moveDown", { index: number })}
              disabled={isLocked || row.index === rowCount - 1}
              className="text-muted-foreground"
              onClick={() => onMove(1)}
            >
              <RiArrowDownSLine aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-line-action="remove"
              aria-label={t("formDemo.listFields.remove", { index: number })}
              disabled={isLocked}
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20"
              onClick={onRemove}
            >
              <RiDeleteBinLine aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
    </m.div>
  );
}
