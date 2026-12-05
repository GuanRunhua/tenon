import NiceModal from "@ebay/nice-modal-react";
import { useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useRemovePasskey } from "#/lib/apis/account/remove-passkey.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";

// Removal needs no password: it only takes a sign-in method away, and password sign-in remains.
export const PasskeyRemoveDialog = NiceModal.create(
  ({ passkey, ...dialog }: TableDialogProps<{ passkey: { id: string; label: string } }>) => {
    const { t } = useTranslation(["account", "common"]);
    const remove = useRemovePasskey();
    return (
      <ConfirmDialog
        {...dialog}
        title={t("passkeys.deleteTitle", { name: passkey.label })}
        description={t("passkeys.deleteDescription")}
        tone="destructive"
        confirmLabel={t("passkeys.delete")}
        onConfirm={async (acknowledge, idempotencyKey) => {
          await remove.mutateAsync({ passkeyId: passkey.id }, idempotencyKey);
          acknowledge({ message: t("passkeys.deleted", { name: passkey.label }) });
        }}
      />
    );
  },
);
