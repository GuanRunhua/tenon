import { revalidateLogic } from "@tanstack/react-form";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useResetUserPassword } from "#/lib/apis/user/reset-user-password.api.ts";
import { runWithCleanupAsync } from "#/lib/utils/cleanup.util.ts";
import { CredentialSlip } from "#/routes/_app/system/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordControl } from "#/routes/_app/system/users/-components/initial-password-control/initial-password-control.tsx";
import { useIsSendSlow } from "#/routes/_app/system/users/-hooks/use-is-send-slow.ts";
import { useUserEmailOption } from "#/routes/_app/system/users/-hooks/use-user-email-option.ts";
import type { User } from "@tenon/contracts";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  resetUserPasswordInputSchema,
} from "@tenon/contracts/schemas";

const resetUserFormSchema = resetUserPasswordInputSchema.extend({
  isPasswordResetEmailRequested:
    resetUserPasswordInputSchema.shape.isPasswordResetEmailRequested.unwrap(),
});
// The notice's rows, which name everything a reset replaces or removes.
const RESET_CONSEQUENCES = ["password", "twoFactor", "passkeys", "sessions"] as const;

// Reset owns the local credential handoff and keeps disabled targets out of email selection. A
// confirmed save keeps the dialog open on the credentials, which live only in this state.
export function ResetUserPasswordDialog({
  user,
  onAcknowledged,
  returnFocus,
}: TableDialogProps<{ user: User }>) {
  const { t } = useTranslation(["user", "common"]);
  const reset = useResetUserPassword();
  const emailOption = useUserEmailOption(user.status);
  const [issued, setIssued] = useState<{
    password: string;
    passwordResetEmailStatus?: "sent" | "failed";
  }>();
  // Only a reset that sends the email waits on the provider, so only it can turn slow.
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const isEmailSlow = useIsSendSlow(isSendingEmail);
  const form = useTenonDialogForm({
    defaultValues: { userId: user.id, newPassword: "", isPasswordResetEmailRequested: false },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: resetUserFormSchema },
    onSubmit: async ({ value, formApi, idempotencyKey }) => {
      const isPasswordResetEmailRequested =
        emailOption.canSendEmail && value.isPasswordResetEmailRequested;
      try {
        setIsSendingEmail(isPasswordResetEmailRequested);
        const output = await runWithCleanupAsync(
          () => reset.mutateAsync({ ...value, isPasswordResetEmailRequested }, idempotencyKey),
          () => setIsSendingEmail(false),
        );
        onAcknowledged?.({
          rowId: output.userId,
          message: (
            <Trans ns="user" i18nKey="feedback.resetPassword" values={{ name: user.name }} />
          ),
        });
        setIssued({
          password: value.newPassword,
          passwordResetEmailStatus: output.passwordResetEmailStatus,
        });
        return false;
      } catch (error) {
        if (await emailOption.handleError(error)) {
          formApi.setFieldValue("isPasswordResetEmailRequested", false);
        }
        throw error;
      }
    },
  });
  return (
    <TenonDialogForm
      form={form}
      title={t(issued ? "dialog.resetDoneTitle" : "dialog.resetTitle", { name: user.name })}
      description={issued ? t("dialog.resetDoneDescription", { name: user.name }) : user.email}
      submitLabel={t("actions.resetPassword")}
      submitTone="destructive"
      finalFocus={returnFocus}
      resultContent={
        issued && (
          <CredentialSlip
            password={issued.password}
            emailOutcome={issued.passwordResetEmailStatus}
            email={user.email}
          />
        )
      }
    >
      <TenonAlert
        status="warning"
        title={t("dialog.resetNotice.intro", { name: user.name })}
        description={
          <ul className="grid list-disc gap-1 ps-4">
            {RESET_CONSEQUENCES.map((consequence) => (
              <li key={consequence}>{t(`dialog.resetNotice.${consequence}`)}</li>
            ))}
          </ul>
        }
      />
      <form.Item
        name="newPassword"
        label={t("common:credentials.password")}
        required
        description={t("password.rule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })}
      >
        {({ field, controlProps }) => (
          <InitialPasswordControl
            {...controlProps}
            value={field.state.value}
            onValueChange={field.handleChange}
            onBlur={field.handleBlur}
          />
        )}
      </form.Item>
      {emailOption.canSendEmail && (
        <form.Checkbox name="isPasswordResetEmailRequested" label={t("passwordResetEmail.label")}>
          {t("passwordResetEmail.help")}
        </form.Checkbox>
      )}
      {isEmailSlow && (
        <FormMessage tone="info" className="mb-0">
          {t("feedback.emailSlow")}
        </FormMessage>
      )}
    </TenonDialogForm>
  );
}
