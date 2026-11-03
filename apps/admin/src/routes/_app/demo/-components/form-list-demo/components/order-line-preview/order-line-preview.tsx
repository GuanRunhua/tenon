import { RiDraggable } from "@remixicon/react";
import { m } from "motion/react";
import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { ORDER_LINE_GRID } from "../../constants/form-list-demo.constants.ts";
import type { OrderForm } from "../../hooks/use-order-form.ts";
import type { OrderLineRow } from "../../types/form-list-demo.types.ts";

// The lifted copy of the dragged line: a picture of its current values, never a second field, that
// follows the pointer at the slot's height, hidden from assistive technology and pointer input.
export function OrderLinePreview({
  form,
  row,
  y,
  height,
  formatMoney,
}: {
  form: OrderForm;
  row: OrderLineRow;
  y: MotionValue<number>;
  height: number | undefined;
  formatMoney: (value: number) => string;
}) {
  const { t } = useTranslation(["demo"]);
  const { TenonFormDependency } = useTenonFormFields(form);
  const names = {
    name: row.getFieldName("name"),
    quantity: row.getFieldName("quantity"),
    price: row.getFieldName("price"),
  };
  return (
    <m.div
      aria-hidden="true"
      inert
      style={{ y, height }}
      className={cn(
        ORDER_LINE_GRID,
        "pointer-events-none absolute inset-x-0 top-0 z-10 items-start rounded-xl border bg-card shadow-lg",
      )}
    >
      <span className="row-span-3 flex size-8 items-center justify-center text-muted-foreground @xl:row-span-1 pointer-coarse:size-11">
        <RiDraggable className="size-4" />
      </span>
      <TenonFormDependency names={[names.name, names.quantity, names.price]}>
        {(values) => (
          <>
            <PreviewValue
              label={t("formDemo.listFields.columns.name")}
              className="col-span-2 @xl:col-span-1"
            >
              <span className="truncate">{values[names.name]}</span>
            </PreviewValue>
            <PreviewValue label={t("formDemo.listFields.columns.quantity")} isNumber>
              {values[names.quantity]}
            </PreviewValue>
            <PreviewValue label={t("formDemo.listFields.columns.price")} isNumber>
              {values[names.price]}
            </PreviewValue>
            <span className="grid gap-1 text-sm tabular-nums @xl:py-1.5 @xl:text-right">
              <span className="text-xs text-muted-foreground @xl:hidden">
                {t("formDemo.listFields.columns.subtotal")}
              </span>
              {formatMoney((values[names.quantity] ?? 0) * (values[names.price] ?? 0))}
            </span>
          </>
        )}
      </TenonFormDependency>
    </m.div>
  );
}

// A value drawn like the line's labelled input; phones show the label as the line does.
function PreviewValue({
  label,
  isNumber = false,
  className,
  children,
}: {
  label: string;
  isNumber?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("grid min-w-0 gap-2", className)}>
      <span className="text-sm font-medium @xl:hidden">{label}</span>
      <span
        className={cn(
          "flex h-8 min-w-0 items-center rounded-lg border px-2.5 text-sm pointer-coarse:h-11",
          isNumber && "justify-end tabular-nums",
        )}
      >
        {children}
      </span>
    </span>
  );
}
