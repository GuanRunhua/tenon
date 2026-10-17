import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import { PasswordRequirements } from "#/components/form/password-requirements/password-requirements.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { useChangePassword } from "#/lib/apis/auth/change-password.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { changePasswordFormSchema } from "#/routes/_app/account/-schemas/change-password-form.schema.ts";

// Native uncertainty locks this form; its only recovery checks the current session through reload.
export const ChangePasswordDialog = NiceModal.create((dialog: TableDialogProps) => {
  const { t } = useTranslation(["account", "common"]);
  const change = useChangePassword();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const form = useForm({
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: changePasswordFormSchema },
  });
  const newPassword = useSelector(form.store, (state) => state.values.newPassword);
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  return (
    <FormDialog
      {...dialog}
      form={form}
      title={t("security.dialogTitle")}
      description={t("security.dialogDescription")}
      submitLabel={t("security.changePassword")}
      submitDisabled={isUnconfirmed}
      fieldErrors={{ INVALID_PASSWORD: "currentPassword" }}
      unconfirmedFeedback={{
        message: t("common:errors.writeUnconfirmed"),
        recovery: (
          <Button type="button" variant="link" onClick={() => window.location.reload()}>
            {t("common:navigation.reload")}
          </Button>
        ),
      }}
      onSubmit={async (value, acknowledge) => {
        try {
          await change.mutateAsync({
            currentPassword: value.currentPassword,
            newPassword: value.newPassword,
          });
          acknowledge({ message: t("security.changed") });
        } catch (error) {
          if (isUnconfirmedWrite(error)) {
            setIsUnconfirmed(true);
          }
          throw error;
        }
      }}
    >
      <form.Field name="currentPassword">
        {(field) => (
          <PasswordField
            label={t("common:fields.currentPassword")}
            value={field.state.value}
            onValueChange={field.handleChange}
            onBlur={field.handleBlur}
            autoComplete="current-password"
            enterKeyHint="next"
            disabled={isSubmitting}
            error={getFieldErrorMessage(field.state.meta.errors, t)}
          />
        )}
      </form.Field>
      <form.Field name="newPassword">
        {(field) => (
          <PasswordField
            label={t("common:fields.newPassword")}
            value={field.state.value}
            onValueChange={field.handleChange}
            onBlur={field.handleBlur}
            autoComplete="new-password"
            enterKeyHint="next"
            disabled={isSubmitting}
            error={getFieldErrorMessage(field.state.meta.errors, t)}
            description={<PasswordRequirements password={newPassword} />}
          />
        )}
      </form.Field>
      <form.Field name="confirmPassword">
        {(field) => (
          <PasswordField
            label={t("common:fields.confirmPassword")}
            value={field.state.value}
            onValueChange={field.handleChange}
            onBlur={field.handleBlur}
            autoComplete="new-password"
            enterKeyHint="go"
            disabled={isSubmitting}
            error={getFieldErrorMessage(field.state.meta.errors, t)}
          />
        )}
      </form.Field>
    </FormDialog>
  );
});
