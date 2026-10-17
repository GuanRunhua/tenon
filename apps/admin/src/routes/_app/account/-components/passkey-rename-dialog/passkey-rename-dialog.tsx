import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useRenamePasskey } from "#/lib/apis/account/rename-passkey.api.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { PasskeyNameField } from "#/routes/_app/account/-components/passkey-name-field/passkey-name-field.tsx";
import { passkeyNameSchema } from "@tenon/contracts/schemas";

const renamePasskeyFormSchema = z.object({ name: passkeyNameSchema });

// Renaming changes only the label shown here; the password manager keeps its own entry.
export const PasskeyRenameDialog = NiceModal.create(
  ({
    passkey,
    ...dialog
  }: TableDialogProps<{ passkey: { id: string; name: string | null; label: string } }>) => {
    const { t } = useTranslation(["account", "common"]);
    const rename = useRenamePasskey();
    const form = useForm({
      defaultValues: { name: passkey.name ?? "" },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: renamePasskeyFormSchema },
    });
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t("passkeys.renameTitle", { name: passkey.label })}
        submitLabel={t("common:actions.save")}
        onSubmit={async (value, acknowledge) => {
          const name = passkeyNameSchema.parse(value.name);
          await rename.mutateAsync({ passkeyId: passkey.id, name });
          acknowledge({ message: t("passkeys.renamed", { name }) });
        }}
      >
        <form.Field name="name">
          {(field) => (
            <PasskeyNameField
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              errors={field.state.meta.errors}
            />
          )}
        </form.Field>
      </FormDialog>
    );
  },
);
