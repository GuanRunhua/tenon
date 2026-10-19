import { useTranslation } from "react-i18next";

import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { TenonDrawerForm } from "#/components/tenon/tenon-drawer-form/tenon-drawer-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";

import type { OverlayDemoFormConfig } from "../../../../types/overlay-forms-demo.types.ts";
import type { OrderItem } from "../../types/order-item.types.ts";
import { getOrderItemIssues } from "../../utils/order-item.util.ts";

type ItemDrawerProps = {
  item: OrderItem;
  isNew: boolean;
  revealErrorsOnOpen: boolean;
  formConfig: OverlayDemoFormConfig;
  // Writes the confirmed copy back into the page form.
  onApply: (item: OrderItem) => void;
};

// Edits a copy of one order item. Its save writes the copy back without any request, so Cancel
// leaves the page form untouched.
export function ItemDrawer({
  item,
  isNew,
  revealErrorsOnOpen,
  formConfig,
  onApply,
}: ItemDrawerProps) {
  const { t } = useTranslation(["demo", "common"]);
  // The page form's item rules, as form-level errors on the drawer's fields.
  const form = useTenonDrawerForm({
    defaultValues: item,
    validators: {
      onSubmit: ({ value }) => {
        const issues = getOrderItemIssues(value, t);
        return issues.length > 0
          ? { fields: Object.fromEntries(issues.map(({ field, message }) => [field, message])) }
          : undefined;
      },
    },
    onSubmit: ({ value }) => {
      onApply(value);
    },
  });
  const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  return (
    <TenonDrawerForm
      form={form}
      title={t(
        isNew ? "formDemo.overlayFields.items.addTitle" : "formDemo.overlayFields.items.editTitle",
      )}
      description={t(
        isNew
          ? "formDemo.overlayFields.items.addDescription"
          : "formDemo.overlayFields.items.editDescription",
      )}
      submitLabel={t(
        isNew
          ? "formDemo.overlayFields.items.addAction"
          : "formDemo.overlayFields.items.applyAction",
      )}
      discardTitle={t("formDemo.overlayFields.items.discardTitle")}
      discardDescription={t("formDemo.overlayFields.items.discardDescription")}
      revealErrorsOnOpen={revealErrorsOnOpen}
      formConfig={formConfig}
    >
      <TenonFormInput name="name" label={t("formDemo.overlayFields.items.item")} required />
      <TenonFormNumberInput
        name="quantity"
        label={t("formDemo.overlayFields.items.quantity")}
        required
        decimalScale={0}
      />
      <TenonFormNumberInput
        name="unitPrice"
        label={t("formDemo.overlayFields.items.unitPrice")}
        required
        decimalScale={2}
        helperText={t("formDemo.overlayFields.items.unitPriceHelper")}
      />
    </TenonDrawerForm>
  );
}
