import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { Trans, useTranslation } from "react-i18next";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import type { User } from "@tenon/contracts";
import { updateUserInputSchema } from "@tenon/contracts/schemas";

// Rename validates the contract and keeps an unchanged name unavailable without locking rejected
// writes.
export function RenameUserDialog({
  user,
  onAcknowledged,
  returnFocus,
}: TableDialogProps<{ user: User }>) {
  const { t } = useTranslation(["user", "common"]);
  const update = useUpdateUser();
  const form = useTenonDialogForm({
    defaultValues: { userId: user.id, name: user.name },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: updateUserInputSchema },
    onSubmit: async ({ value }) => {
      const output = await update.mutateAsync(value);
      onAcknowledged?.({
        rowId: output.userId,
        message: <Trans ns="user" i18nKey="feedback.update" values={{ name: value.name.trim() }} />,
      });
    },
  });
  const name = useSelector(form.store, (state) => state.values.name);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title={t("dialog.renameTitle")}
      description={t("dialog.renameDescription", { email: user.email })}
      submitDisabled={name.trim() === user.name}
      finalFocus={returnFocus}
    >
      <TenonFormInput name="name" label={t("common:fields.name")} required autoComplete="off" />
    </TenonDialogForm>
  );
}
