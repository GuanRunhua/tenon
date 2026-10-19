import { useTranslation } from "react-i18next";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { DialogOpenerProps } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import type { OverlayDemoFormConfig } from "../../../../types/overlay-forms-demo.types.ts";
import type { Member, MemberRole, SaveResult } from "../../types/member.types.ts";

type MemberDialogProps = {
  member: Member;
  readOnly: boolean;
  saveResult: SaveResult;
  formConfig: OverlayDemoFormConfig;
} & DialogOpenerProps<Member>;

const ROLES: readonly MemberRole[] = ["viewer", "editor", "admin"];
const SAVE_DELAY_MS = 900;

// Edits one member. The save waits like a request and ends with the result the page chose; only an
// accepted save records the saved member as the opening's result.
export function MemberDialog({
  member,
  readOnly,
  saveResult,
  formConfig,
  setResult,
}: MemberDialogProps) {
  const { t } = useTranslation(["demo", "common"]);
  // Managed feedback places a refused EMAIL_TAKEN write on the email field.
  const form = useTenonDialogForm({
    defaultValues: member,
    errorFields: { [TENON_ERRORS.EMAIL_TAKEN.code]: "email" },
    onSubmit: async ({ value }) => {
      await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS));
      if (saveResult === "fieldError") {
        throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
      }
      if (saveResult === "unconfirmed") {
        // A lost response: the write may have happened, so the dialog warns rather than fails.
        throw new TenonCommunicationException("network");
      }
      setResult(value);
    },
  });
  const { TenonFormInput, TenonFormSelect, TenonFormTextarea } = useTenonFormFields(form);
  const required = ({ value }: { value: string }) =>
    value.trim() === "" ? t("common:validation.required") : undefined;
  return (
    <TenonDialogForm
      form={form}
      title={t(
        readOnly
          ? "formDemo.overlayFields.edit.detailsTitle"
          : "formDemo.overlayFields.edit.dialogTitle",
      )}
      description={member.email}
      readOnly={readOnly}
      formConfig={formConfig}
    >
      <TenonFormInput
        name="name"
        label={t("formDemo.overlayFields.edit.name")}
        required
        validators={{ onSubmit: required }}
      />
      <TenonFormInput
        name="email"
        label={t("common:fields.email")}
        required
        validators={{ onSubmit: required }}
      />
      <TenonFormSelect
        name="role"
        label={t("formDemo.overlayFields.edit.role")}
        options={ROLES.map((role) => ({
          value: role,
          label: t(`formDemo.overlayFields.edit.roles.${role}`),
        }))}
      />
      <TenonFormTextarea
        name="note"
        label={t("formDemo.overlayFields.edit.note")}
        helperText={t("formDemo.overlayFields.edit.noteHelper")}
      />
    </TenonDialogForm>
  );
}
