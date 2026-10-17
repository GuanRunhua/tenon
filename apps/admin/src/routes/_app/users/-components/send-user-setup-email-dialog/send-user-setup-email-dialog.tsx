import NiceModal from "@ebay/nice-modal-react";
import { Trans, useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useSendUserSetupEmail } from "#/lib/apis/user/send-user-setup-email.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import type { User } from "@tenon/contracts";
// Resending is a distinct confirmed operation; only its acknowledged response announces sent mail.
export const SendUserSetupEmailDialog = NiceModal.create(
  ({ user, ...dialog }: TableDialogProps<{ user: User }>) => {
    const { t } = useTranslation(["user", "common"]);
    const mutation = useSendUserSetupEmail();
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.sendSetupEmailTitle", { name: user.name })}
        description={t("confirm.sendSetupEmailDescription", { email: user.email })}
        tone="neutral"
        confirmLabel={t("actions.sendSetupEmail")}
        onConfirm={async (acknowledge) => {
          await mutation.mutateAsync({ userId: user.id });
          acknowledge({
            rowId: user.id,
            message: (
              <Trans ns="user" i18nKey="feedback.sendSetupEmail" values={{ name: user.name }} />
            ),
          });
        }}
      />
    );
  },
);
