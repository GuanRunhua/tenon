import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PasswordRequirements } from "#/components/form/password-requirements/password-requirements.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useChangePassword } from "#/lib/apis/auth/change-password.api.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { useReloadUnconfirmedFeedback } from "#/routes/_app/account/-hooks/use-reload-unconfirmed-feedback.tsx";
import { changePasswordFormSchema } from "#/routes/_app/account/-schemas/change-password-form.schema.ts";

// Native uncertainty locks this form; its only recovery checks the current session through reload.
export function ChangePasswordDialog({ onAcknowledged }: Pick<TableDialogProps, "onAcknowledged">) {
  const { t } = useTranslation(["account", "common"]);
  const change = useChangePassword();
  const unconfirmedFeedback = useReloadUnconfirmedFeedback();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const form = useTenonDialogForm({
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: changePasswordFormSchema },
    errorFields: { INVALID_PASSWORD: "currentPassword" },
    onSubmit: async ({ value }) => {
      try {
        await change.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
        });
        onAcknowledged?.({ message: t("security.changed") });
      } catch (error) {
        if (isUnconfirmedWrite(error)) {
          setIsUnconfirmed(true);
        }
        throw error;
      }
    },
  });
  const newPassword = useSelector(form.store, (state) => state.values.newPassword);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title={t("security.dialogTitle")}
      description={t("security.dialogDescription")}
      submitLabel={t("security.changePassword")}
      submitDisabled={isUnconfirmed}
      unconfirmedFeedback={unconfirmedFeedback}
    >
      <TenonFormInput
        name="currentPassword"
        label={t("common:fields.currentPassword")}
        type="password"
        required
        autoComplete="current-password"
        slotProps={{ control: { enterKeyHint: "next" } }}
      />
      <TenonFormInput
        name="newPassword"
        label={t("common:fields.newPassword")}
        type="password"
        required
        autoComplete="new-password"
        description={<PasswordRequirements password={newPassword} />}
        slotProps={{ control: { enterKeyHint: "next" } }}
      />
      <TenonFormInput
        name="confirmPassword"
        label={t("common:fields.confirmPassword")}
        type="password"
        required
        autoComplete="new-password"
        slotProps={{ control: { enterKeyHint: "go" } }}
      />
    </TenonDialogForm>
  );
}
