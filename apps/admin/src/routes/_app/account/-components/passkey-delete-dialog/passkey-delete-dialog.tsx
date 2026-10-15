import NiceModal from "@ebay/nice-modal-react";
import { useTranslation } from "react-i18next";

import { useRemovePasskey } from "#/lib/apis/account/remove-passkey.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";

// Removal needs no password: it only takes a sign-in method away, and password sign-in remains.
export const PasskeyDeleteDialog = NiceModal.create(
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
        onConfirm={async (acknowledge) => {
          await remove.mutateAsync({ passkeyId: passkey.id });
          acknowledge({ message: t("passkeys.deleted", { name: passkey.label }) });
        }}
      />
    );
  },
);
