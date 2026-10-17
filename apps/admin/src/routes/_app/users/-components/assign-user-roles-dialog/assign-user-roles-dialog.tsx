import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { Trans, useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Can } from "#/components/layout/can/can.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { RolePicker } from "#/routes/_app/users/-components/role-picker/role-picker.tsx";
import type { User } from "@tenon/contracts";
import { USER_POLICIES } from "@tenon/contracts/policies";
import { setUserRolesInputSchema } from "@tenon/contracts/schemas";
// Only the actual super-administrator flag permits mounting assignment reads and writes.
export const AssignUserRolesDialog = NiceModal.create((props: TableDialogProps<{ user: User }>) => {
  return (
    <Can authorization={USER_POLICIES.setRoles.authorization}>
      <AssignmentForm {...props} />
    </Can>
  );
});
// All current roles seed local selection even when their catalog rows are on another page.
function AssignmentForm({ user, ...dialog }: TableDialogProps<{ user: User }>) {
  const { t } = useTranslation(["user", "role", "common"]);
  const mutation = useSetUserRoles();
  const form = useForm({
    defaultValues: { userId: user.id, roleIds: user.roles.map((role) => role.id) },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: setUserRolesInputSchema },
  });
  return (
    <FormDialog
      {...dialog}
      form={form}
      title={t("user:dialog.assignTitle", { name: user.name })}
      description={t("user:dialog.assignDescription")}
      submitLabel={t("user:actions.setRoles")}
      onSubmit={async (value, acknowledge) => {
        await mutation.mutateAsync(value);
        acknowledge({
          rowId: user.id,
          message: <Trans ns="user" i18nKey="feedback.setRoles" values={{ name: user.name }} />,
        });
      }}
    >
      <form.Field name="roleIds">
        {(field) => (
          <FormField
            label={t("user:fields.roles")}
            required={false}
            isGroup
            error={
              field.state.meta.errors.length > 0
                ? getFieldErrorMessage(field.state.meta.errors, t)
                : undefined
            }
            invalid={field.state.meta.errors.length > 0}
          >
            <RolePicker
              value={field.state.value}
              onChange={field.handleChange}
              initialRoles={user.roles}
            />
          </FormField>
        )}
      </form.Field>
    </FormDialog>
  );
}
