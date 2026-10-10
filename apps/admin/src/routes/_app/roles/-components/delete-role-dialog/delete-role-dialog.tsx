import NiceModal from "@ebay/nice-modal-react";
import { Trans, useTranslation } from "react-i18next";

import { useDeleteRole } from "#/lib/apis/role/delete-role.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { Role } from "@tenon/contracts";
// Deletion clears assignments permanently even when the role itself is later restored.
export const DeleteRoleDialog = NiceModal.create(
  ({ role, ...dialog }: TableDialogProps<{ role: Role }>) => {
    const { t, i18n } = useTranslation(["role", "common"]);
    const mutation = useDeleteRole();
    const name = i18n.language === "zh-CN" ? (role.nameZh ?? role.nameEn) : role.nameEn;
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.deleteTitle", { name })}
        description={t("confirm.deleteDescription", { count: role.memberCount })}
        tone="destructive"
        confirmLabel={t("actions.delete")}
        onConfirm={async (acknowledge) => {
          const output = await mutation.mutateAsync({ roleId: role.id });
          acknowledge({
            rowId: output.roleId,
            message: <Trans ns="role" i18nKey="feedback.delete" values={{ name }} />,
          });
        }}
      >
        <span className="text-muted-foreground">{role.key}</span>
      </ConfirmDialog>
    );
  },
);
