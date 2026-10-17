import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { Trans, useTranslation } from "react-i18next";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { UserNameField } from "#/routes/_app/users/-components/user-name-field/user-name-field.tsx";
import type { User } from "@tenon/contracts";
import { updateUserInputSchema } from "@tenon/contracts/schemas";
// Rename validates the contract and keeps unchanged names unavailable without locking rejected writes.
export const RenameUserDialog = NiceModal.create(
  ({ user, ...dialog }: TableDialogProps<{ user: User }>) => {
    const { t } = useTranslation(["user", "common"]);
    const update = useUpdateUser();
    const form = useForm({
      defaultValues: { userId: user.id, name: user.name },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: updateUserInputSchema },
    });
    const name = useSelector(form.store, (state) => state.values.name);
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t("dialog.renameTitle")}
        description={t("dialog.renameDescription", { email: user.email })}
        submitLabel={t("common:actions.save")}
        submitDisabled={name.trim() === user.name || !name.trim() || name.trim().length > 100}
        onSubmit={async (value, acknowledge) => {
          const output = await update.mutateAsync(value);
          acknowledge({
            rowId: output.userId,
            message: (
              <Trans ns="user" i18nKey="feedback.update" values={{ name: value.name.trim() }} />
            ),
          });
        }}
      >
        <form.Field name="name">
          {(field) => (
            <UserNameField
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              errors={field.state.meta.errors}
            />
          )}
        </form.Field>
      </FormDialog>
    );
  },
);
