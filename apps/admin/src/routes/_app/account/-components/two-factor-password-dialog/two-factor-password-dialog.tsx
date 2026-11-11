import { revalidateLogic } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import {
  getTwoFactorStatusState,
  useGetTwoFactorStatus,
} from "#/lib/apis/account/get-two-factor-status.api.ts";
import { useDisableTwoFactor } from "#/lib/apis/auth/disable-two-factor.api.ts";
import { useRegenerateBackupCodes } from "#/lib/apis/auth/regenerate-backup-codes.api.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { BackupCodes } from "#/routes/_app/account/-components/backup-codes/backup-codes.tsx";
import { useReloadUnconfirmedFeedback } from "#/routes/_app/account/-hooks/use-reload-unconfirmed-feedback.tsx";

type TwoFactorPasswordDialogProps = Pick<TableDialogProps, "onAcknowledged"> & {
  mode: "disable" | "regenerate";
};

// Both destructive credential changes require only the current password, with no extra OTP step.
export function TwoFactorPasswordDialog({ mode, onAcknowledged }: TwoFactorPasswordDialogProps) {
  const { t } = useTranslation(["account", "common"]);
  const queryClient = useQueryClient();
  const status = useGetTwoFactorStatus();
  const pausedMessage = usePausedReadMessage(status.isPaused);
  const disable = useDisableTwoFactor();
  const regenerate = useRegenerateBackupCodes();
  const unconfirmedFeedback = useReloadUnconfirmedFeedback();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const [codes, setCodes] = useState<string[]>();
  const isDisable = mode === "disable";
  const form = useTenonDialogForm({
    defaultValues: { password: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: z.object({ password: z.string().min(1) }) },
    errorFields: { INVALID_PASSWORD: "password" },
    onSubmit: async ({ value }) => {
      // Opening a dialog does not freeze its read eligibility; every stage uses the latest Query state.
      const current = getTwoFactorStatusState(queryClient);
      if (
        current?.status !== "success" ||
        current.fetchStatus !== "idle" ||
        !current.data?.twoFactorEnabled
      ) {
        return false;
      }
      try {
        if (isDisable) {
          await disable.mutateAsync(value.password);
          onAcknowledged?.({ message: t("twoFactor.disabled") });
          return;
        }
        const { backupCodes } = await regenerate.mutateAsync(value.password);
        onAcknowledged?.({ message: t("twoFactor.regenerated") });
        setCodes(backupCodes);
        return false;
      } catch (error) {
        if (isUnconfirmedWrite(error)) {
          setIsUnconfirmed(true);
        }
        throw error;
      }
    },
  });
  const canAct = status.isSuccess && !status.isFetching && Boolean(status.data?.twoFactorEnabled);
  const formTitle = isDisable ? "twoFactor.disableTitle" : "twoFactor.regenerateTitle";
  const formDescription = isDisable
    ? "twoFactor.disableDescription"
    : "twoFactor.regenerateDescription";
  return (
    <TenonDialogForm
      form={form}
      title={t(codes ? "twoFactor.saveCodesTitle" : formTitle)}
      description={codes ? undefined : t(formDescription)}
      submitLabel={t(isDisable ? "twoFactor.turnOff" : "twoFactor.regenerate")}
      submitTone={isDisable ? "destructive" : undefined}
      submitDisabled={isUnconfirmed || !canAct}
      unconfirmedFeedback={unconfirmedFeedback}
      resultContent={codes && <BackupCodes codes={codes} />}
    >
      {status.isError && !status.isPaused && (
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
      {(pausedMessage || (!canAct && !status.isError && !status.isFetching)) && (
        <p role="status" className="text-sm text-muted-foreground">
          {pausedMessage ?? t("twoFactor.statusChanged")}
        </p>
      )}
      <form.Input
        name="password"
        label={t("common:fields.currentPassword")}
        type="password"
        required
        autoComplete="current-password"
        slotProps={{ control: { enterKeyHint: "go" } }}
      />
    </TenonDialogForm>
  );
}
