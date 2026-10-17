import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TreeSelectDisplay } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

type StaffModel = { name: string; unitId: string | null };

// The unit stored on the edited record, whose branch the tree loads lazily.
const RECORD_UNIT_ID = "guangzhou";

// An edit form with TenonFormTreeSelect bound to a nullable unit ID: the record's unit is in a
// branch not loaded yet, so valueLabels names it, as a record API's path beside the ID would.
// Required on submit, Clear only with a value, and a read-only display that follows `display`.
// Submitting only records the payload.
export function FormTreeSelectExample({
  options,
  display,
}: {
  options: TreeDemoOptions;
  display: TreeSelectDisplay;
}) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isClearable, setIsClearable] = useState(true);
  const [submitted, setSubmitted] = useState<StaffModel | null>(null);
  const defaultValues: StaffModel = {
    name: t("treeDemo.treeSelect.form.nameValue"),
    unitId: RECORD_UNIT_ID,
  };
  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    onSubmit: ({ value }) => setSubmitted(value),
  });
  const { TenonFormInput, TenonFormTreeSelect } = useTenonFormFields(form);
  return (
    <DemoBlock
      title={t("treeDemo.treeSelect.form.title")}
      description={t("treeDemo.treeSelect.form.description")}
      tools={
        <>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isReadOnly} onCheckedChange={setIsReadOnly} />
            {t("treeDemo.treeSelect.form.readOnly")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isClearable} onCheckedChange={setIsClearable} />
            {t("treeDemo.props.allowClear")}
          </label>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <TenonForm<StaffModel> form={form} layout="horizontal" readOnly={isReadOnly}>
          <FieldGroup>
            <TenonFormInput name="name" label={t("treeDemo.treeSelect.form.name")} />
            <TenonFormTreeSelect
              {...units.treeProps}
              name="unitId"
              label={t("treeDemo.treeSelect.unit")}
              required
              allowClear={isClearable}
              valueLabels={{ [RECORD_UNIT_ID]: units.getPathText(RECORD_UNIT_ID) }}
              defaultExpandedKeys={["hq"]}
              display={display}
              placeholder={t("treeDemo.treeSelect.placeholder")}
              validators={{
                onDynamic: ({ value }) =>
                  value === null ? t("treeDemo.treeSelect.form.unitRequired") : undefined,
              }}
            />
          </FieldGroup>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button type="submit" data-form-action="" disabled={isReadOnly}>
              {t("treeDemo.treeSelect.form.submit")}
            </Button>
            <Button
              type="reset"
              data-form-action=""
              variant="outline"
              onClick={() => setSubmitted(null)}
            >
              {t("treeDemo.treeSelect.form.reset")}
            </Button>
          </div>
        </TenonForm>
        <div className="grid min-w-0 content-start gap-3">
          <form.Subscribe selector={(state) => state.values}>
            {(values) => <DemoReadout label={t("treeDemo.treeSelect.form.model")} value={values} />}
          </form.Subscribe>
          {submitted && (
            <DemoReadout label={t("treeDemo.treeSelect.form.submitted")} value={submitted} />
          )}
        </div>
      </div>
    </DemoBlock>
  );
}
