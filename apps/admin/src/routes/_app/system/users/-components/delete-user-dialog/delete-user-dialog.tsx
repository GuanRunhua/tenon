import NiceModal from "@ebay/nice-modal-react";
import { Trans, useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useDeleteUser } from "#/lib/apis/user/delete-user.api.ts";
import type { useUndoDeleteUser } from "#/lib/apis/user/undo-delete-user.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { UserIdentity } from "#/routes/_app/system/users/-components/user-identity/user-identity.tsx";
import type { User } from "@tenon/contracts";
// The shared confirmation shell owns pending/failure handling; Users supplies target and consequence.
// The page owns the undo write, because this dialog unmounts before anyone presses Undo.
export const DeleteUserDialog = NiceModal.create(
  ({
    user,
    undoDelete,
    ...dialog
  }: TableDialogProps<{
    user: User;
    undoDelete: ReturnType<typeof useUndoDeleteUser>["mutateAsync"];
  }>) => {
    const { t } = useTranslation(["user", "common"]);
    const mutation = useDeleteUser();
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.deleteTitle", { name: user.name })}
        description={t("confirm.deleteDescription", { name: user.name })}
        tone="destructive"
        confirmLabel={t("actions.delete")}
        onConfirm={async (acknowledge, idempotencyKey) => {
          const output = await mutation.mutateAsync({ userId: user.id }, idempotencyKey);
          acknowledge({
            rowId: output.userId,
            message: <Trans ns="user" i18nKey="feedback.delete" values={{ name: user.name }} />,
            undo: {
              write: (key) => undoDelete(output, key),
              success: <Trans ns="user" i18nKey="feedback.restore" values={{ name: user.name }} />,
              name: user.name,
            },
          });
        }}
      >
        <UserIdentity user={user} />
      </ConfirmDialog>
    );
  },
);
