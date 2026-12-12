import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useSendUserWelcomeEmail } from "#/lib/apis/user/send-user-welcome-email.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { CredentialSlip } from "#/routes/_app/system/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordControl } from "#/routes/_app/system/users/-components/initial-password-control/initial-password-control.tsx";
import { RolePickerControl } from "#/routes/_app/system/users/-components/role-picker-control/role-picker-control.tsx";
import { useIsSendSlow } from "#/routes/_app/system/users/-hooks/use-is-send-slow.ts";
import { useUserEmailOption } from "#/routes/_app/system/users/-hooks/use-user-email-option.ts";
import { INITIAL_EDIT_VERSION } from "@tenon/contracts";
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
  sendWelcomeEmail: z.boolean(),
});
type CreatedUser = {
  userId: string;
  name: string;
  email: string;
  password: string;
  isRoleAssignmentComplete: boolean;
  hasAssignedRoles: boolean;
  isWelcomeEmailComplete: boolean;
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
  const canAssignRoles =
    isDemoMode() ||
    isAuthorized({ ability, isSuperAdmin: me.isSuperAdmin }, USER_POLICIES.setRoles.authorization);
  const { t } = useTranslation(["user", "role", "common"]);
  const create = useCreateUser();
  const assign = useSetUserRoles();
  const send = useSendUserWelcomeEmail();
  const isEmailSlow = useIsSendSlow(send.isPending);
  const emailOption = useUserEmailOption();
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
      sendWelcomeEmail: false,
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: createUserFormSchema },
    errorFields: { EMAIL_TAKEN: "email", EMAIL_BELONGS_TO_DELETED_USER: "email" },
    // Every attempt retires the email's error, so the link it explains goes with it.
    onSubmitInvalid: () => setDeletedTarget(undefined),
    // A known create acknowledgement is recorded before any later RPC; retirement stops the sequence.
    onSubmit: async ({ value, idempotencyKey }) => {
      setDeletedTarget(undefined);
      try {
        let current = confirmed.current;
        if (!current) {
          const output = await create.mutateAsync(
            {
              name: value.name,
              email: value.email,
              password: value.password,
            },
            idempotencyKey,
          );
          if (!isMounted.current) {
            return false;
          }
          current = {
            userId: output.userId,
            name: value.name.trim(),
            email: value.email.trim().toLowerCase(),
            password: value.password,
            isRoleAssignmentComplete: !canAssignRoles || value.roleIds.length === 0,
            hasAssignedRoles: false,
            isWelcomeEmailComplete: false,
          };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return false;
        }
        if (!current.isRoleAssignmentComplete) {
          if (value.roleIds.length > 0) {
            // A change to the new user before this stage answers with an edit conflict.
            await assign.mutateAsync(
              { userId: current.userId, roleIds: value.roleIds, version: INITIAL_EDIT_VERSION },
              idempotencyKey,
            );
            current = { ...current, hasAssignedRoles: true };
            if (!isMounted.current) {
              return false;
            }
          }
          current = { ...current, isRoleAssignmentComplete: true };
          confirmed.current = current;
          setProgress(current);
        }
        if (!isMounted.current) {
          return false;
        }
        if (value.sendWelcomeEmail && !current.isWelcomeEmailComplete) {
          await send.mutateAsync({ userId: current.userId }, idempotencyKey);
          if (!isMounted.current) {
            return false;
          }
          current = { ...current, isWelcomeEmailComplete: true };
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
        await emailOption.handleError(error);
        throw error;
      }
    },
  });
  const sendWelcomeEmail = useSelector(form.store, (state) => state.values.sendWelcomeEmail);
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
            emailOutcome={issued.isWelcomeEmailComplete ? "welcome-sent" : undefined}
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
              className="order-last w-full sm:order-0 sm:mr-auto sm:w-auto"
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
              t(
                progress.isRoleAssignmentComplete ? "labels.noRoles" : "dialog.rolesRemaining",
              )}{" "}
            {sendWelcomeEmail && !progress.isWelcomeEmailComplete
              ? t("dialog.emailRemaining")
              : null}
          </span>
        </FormMessage>
      )}
      <form.Input
        name="name"
        label={t("common:fields.name")}
        required
        autoComplete="off"
        disabled={Boolean(progress)}
      />
      <form.Input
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
      <form.Item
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
      </form.Item>
      {canAssignRoles && (
        <form.Item
          name="roleIds"
          label={t("fields.roles")}
          disabled={progress?.isRoleAssignmentComplete === true}
        >
          {({ field, controlProps }) => (
            <RolePickerControl
              {...controlProps}
              value={field.state.value}
              onChange={field.handleChange}
            >
              {progress && !progress.isRoleAssignmentComplete && field.state.value.length > 0 && (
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
        </form.Item>
      )}
      {(emailOption.canSendEmail || (progress && sendWelcomeEmail)) && (
        <form.Checkbox
          name="sendWelcomeEmail"
          label={t("welcomeEmail.label")}
          disabled={progress?.isWelcomeEmailComplete === true}
          helperText={
            progress &&
            sendWelcomeEmail &&
            !progress.isWelcomeEmailComplete && (
              <Button
                type="button"
                variant="outline"
                data-form-action=""
                onClick={() => form.setFieldValue("sendWelcomeEmail", false)}
              >
                {t("dialog.skipEmail")}
              </Button>
            )
          }
        >
          {t("welcomeEmail.help")}
        </form.Checkbox>
      )}
      {isEmailSlow && (
        <FormMessage tone="info" className="mb-0">
          {t("feedback.emailSlow")}
        </FormMessage>
      )}
    </TenonDialogForm>
  );
}
