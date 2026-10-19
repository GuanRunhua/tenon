import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";

import type { OverlayDemoFormConfig } from "../../../../types/overlay-forms-demo.types.ts";

type TagDialogProps = {
  formConfig: OverlayDemoFormConfig;
  // Adds the created tag to the page.
  onCreate: (name: string) => void;
};

const TAG_DEFAULTS = { name: "", description: "" };
const SAVE_DELAY_MS = 700;

// Creates tags. With Create another checked, a save resets to the empty opening values, moves focus
// to Name for the next tag and returns false, so the dialog stays open.
export function TagDialog({ formConfig, onCreate }: TagDialogProps) {
  const { t } = useTranslation(["demo", "common"]);
  const [isCreatingAnother, setIsCreatingAnother] = useState(false);
  const [lastCreated, setLastCreated] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const form = useTenonDialogForm({
    defaultValues: TAG_DEFAULTS,
    onSubmit: async ({ value, formApi }) => {
      await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS));
      const name = value.name.trim();
      onCreate(name);
      if (!isCreatingAnother) {
        return undefined;
      }
      formApi.reset();
      setLastCreated(name);
      nameInput.current?.focus();
      return false;
    },
  });
  const { TenonFormInput, TenonFormTextarea } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title={t("formDemo.overlayFields.tags.dialogTitle")}
      description={t("formDemo.overlayFields.tags.dialogDescription")}
      submitLabel={t("formDemo.overlayFields.tags.create")}
      formConfig={formConfig}
      // The choice sits at the footer's start; phones stack it above the actions.
      renderActions={({ cancel, submit, pending }) => (
        <>
          <label className="order-last flex items-center gap-2 text-sm sm:order-none sm:mr-auto">
            <Checkbox
              checked={isCreatingAnother}
              disabled={pending}
              onCheckedChange={(checked) => setIsCreatingAnother(checked)}
            />
            {t("formDemo.overlayFields.tags.createAnother")}
          </label>
          {cancel}
          {submit}
        </>
      )}
    >
      {lastCreated !== null && (
        <p role="status" className="text-sm text-success">
          {t("formDemo.overlayFields.tags.created", { name: lastCreated })}
        </p>
      )}
      <TenonFormInput
        name="name"
        label={t("formDemo.overlayFields.tags.name")}
        required
        slotProps={{ control: { ref: nameInput } }}
        validators={{
          onSubmit: ({ value }) =>
            value.trim() === "" ? t("common:validation.required") : undefined,
        }}
      />
      <TenonFormTextarea
        name="description"
        label={t("formDemo.overlayFields.tags.descriptionField")}
      />
    </TenonDialogForm>
  );
}
