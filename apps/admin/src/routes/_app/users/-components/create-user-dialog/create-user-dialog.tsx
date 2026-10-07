import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { EmailField } from "#/components/form/email-field/email-field.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import { CredentialSlip } from "#/routes/_app/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordField } from "#/routes/_app/users/-components/initial-password-field/initial-password-field.tsx";
import { SetupEmailField } from "#/routes/_app/users/-components/setup-email-field/setup-email-field.tsx";
import { UserNameField } from "#/routes/_app/users/-components/user-name-field/user-name-field.tsx";
import { useUserSetupEmail } from "#/routes/_app/users/-hooks/use-user-setup-email.ts";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";
import { createUserInputSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

const createUserFormSchema = createUserInputSchema.extend({
  sendSetupEmail: createUserInputSchema.shape.sendSetupEmail.unwrap(),
  email: z.string().trim().min(1).pipe(createUserInputSchema.shape.email),
});
type CreateUserDialogProps = TableDialogProps<{
  onViewDeleted: (email: string, userId: string) => void;
}>;
// Creation keeps raw credentials only in this mounted form and its acknowledged result content.
export const CreateUserDialog = NiceModal.create(
  ({ onViewDeleted, ...dialog }: CreateUserDialogProps) => {
    const modal = NiceModal.useModal();
    const { t } = useTranslation(["user", "common"]);
    const create = useCreateUser();
    const mail = useUserSetupEmail();
    const [doneName, setDoneName] = useState<string>();
    const [deletedTarget, setDeletedTarget] = useState<{ email: string; userId: string }>();
    const form = useForm({
      defaultValues: { name: "", email: "", password: "", sendSetupEmail: false },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: createUserFormSchema },
      listeners: {
        onChange: ({ fieldApi }) => {
          if (fieldApi.name === "email") {
            setDeletedTarget(undefined);
          }
        },
      },
    });
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t(doneName ? "dialog.createdTitle" : "dialog.createTitle")}
        description={
          doneName
            ? t("dialog.createdDescription", { name: doneName })
            : t("dialog.createDescription")
        }
        submitLabel={t("dialog.createSubmit")}
        fieldErrors={{ EMAIL_TAKEN: "email", EMAIL_BELONGS_TO_DELETED_USER: "email" }}
        onSubmit={async (value, acknowledge) => {
          const sendSetupEmail = mail.canSendEmail && value.sendSetupEmail;
          try {
            const output = await create.mutateAsync({ ...value, sendSetupEmail });
            const name = value.name.trim();
            setDoneName(name);
            acknowledge({
              rowId: output.userId,
              message: <Trans ns="user" i18nKey="feedback.create" values={{ name }} />,
              result: (close) => (
                <CredentialSlip
                  email={value.email.trim().toLowerCase()}
                  password={value.password}
                  sendSetupEmail={sendSetupEmail}
                  onClose={close}
                />
              ),
            });
          } catch (error) {
            if (
              error instanceof TenonRemoteException &&
              error.code === TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code
            ) {
              const data = TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.data.safeParse(error.data);
              if (data.success) {
                setDeletedTarget({
                  email: value.email.trim().toLowerCase(),
                  userId: data.data.userId,
                });
              }
            }
            if (await mail.handleError(error)) {
              form.setFieldValue("sendSetupEmail", false);
            }
            throw error;
          }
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
        <form.Field name="email">
          {(field) => (
            <div>
              <EmailField
                autoFocus={false}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                error={getUserFieldError(field.state.meta.errors, t)}
                disabled={create.isPending}
                enterKeyHint="next"
              />
              {deletedTarget && (
                <Button
                  type="button"
                  variant="link"
                  className="h-10 px-0 pointer-coarse:h-11"
                  onClick={() => {
                    form.reset();
                    modal.resolve();
                    void modal.hide();
                    onViewDeleted(deletedTarget.email, deletedTarget.userId);
                  }}
                >
                  {t("feedback.viewRestore")}
                </Button>
              )}
            </div>
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <InitialPasswordField
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
              error={getUserFieldError(field.state.meta.errors, t)}
              disabled={create.isPending}
            />
          )}
        </form.Field>
        {mail.canSendEmail && (
          <form.Field name="sendSetupEmail">
            {(field) => (
              <SetupEmailField
                checked={field.state.value}
                onChange={field.handleChange}
                errors={field.state.meta.errors}
              />
            )}
          </form.Field>
        )}
      </FormDialog>
    );
  },
);
