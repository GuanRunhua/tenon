import NiceModal from "@ebay/nice-modal-react";
import { useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useDeleteRole } from "#/lib/apis/role/delete-role.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { RoleNameFeedback } from "#/routes/_app/system/roles/-components/role-name-feedback/role-name-feedback.tsx";
import type { Role } from "@tenon/contracts";
// Deletion clears assignments permanently even when the role itself is later restored.
export const DeleteRoleDialog = NiceModal.create(
  ({ role, ...dialog }: TableDialogProps<{ role: Role }>) => {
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
          });
        }}
      >
        <span className="text-muted-foreground">{role.key}</span>
      </ConfirmDialog>
    );
  },
);
