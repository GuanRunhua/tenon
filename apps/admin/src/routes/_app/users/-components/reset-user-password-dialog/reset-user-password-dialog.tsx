import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useResetUserPassword } from "#/lib/apis/user/reset-user-password.api.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { CredentialSlip } from "#/routes/_app/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordField } from "#/routes/_app/users/-components/initial-password-field/initial-password-field.tsx";
import { SetupEmailField } from "#/routes/_app/users/-components/setup-email-field/setup-email-field.tsx";
import { useUserSetupEmail } from "#/routes/_app/users/-hooks/use-user-setup-email.ts";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";
import type { User } from "@tenon/contracts";
import { resetUserPasswordInputSchema } from "@tenon/contracts/schemas";
const resetUserFormSchema = resetUserPasswordInputSchema.extend({
  sendSetupEmail: resetUserPasswordInputSchema.shape.sendSetupEmail.unwrap(),
});
// Reset owns the local credential handoff and keeps disabled targets out of setup-mail selection.
export const ResetUserPasswordDialog = NiceModal.create(
  ({ user, ...dialog }: TableDialogProps<{ user: User }>) => {
    const { t } = useTranslation(["user", "common"]);
    const reset = useResetUserPassword();
    const mail = useUserSetupEmail(user.status);
    const [hasCredentials, setHasCredentials] = useState(false);
    const form = useForm({
      defaultValues: { userId: user.id, newPassword: "", sendSetupEmail: false },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: resetUserFormSchema },
    });
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t(hasCredentials ? "dialog.resetDoneTitle" : "dialog.resetTitle", {
          name: user.name,
        })}
        description={
          hasCredentials ? t("dialog.resetDoneDescription", { name: user.name }) : user.email
        }
        submitLabel={t("actions.resetPassword")}
        submitTone="destructive"
        onSubmit={async (value, acknowledge) => {
          const sendSetupEmail = mail.canSendEmail && value.sendSetupEmail;
          try {
            const output = await reset.mutateAsync({ ...value, sendSetupEmail });
            setHasCredentials(true);
            acknowledge({
              rowId: output.userId,
              message: (
                <Trans ns="user" i18nKey="feedback.resetPassword" values={{ name: user.name }} />
              ),
              result: (close) => (
                <CredentialSlip
                  email={user.email}
                  password={value.newPassword}
                  sendSetupEmail={sendSetupEmail}
                  onClose={close}
                />
              ),
            });
          } catch (error) {
            if (await mail.handleError(error)) {
              form.setFieldValue("sendSetupEmail", false);
            }
            throw error;
          }
        }}
      >
        <FormMessage tone="info" className="mb-0">
          {t("dialog.resetNotice", { name: user.name })}
        </FormMessage>
        <form.Field name="newPassword">
          {(field) => (
            <InitialPasswordField
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              error={getUserFieldError(field.state.meta.errors, t)}
              disabled={reset.isPending}
            />
          )}
        </form.Field>
        {mail.canSendEmail && (
          <form.Field name="sendSetupEmail">
            {(field) => (
              <SetupEmailField
                checked={field.state.value}
                onChange={field.handleChange}
                errors={field.state.meta.errors}
              />
            )}
          </form.Field>
        )}
      </FormDialog>
    );
  },
);
