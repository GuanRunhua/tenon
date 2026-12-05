import NiceModal from "@ebay/nice-modal-react";
import { Trans, useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useSendUserWelcomeEmail } from "#/lib/apis/user/send-user-welcome-email.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { useIsSendSlow } from "#/routes/_app/system/users/-hooks/use-is-send-slow.ts";
import type { User } from "@tenon/contracts";
// Resending is a distinct confirmed operation; only its acknowledged response announces sent email.
export const SendUserWelcomeEmailDialog = NiceModal.create(
  ({ user, ...dialog }: TableDialogProps<{ user: User }>) => {
    const { t } = useTranslation(["user", "common"]);
    const mutation = useSendUserWelcomeEmail();
    const isSlow = useIsSendSlow(mutation.isPending);
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.sendWelcomeEmailTitle", { name: user.name })}
        description={t("confirm.sendWelcomeEmailDescription", { email: user.email })}
        tone="neutral"
        confirmLabel={t("actions.sendWelcomeEmail")}
        onConfirm={async (acknowledge, idempotencyKey) => {
          await mutation.mutateAsync({ userId: user.id }, idempotencyKey);
          acknowledge({
            rowId: user.id,
            message: (
              <Trans ns="user" i18nKey="feedback.sendWelcomeEmail" values={{ name: user.name }} />
            ),
          });
        }}
      >
        {isSlow && (
          <FormMessage tone="info" className="mb-0">
            {t("feedback.emailSlow")}
          </FormMessage>
        )}
      </ConfirmDialog>
    );
  },
);
