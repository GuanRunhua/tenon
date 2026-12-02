import NiceModal from "@ebay/nice-modal-react";
import { useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useDeleteRole } from "#/lib/apis/role/delete-role.api.ts";
import type { useUndoDeleteRole } from "#/lib/apis/role/undo-delete-role.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { RoleNameFeedback } from "#/routes/_app/system/roles/-components/role-name-feedback/role-name-feedback.tsx";
import type { Role } from "@tenon/contracts";
// Deletion clears assignments; only its Undo brings them back, a later restore does not. The page
// owns the undo write, because this dialog unmounts before anyone presses Undo.
export const DeleteRoleDialog = NiceModal.create(
  ({
    role,
    undoDelete,
    ...dialog
  }: TableDialogProps<{
    role: Role;
    undoDelete: ReturnType<typeof useUndoDeleteRole>["mutateAsync"];
  }>) => {
    const localize = useLocalizedText();
    const { t } = useTranslation(["role", "common"]);
    const mutation = useDeleteRole();
    const name = localize(role.name);
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.deleteTitle", { name })}
        description={t("confirm.deleteDescription", { count: role.memberCount })}
        tone="destructive"
        confirmLabel={t("actions.delete")}
        onConfirm={async (acknowledge, idempotencyKey) => {
          const output = await mutation.mutateAsync({ roleId: role.id }, idempotencyKey);
          acknowledge({
            rowId: output.roleId,
            message: <RoleNameFeedback kind="delete" name={role.name} />,
            undo: {
              write: (key) => undoDelete(output, key),
              success: <RoleNameFeedback kind="restore" name={role.name} />,
              name: role.name,
            },
          });
        }}
      >
        <span className="text-muted-foreground">{role.key}</span>
      </ConfirmDialog>
    );
  },
);
