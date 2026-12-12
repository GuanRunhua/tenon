import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { Trans, useTranslation } from "react-i18next";

import { Can } from "#/components/layout/can/can.tsx";
import { CAN_MODE } from "#/components/layout/can/constants/can-mode.constants.ts";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { RolePickerControl } from "#/routes/_app/system/users/-components/role-picker-control/role-picker-control.tsx";
import type { User } from "@tenon/contracts";
import { USER_POLICIES } from "@tenon/contracts/policies";
import { setUserRolesInputSchema } from "@tenon/contracts/schemas";

// Keep this gate in sync with the row action: a denied opener has no dialog to settle it.
export function AssignUserRolesDialog(props: TableDialogProps<{ user: User }>) {
  return (
    <Can
      authorization={USER_POLICIES.setRoles.authorization}
      condition={isDemoMode()}
      mode={CAN_MODE.OR}
    >
      <AssignmentForm {...props} />
    </Can>
  );
}

// All current roles seed local selection even when their catalog rows are on another page. Save
// stays unavailable while the selection holds exactly the current roles, in any order.
function AssignmentForm({ user, onAcknowledged, returnFocus }: TableDialogProps<{ user: User }>) {
  const { t } = useTranslation(["user", "role", "common"]);
  const mutation = useSetUserRoles();
  const form = useTenonDialogForm({
    defaultValues: {
      userId: user.id,
      roleIds: user.roles.map((role) => role.id),
      version: user.version,
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: setUserRolesInputSchema },
    onSubmit: async ({ value, idempotencyKey }) => {
      await mutation.mutateAsync(value, idempotencyKey);
      onAcknowledged?.({
        rowId: user.id,
        message: <Trans ns="user" i18nKey="feedback.setRoles" values={{ name: user.name }} />,
      });
    },
  });
  const isUnchanged = useSelector(form.store, ({ values }) => {
    const currentRoleIds = new Set(user.roles.map((role) => role.id));
    return (
      values.roleIds.length === currentRoleIds.size &&
      values.roleIds.every((roleId) => currentRoleIds.has(roleId))
    );
  });
  return (
    <TenonDialogForm
      className="max-w-160"
      form={form}
      title={t("user:dialog.assignTitle", { name: user.name })}
      description={t("user:dialog.assignDescription")}
      submitLabel={t("user:actions.setRoles")}
      submitDisabled={isUnchanged}
      finalFocus={returnFocus}
    >
      <form.Item name="roleIds" label={t("user:fields.roles")}>
        {({ field, controlProps }) => (
          <RolePickerControl
            {...controlProps}
            value={field.state.value}
            onChange={field.handleChange}
            initialRoles={user.roles}
          />
        )}
      </form.Item>
    </TenonDialogForm>
  );
}
