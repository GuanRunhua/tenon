import { revalidateLogic } from "@tanstack/react-form";
import { Trans, useTranslation } from "react-i18next";

import { Can } from "#/components/layout/can/can.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { RolePickerControl } from "#/routes/_app/users/-components/role-picker-control/role-picker-control.tsx";
import type { User } from "@tenon/contracts";
import { USER_POLICIES } from "@tenon/contracts/policies";
import { setUserRolesInputSchema } from "@tenon/contracts/schemas";

// Only the actual super-administrator flag permits mounting assignment reads and writes. A denied
// gate mounts no container, so its opener stays busy until the page changes; the row action has the
// same policy gate, which keeps that state unreachable.
export function AssignUserRolesDialog(props: TableDialogProps<{ user: User }>) {
  return (
    <Can authorization={USER_POLICIES.setRoles.authorization}>
      <AssignmentForm {...props} />
    </Can>
  );
}

// All current roles seed local selection even when their catalog rows are on another page.
function AssignmentForm({ user, onAcknowledged, returnFocus }: TableDialogProps<{ user: User }>) {
  const { t } = useTranslation(["user", "role", "common"]);
  const mutation = useSetUserRoles();
  const form = useTenonDialogForm({
    defaultValues: { userId: user.id, roleIds: user.roles.map((role) => role.id) },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: setUserRolesInputSchema },
    onSubmit: async ({ value }) => {
      await mutation.mutateAsync(value);
      onAcknowledged?.({
        rowId: user.id,
        message: <Trans ns="user" i18nKey="feedback.setRoles" values={{ name: user.name }} />,
      });
    },
  });
  const { TenonFormItem } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      className="max-w-160"
      form={form}
      title={t("user:dialog.assignTitle", { name: user.name })}
      description={t("user:dialog.assignDescription")}
      submitLabel={t("user:actions.setRoles")}
      finalFocus={returnFocus}
    >
      <TenonFormItem name="roleIds" label={t("user:fields.roles")}>
        {({ field, controlProps }) => (
          <RolePickerControl
            {...controlProps}
            value={field.state.value}
            onChange={field.handleChange}
            initialRoles={user.roles}
          />
        )}
      </TenonFormItem>
    </TenonDialogForm>
  );
}
