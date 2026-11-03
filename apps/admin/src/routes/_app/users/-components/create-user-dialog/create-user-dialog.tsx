import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useSendUserSetupEmail } from "#/lib/apis/user/send-user-setup-email.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { CredentialSlip } from "#/routes/_app/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordControl } from "#/routes/_app/users/-components/initial-password-control/initial-password-control.tsx";
import { RolePickerControl } from "#/routes/_app/users/-components/role-picker-control/role-picker-control.tsx";
import { useUserSetupEmail } from "#/routes/_app/users/-hooks/use-user-setup-email.ts";
import { isAuthorized } from "@tenon/contracts/permissions";
import { USER_POLICIES } from "@tenon/contracts/policies";
import {
  createUserInputSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  setUserRolesInputSchema,
} from "@tenon/contracts/schemas";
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
type DeletedTarget = { email: string; userId: string };
type CreateUserDialogProps = TableDialogProps<{
  onViewDeleted: (email: string, userId: string) => void;
}>;

// Confirmed identity and stage progress remain mounted locally; Query receives no credentials or
// form closure. A confirmed save keeps the dialog open on the credentials.
export function CreateUserDialog({
  onViewDeleted,
  onAcknowledged,
  returnFocus,
}: CreateUserDialogProps) {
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
  const [issued, setIssued] = useState<CreatedUser>();
  const [deletedTarget, setDeletedTarget] = useState<DeletedTarget>();
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const form = useTenonDialogForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
      roleIds: Array<string>(),
      sendSetupEmail: false,
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: createUserFormSchema },
    errorFields: { EMAIL_TAKEN: "email", EMAIL_BELONGS_TO_DELETED_USER: "email" },
    // Every attempt retires the email's error, so the link it explains goes with it.
    onSubmitInvalid: () => setDeletedTarget(undefined),
    // A known create acknowledgement is recorded before any later RPC; retirement stops the sequence.
    onSubmit: async ({ value }) => {
      setDeletedTarget(undefined);
      try {
        let current = confirmed.current;
        if (!current) {
          const output = await create.mutateAsync({
            name: value.name,
            email: value.email,
            password: value.password,
          });
          if (!isMounted.current) {
            return false;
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
          return false;
        }
        if (!current.rolesComplete) {
          if (value.roleIds.length > 0) {
            await assign.mutateAsync({ userId: current.userId, roleIds: value.roleIds });
            current = { ...current, hasAssignedRoles: true };
            if (!isMounted.current) {
              return false;
            }
          }
          current = { ...current, rolesComplete: true };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return false;
        }
        if (value.sendSetupEmail && !current.emailComplete) {
          await send.mutateAsync({ userId: current.userId });
          if (!isMounted.current) {
            return false;
          }
          current = { ...current, emailComplete: true };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return false;
        }
        onAcknowledged?.({
          rowId: current.userId,
          message: <Trans ns="user" i18nKey="feedback.create" values={{ name: current.name }} />,
        });
        setIssued(current);
        return false;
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
    },
  });
  const sendSetupEmail = useSelector(form.store, (state) => state.values.sendSetupEmail);
  const { TenonFormItem, TenonFormInput, TenonFormCheckbox } = useTenonFormFields(form);
  // The reset leaves no draft for the close to ask about, so the link closes without a prompt.
  async function viewDeleted(target: DeletedTarget, requestClose: () => Promise<boolean>) {
    form.reset();
    if (await requestClose()) {
      onViewDeleted(target.email, target.userId);
    }
  }
  return (
    <TenonDialogForm
      form={form}
      className="max-w-160"
      title={t(issued ? "dialog.createdTitle" : "dialog.createTitle")}
      description={
        issued
          ? t("dialog.createdDescription", { name: issued.name })
          : t("dialog.createDescription")
      }
      submitLabel={t(progress ? "dialog.retryRemaining" : "dialog.createSubmit")}
      finalFocus={returnFocus}
      resultContent={
        issued && (
          <CredentialSlip
            email={issued.email}
            password={issued.password}
            sendSetupEmail={issued.emailComplete}
          />
        )
      }
      // The link sits at the footer's start; phones stack it above the actions.
      renderActions={({ cancel, submit, requestClose, pending }) => (
        <>
          {deletedTarget && (
            <Button
              type="button"
              variant="link"
              className="order-last w-full sm:order-none sm:mr-auto sm:w-auto pointer-coarse:h-11"
              disabled={pending}
              onClick={() => void viewDeleted(deletedTarget, requestClose)}
            >
              {t("feedback.viewRestore")}
            </Button>
          )}
          {cancel}
          {submit}
        </>
      )}
    >
      {progress && (
        <FormMessage tone="info" className="mb-0">
          <span>
            {t("dialog.partial")}{" "}
            {canAssignRoles && progress.hasAssignedRoles && t("dialog.rolesDone")}
            {canAssignRoles &&
              !progress.hasAssignedRoles &&
              t(progress.rolesComplete ? "labels.noRoles" : "dialog.rolesRemaining")}{" "}
            {sendSetupEmail && !progress.emailComplete ? t("dialog.emailRemaining") : null}
          </span>
        </FormMessage>
      )}
      <TenonFormInput
        name="name"
        label={t("common:fields.name")}
        required
        autoComplete="off"
        disabled={Boolean(progress)}
      />
      <TenonFormInput
        name="email"
        type="email"
        label={t("common:fields.email")}
        required
        autoComplete="username"
        disabled={Boolean(progress)}
        listeners={{ onChange: () => setDeletedTarget(undefined) }}
        slotProps={{
          control: {
            autoCapitalize: "none",
            autoCorrect: "off",
            spellCheck: false,
            inputMode: "email",
            enterKeyHint: "next",
          },
        }}
      />
      <TenonFormItem
        name="password"
        label={t("common:credentials.password")}
        required
        disabled={Boolean(progress)}
        description={t("password.rule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })}
      >
        {({ field, controlProps }) => (
          <InitialPasswordControl
            {...controlProps}
            value={field.state.value}
            onValueChange={field.handleChange}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
      {canAssignRoles && (
        <TenonFormItem
          name="roleIds"
          label={t("fields.roles")}
          disabled={progress?.rolesComplete === true}
        >
          {({ field, controlProps }) => (
            <RolePickerControl
              {...controlProps}
              value={field.state.value}
              onChange={field.handleChange}
            >
              {progress && !progress.rolesComplete && field.state.value.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  data-form-action=""
                  className="justify-self-start"
                  onClick={() => field.handleChange([])}
                >
                  {t("dialog.skipRoles")}
                </Button>
              )}
            </RolePickerControl>
          )}
        </TenonFormItem>
      )}
      {(mail.canSendEmail || (progress && sendSetupEmail)) && (
        <TenonFormCheckbox
          name="sendSetupEmail"
          label={t("setupEmail.label")}
          disabled={progress?.emailComplete === true}
          helperText={
            progress &&
            sendSetupEmail &&
            !progress.emailComplete && (
              <Button
                type="button"
                variant="outline"
                data-form-action=""
                onClick={() => form.setFieldValue("sendSetupEmail", false)}
              >
                {t("dialog.skipEmail")}
              </Button>
            )
          }
        >
          {t("setupEmail.help")}
        </TenonFormCheckbox>
      )}
    </TenonDialogForm>
  );
}
