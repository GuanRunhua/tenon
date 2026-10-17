import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  getTwoFactorStatusState,
  useGetTwoFactorStatus,
} from "#/lib/apis/account/get-two-factor-status.api.ts";
import { useDisableTwoFactor } from "#/lib/apis/auth/disable-two-factor.api.ts";
import { useRegenerateBackupCodes } from "#/lib/apis/auth/regenerate-backup-codes.api.ts";
import {
  getErrorMessage,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { BackupCodes } from "#/routes/_app/account/-components/backup-codes/backup-codes.tsx";

// Both destructive credential changes require only the current password, with no extra OTP step.
export const TwoFactorPasswordDialog = NiceModal.create(
  (dialog: TableDialogProps<{ mode: "disable" | "regenerate" }>) => {
    const { t } = useTranslation(["account", "common"]);
    const queryClient = useQueryClient();
    const status = useGetTwoFactorStatus();
    const disable = useDisableTwoFactor();
    const regenerate = useRegenerateBackupCodes();
    const [isUnconfirmed, setIsUnconfirmed] = useState(false);
    const form = useForm({
      defaultValues: { password: "" },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: z.object({ password: z.string().min(1) }) },
    });
    const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
    const isDisable = dialog.mode === "disable";
    // Opening a dialog does not freeze its read eligibility; every stage uses the latest Query state.
    function canUpdateFactor() {
      const current = getTwoFactorStatusState(queryClient);
      return Boolean(
        current?.status === "success" &&
        current.fetchStatus === "idle" &&
        current.data?.twoFactorEnabled,
      );
    }
    const canAct = status.isSuccess && !status.isFetching && Boolean(status.data?.twoFactorEnabled);
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t(isDisable ? "twoFactor.disableTitle" : "twoFactor.regenerateTitle")}
        description={t(
          isDisable ? "twoFactor.disableDescription" : "twoFactor.regenerateDescription",
        )}
        submitLabel={t(isDisable ? "twoFactor.turnOff" : "twoFactor.regenerate")}
        submitTone={isDisable ? "destructive" : undefined}
        submitDisabled={isUnconfirmed || !canAct}
        fieldErrors={{ INVALID_PASSWORD: "password" }}
        unconfirmedFeedback={{
          message: t("common:errors.writeUnconfirmed"),
          recovery: (
            <Button type="button" variant="link" onClick={() => window.location.reload()}>
              {t("common:navigation.reload")}
            </Button>
          ),
        }}
        onSubmit={async (value, acknowledge) => {
          if (!canUpdateFactor()) {
            return;
          }
          try {
            if (isDisable) {
              await disable.mutateAsync(value.password);
              acknowledge({ message: t("twoFactor.disabled") });
            } else {
              const { backupCodes } = await regenerate.mutateAsync(value.password);
              acknowledge({
                message: t("twoFactor.regenerated"),
                result: (close) => <BackupCodes codes={backupCodes} onDone={close} />,
              });
            }
          } catch (error) {
            if (isUnconfirmedWrite(error)) {
              setIsUnconfirmed(true);
            }
            throw error;
          }
        }}
      >
        {status.isError && (
          <div role="alert" className="text-sm text-destructive">
            <p>
              {getErrorMessage(status.error, t)}
              <ErrorReference error={status.error} />
            </p>
            <Button
              type="button"
              variant="link"
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {t("common:navigation.retry")}
            </Button>
          </div>
        )}
        {!canAct && !status.isError && !status.isFetching && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("twoFactor.statusChanged")}
          </p>
        )}
        <form.Field name="password">
          {(field) => (
            <PasswordField
              label={t("common:fields.currentPassword")}
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              autoComplete="current-password"
              enterKeyHint="go"
              disabled={isSubmitting}
              error={getFieldErrorMessage(field.state.meta.errors, t)}
            />
          )}
        </form.Field>
      </FormDialog>
    );
  },
);
