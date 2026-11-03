import { revalidateLogic } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { useRenamePasskey } from "#/lib/apis/account/rename-passkey.api.ts";
import { validatePasskeyName } from "#/routes/_app/account/-utils/passkey-name.util.ts";
import { passkeyNameSchema } from "@tenon/contracts/schemas";

type PasskeyRenameDialogProps = Pick<TableDialogProps, "onAcknowledged"> & {
  passkey: { id: string; name: string | null; label: string };
};

// Renaming changes only the label shown here; the password manager keeps its own entry.
export function PasskeyRenameDialog({ passkey, onAcknowledged }: PasskeyRenameDialogProps) {
  const { t } = useTranslation(["account"]);
  const rename = useRenamePasskey();
  const form = useTenonDialogForm({
    defaultValues: { name: passkey.name ?? "" },
    validationLogic: revalidateLogic(),
    onSubmit: async ({ value }) => {
      const name = passkeyNameSchema.parse(value.name);
      await rename.mutateAsync({ passkeyId: passkey.id, name });
      onAcknowledged?.({ message: t("passkeys.renamed", { name }) });
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm form={form} title={t("passkeys.renameTitle", { name: passkey.label })}>
      <TenonFormInput
        name="name"
        label={t("passkeys.name")}
        required
        autoComplete="off"
        validators={{
          onDynamic: ({ value }) => validatePasskeyName(value, t("passkeys.nameRequired")),
        }}
      />
    </TenonDialogForm>
  );
}
