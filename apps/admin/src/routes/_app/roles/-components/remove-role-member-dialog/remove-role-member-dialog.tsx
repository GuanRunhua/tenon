import NiceModal from "@ebay/nice-modal-react";
import { Trans, useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useRemoveRoleMember } from "#/lib/apis/role/remove-role-member.api.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import type { Role, User } from "@tenon/contracts";
// Membership removal is confirmed individually and returns focus to the surviving member list.
export const RemoveRoleMemberDialog = NiceModal.create(
  ({ role, user, ...dialog }: TableDialogProps<{ role: Role; user: User }>) => {
    const localize = useLocalizedText();
    const { t } = useTranslation(["role", "common"]);
    const mutation = useRemoveRoleMember();
    return (
      <ConfirmDialog
        {...dialog}
        title={t("confirm.removeTitle", { name: user.name })}
        description={t("confirm.removeDescription", {
          role: localize(role.name),
        })}
        tone="destructive"
        confirmLabel={t("actions.removeMember")}
        onConfirm={async (acknowledge, idempotencyKey) => {
          await mutation.mutateAsync({ roleId: role.id, userId: user.id }, idempotencyKey);
          acknowledge({
            rowId: user.id,
            message: (
              <Trans ns="role" i18nKey="feedback.removeMember" values={{ name: user.name }} />
            ),
          });
        }}
      />
    );
  },
);
