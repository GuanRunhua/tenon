import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { EmailField } from "#/components/form/email-field/email-field.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useSendUserSetupEmail } from "#/lib/apis/user/send-user-setup-email.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import type { FormAcknowledgement } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { CredentialSlip } from "#/routes/_app/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordField } from "#/routes/_app/users/-components/initial-password-field/initial-password-field.tsx";
import { RolePicker } from "#/routes/_app/users/-components/role-picker/role-picker.tsx";
import { SetupEmailField } from "#/routes/_app/users/-components/setup-email-field/setup-email-field.tsx";
import { UserNameField } from "#/routes/_app/users/-components/user-name-field/user-name-field.tsx";
import { useUserSetupEmail } from "#/routes/_app/users/-hooks/use-user-setup-email.ts";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";
import { isAuthorized } from "@tenon/contracts/permissions";
import { USER_POLICIES } from "@tenon/contracts/policies";
import { createUserInputSchema, setUserRolesInputSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";
const createUserFormSchema = createUserInputSchema.extend({
  email: z.string().trim().min(1).pipe(createUserInputSchema.shape.email),
  roleIds: setUserRolesInputSchema.shape.roleIds,
  sendSetupEmail: z.boolean(),
});
type CreatedUser = {
  userId: string;
  name: string;
  email: string;
  password: string;
  rolesComplete: boolean;
  hasAssignedRoles: boolean;
  emailComplete: boolean;
};
type CreateUserDialogProps = TableDialogProps<{
  onViewDeleted: (email: string, userId: string) => void;
}>;
// Confirmed identity and stage progress remain mounted locally; Query receives no credentials or form closure.
export const CreateUserDialog = NiceModal.create(
  ({ onViewDeleted, ...dialog }: CreateUserDialogProps) => {
    const modal = NiceModal.useModal();
    const { me, ability } = getRouteApi("/_app").useRouteContext();
    const canAssignRoles = isAuthorized(
      { ability, isSuperAdmin: me.isSuperAdmin },
      USER_POLICIES.setRoles.authorization,
    );
    const { t } = useTranslation(["user", "role", "common"]);
    const create = useCreateUser();
    const assign = useSetUserRoles();
    const send = useSendUserSetupEmail();
    const mail = useUserSetupEmail();
    const isMounted = useRef(false);
    const confirmed = useRef<CreatedUser | undefined>(undefined);
    const [progress, setProgress] = useState<CreatedUser>();
    const [doneName, setDoneName] = useState<string>();
    const [deletedTarget, setDeletedTarget] = useState<{ email: string; userId: string }>();
    useEffect(() => {
      isMounted.current = true;
      return () => {
        isMounted.current = false;
      };
    }, []);
    const form = useForm({
      defaultValues: {
        name: "",
        email: "",
        password: "",
        roleIds: Array<string>(),
        sendSetupEmail: false,
      },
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
    // A known create acknowledgement is recorded before any later RPC; retirement stops the sequence.
    async function submit(
      value: typeof form.state.values,
      acknowledge: (value: FormAcknowledgement) => void,
    ) {
      try {
        let current = confirmed.current;
        if (!current) {
          const output = await create.mutateAsync({
            name: value.name,
            email: value.email,
            password: value.password,
          });
          if (!isMounted.current) {
            return;
          }
          current = {
            userId: output.userId,
            name: value.name.trim(),
            email: value.email.trim().toLowerCase(),
            password: value.password,
            rolesComplete: !canAssignRoles || value.roleIds.length === 0,
            hasAssignedRoles: false,
            emailComplete: false,
          };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return;
        }
        if (!current.rolesComplete) {
          if (value.roleIds.length > 0) {
            await assign.mutateAsync({ userId: current.userId, roleIds: value.roleIds });
            current = { ...current, hasAssignedRoles: true };
            if (!isMounted.current) {
              return;
            }
          }
          current = { ...current, rolesComplete: true };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return;
        }
        if (value.sendSetupEmail && !current.emailComplete) {
          await send.mutateAsync({ userId: current.userId });
          if (!isMounted.current) {
            return;
          }
          current = { ...current, emailComplete: true };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return;
        }
        setDoneName(current.name);
        const completed = current;
        acknowledge({
          rowId: current.userId,
          message: <Trans ns="user" i18nKey="feedback.create" values={{ name: current.name }} />,
          result: (close) => (
            <CredentialSlip
              email={completed.email}
              password={completed.password}
              sendSetupEmail={completed.emailComplete}
              onClose={close}
            />
          ),
        });
      } catch (error) {
        if (!isMounted.current) {
          throw error;
        }
        if (
          !confirmed.current &&
          error instanceof TenonRemoteException &&
          error.code === TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code
        ) {
          const data = TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.data.safeParse(error.data);
          if (data.success) {
            setDeletedTarget({ email: value.email.trim().toLowerCase(), userId: data.data.userId });
          }
        }
        await mail.handleError(error);
        throw error;
      }
    }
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
        submitLabel={t(progress ? "dialog.retryRemaining" : "dialog.createSubmit")}
        fieldErrors={{ EMAIL_TAKEN: "email", EMAIL_BELONGS_TO_DELETED_USER: "email" }}
        onSubmit={submit}
      >
        {progress && (
          <FormMessage tone="info">
            <span>
              {t("dialog.partial")}{" "}
              {canAssignRoles && progress.hasAssignedRoles && t("dialog.rolesDone")}
              {canAssignRoles &&
                !progress.hasAssignedRoles &&
                t(progress.rolesComplete ? "labels.noRoles" : "dialog.rolesRemaining")}{" "}
              {form.state.values.sendSetupEmail && !progress.emailComplete
                ? t("dialog.emailRemaining")
                : null}
            </span>
          </FormMessage>
        )}
        <fieldset disabled={Boolean(progress)} className="grid gap-5">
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
                  disabled={create.isPending || Boolean(progress)}
                  enterKeyHint="next"
                />
                {deletedTarget && (
                  <Button
                    data-form-action=""
                    className="h-10 pointer-coarse:h-11"
                    type="button"
                    variant="link"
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
                disabled={create.isPending || Boolean(progress)}
              />
            )}
          </form.Field>
        </fieldset>
        {canAssignRoles && (
          <form.Field name="roleIds">
            {(field) => (
              <FormField
                label={t("fields.roles")}
                required={false}
                isGroup
                error={
                  field.state.meta.errors.length > 0
                    ? getUserFieldError(field.state.meta.errors, t)
                    : undefined
                }
                invalid={field.state.meta.errors.length > 0}
              >
                <RolePicker
                  value={field.state.value}
                  onChange={field.handleChange}
                  disabled={progress?.rolesComplete === true}
                />
                {progress && !progress.rolesComplete && field.state.value.length > 0 && (
                  <Button
                    data-form-action=""
                    className="h-10 pointer-coarse:h-11"
                    type="button"
                    variant="outline"
                    onClick={() => field.handleChange([])}
                  >
                    {t("dialog.skipRoles")}
                  </Button>
                )}
              </FormField>
            )}
          </form.Field>
        )}
        {(mail.canSendEmail || (progress && form.state.values.sendSetupEmail)) && (
          <form.Field name="sendSetupEmail">
            {(field) => (
              <div>
                <fieldset disabled={progress?.emailComplete}>
                  <SetupEmailField
                    checked={field.state.value}
                    onChange={field.handleChange}
                    errors={field.state.meta.errors}
                  />
                </fieldset>
                {progress && field.state.value && !progress.emailComplete && (
                  <Button
                    data-form-action=""
                    className="h-10 pointer-coarse:h-11"
                    type="button"
                    variant="outline"
                    onClick={() => field.handleChange(false)}
                  >
                    {t("dialog.skipEmail")}
                  </Button>
                )}
              </div>
            )}
          </form.Field>
        )}
      </FormDialog>
    );
  },
);
