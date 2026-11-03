import { RiDownloadCloud2Line } from "@remixicon/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

import { OrderLines } from "./components/order-lines/order-lines.tsx";
import { useOrderForm } from "./hooks/use-order-form.ts";
import type { OrderModel } from "./types/form-list-demo.types.ts";

// A purchase order whose line items are TenonFormList rows. Row rules are field validators, so a
// moved or shifted row reruns them at its new index; the row count is the array's own rule.
export function FormListDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const [defaults] = useState<OrderModel>(() => ({
    supplier: t("formDemo.listFields.defaultSupplier"),
    items: [
      { id: 101, name: t("formDemo.listFields.samples.paper"), quantity: 20, price: 128 },
      { id: 102, name: t("formDemo.listFields.samples.pen"), quantity: 0, price: 2.5 },
      { id: 103, name: "", quantity: 5, price: 36 },
    ],
  }));
  const [submitted, setSubmitted] = useState<OrderModel | null>(null);
  // The status reports the latest submit only; the inspector keeps the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const [keys, setKeys] = useState("[]");
  const cancelDrag = useRef(() => undefined);
  const form = useOrderForm(defaults, (value) => {
    setSubmitted(value);
    setIsSubmitSuccessful(true);
  });
  const { TenonFormInput, TenonFormList } = useTenonFormFields(form);
  // Fresh server rows: known IDs 101–103 keep their UI keys in a new order, and the new line,
  // which has no ID yet, gets a fresh key.
  const loadServerData = () => {
    cancelDrag.current();
    form.reset(
      {
        supplier: form.state.values.supplier,
        items: [
          { id: 103, name: t("formDemo.listFields.samples.binder"), quantity: 5, price: 36 },
          { id: 102, name: t("formDemo.listFields.samples.pen"), quantity: 3, price: 2.5 },
          { id: 101, name: t("formDemo.listFields.samples.paper"), quantity: 20, price: 128 },
          { name: t("formDemo.listFields.samples.marker"), quantity: 10, price: 4 },
        ],
      },
      { keepDefaultValues: true },
    );
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <DemoBlock
        title={t("formDemo.listFields.title")}
        description={t("formDemo.listFields.intro")}
        tools={
          <Button type="button" variant="outline" onClick={loadServerData}>
            <RiDownloadCloud2Line aria-hidden="true" />
            {t("formDemo.listFields.loadServer")}
          </Button>
        }
      >
        <TenonFormConfigProvider layout="vertical">
          <TenonForm<OrderModel>
            form={form}
            {...config}
            // The business submit entry ends a drag preview, then submits the canonical order.
            onSubmitCapture={() => {
              cancelDrag.current();
              setIsSubmitSuccessful(false);
            }}
          >
            <FieldGroup>
              <TenonFormInput
                name="supplier"
                label={t("formDemo.listFields.supplier")}
                required
                validators={{
                  onBlur: ({ value }) =>
                    value.trim() ? undefined : t("formDemo.listFields.supplierRequired"),
                }}
              />
              <TenonFormList
                name="items"
                label={t("formDemo.listFields.items")}
                description={t("formDemo.listFields.itemsDescription")}
                required
                validators={{
                  onSubmit: ({ value }) =>
                    value.length > 0 ? undefined : t("formDemo.listFields.itemsRequired"),
                }}
              >
                {(binding) => (
                  <OrderLines
                    form={form}
                    binding={binding}
                    cancelDragRef={cancelDrag}
                    onKeysChange={setKeys}
                  />
                )}
              </TenonFormList>
            </FieldGroup>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button type="submit" data-form-action="" disabled={config.disabled}>
                {t("formDemo.submit")}
              </Button>
              <Button
                type="reset"
                data-form-action=""
                variant="outline"
                onClick={() => {
                  cancelDrag.current();
                  setSubmitted(null);
                  setIsSubmitSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
              {isSubmitSuccessful && (
                <span role="status" className="text-sm text-success">
                  {t("formDemo.submitted")}
                </span>
              )}
            </div>
          </TenonForm>
        </TenonFormConfigProvider>
      </DemoBlock>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.listFields.modelDescription")}
            model={values}
            payload={submitted}
            selection={{ description: t("formDemo.listFields.keys"), formattedValue: keys }}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
