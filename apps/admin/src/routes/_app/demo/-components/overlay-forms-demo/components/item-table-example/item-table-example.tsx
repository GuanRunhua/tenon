import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import type { OverlayDemoFormConfig } from "../../types/overlay-forms-demo.types.ts";
import { ItemDrawer } from "./components/item-drawer/item-drawer.tsx";
import type { OrderItem } from "./types/order-item.types.ts";
import { getOrderItemIssues } from "./utils/order-item.util.ts";

type Order = { title: string; items: OrderItem[] };
// The second item breaks the quantity rule, so a page submit has a row to mark.
const ORDER: Order = {
  title: "Office supplies — October",
  items: [
    { id: "paper", name: "A4 paper, 5 reams", quantity: 10, unitPrice: 4.5 },
    { id: "toner", name: "Toner cartridge", quantity: 0, unitPrice: 89 },
  ],
};
const SUBMIT_DELAY_MS = 900;
const openItemDrawer = createDialogOpener(ItemDrawer);

type ItemTableExampleProps = { config: TenonFormConfig; formConfig: OverlayDemoFormConfig };

// Scenario 2: a page form whose items are edited as copies in a Drawer. A confirmed copy is written
// back with native array methods; only the page's own Submit submits the order.
export function ItemTableExample({ config, formConfig }: ItemTableExampleProps) {
  const { t } = useTranslation(["demo", "common"]);
  const [submittedTotal, setSubmittedTotal] = useState<number | null>(null);
  // Items are checked when the page submits; after that, every write-back checks them again.
  const form = useTenonForm({
    defaultValues: ORDER,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: ({ value }) =>
        value.items.some((item) => getOrderItemIssues(item, t).length > 0)
          ? t("formDemo.overlayFields.items.fixItems")
          : undefined,
    },
    onSubmit: async ({ value }) => {
      await new Promise((resolve) => setTimeout(resolve, SUBMIT_DELAY_MS));
      setSubmittedTotal(value.items.length);
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  const items = useSelector(form.store, (state) => state.values.items);
  // Rows show their errors once a page submit has checked them.
  const isChecked = useSelector(form.store, (state) => state.submissionAttempts > 0);
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  // Items stay as submitted while the page's own submission is pending.
  const isLocked = Boolean(config.readOnly || config.disabled) || isSubmitting;
  const labels = {
    name: t("formDemo.overlayFields.items.item"),
    quantity: t("formDemo.overlayFields.items.quantity"),
    unitPrice: t("formDemo.overlayFields.items.unitPrice"),
  };
  // A row the page marked invalid opens with its errors shown; a new item always starts clean.
  function openItem(item: OrderItem, isNew: boolean) {
    void openItemDrawer({
      item,
      isNew,
      revealErrorsOnOpen: !isNew && isChecked && getOrderItemIssues(item, t).length > 0,
      formConfig,
      onApply: (next) => {
        const index = form.getFieldValue("items").findIndex(({ id }) => id === next.id);
        if (index === -1) {
          form.pushFieldValue("items", next);
        } else {
          void form.replaceFieldValue("items", index, next);
        }
      },
    });
  }
  return (
    <DemoBlock
      title={t("formDemo.overlayFields.items.title")}
      description={t("formDemo.overlayFields.items.description")}
    >
      <TenonForm form={form} {...config} onSubmitCapture={() => setSubmittedTotal(null)}>
        <FieldGroup>
          <TenonFormInput
            name="title"
            label={t("formDemo.overlayFields.items.order")}
            required
            validators={{
              onSubmit: ({ value }) =>
                value.trim() === "" ? t("common:validation.required") : undefined,
            }}
          />
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium">{t("formDemo.overlayFields.items.items")}</h3>
              <Button
                type="button"
                variant="outline"
                disabled={isLocked}
                onClick={() =>
                  openItem(
                    { id: crypto.randomUUID(), name: "", quantity: 1, unitPrice: null },
                    true,
                  )
                }
              >
                {t("formDemo.overlayFields.items.add")}
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{labels.name}</TableHead>
                  <TableHead className="text-right">{labels.quantity}</TableHead>
                  <TableHead className="text-right">{labels.unitPrice}</TableHead>
                  <TableHead className="text-right">
                    {t("formDemo.overlayFields.items.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const [issue] = isChecked ? getOrderItemIssues(item, t) : [];
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-normal">
                        <span className="font-medium">{item.name}</span>
                        {issue && (
                          <span className="block text-sm text-destructive">
                            {t("formDemo.overlayFields.items.rowIssue", {
                              field: labels[issue.field],
                              message: issue.message,
                            })}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <TenonValue value={item.quantity} valueType="number" />
                      </TableCell>
                      <TableCell className="text-right">
                        <TenonValue
                          value={item.unitPrice}
                          valueType={{ type: "money", currency: "AUD" }}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={isLocked}
                          onClick={() => openItem(item, false)}
                        >
                          {t("formDemo.overlayFields.items.edit")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </FieldGroup>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button type="submit" data-form-action="" disabled={config.disabled || isSubmitting}>
            {t("formDemo.overlayFields.items.submit")}
          </Button>
          {submittedTotal !== null && (
            <span role="status" className="text-sm text-success">
              {t("formDemo.overlayFields.items.submitted", { total: submittedTotal })}
            </span>
          )}
        </div>
      </TenonForm>
    </DemoBlock>
  );
}
