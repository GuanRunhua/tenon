import { Field } from "@base-ui/react/field";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { EmailField } from "#/components/form/email-field/email-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  useGetSignInOptions,
  invalidateSignInOptions,
} from "#/lib/apis/account/get-sign-in-options.api.ts";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useResetUserPassword } from "#/lib/apis/user/reset-user-password.api.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import {
  getErrorMessage,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "#/lib/utils/error-message.util.ts";
import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import { CredentialSlip } from "#/routes/_app/users/-components/credential-slip/credential-slip.tsx";
import { InitialPasswordField } from "#/routes/_app/users/-components/initial-password-field/initial-password-field.tsx";
import type { User, UserOperation } from "@tenon/contracts";
import {
  createUserInputSchema,
  updateUserInputSchema,
  resetUserPasswordInputSchema,
} from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

type UserFormValues = z.output<typeof createUserInputSchema> & {
  userId: string;
  newPassword: string;
};

type UserFormDialogProps = {
  kind: "create" | "rename" | "reset";
  user?: User;
  onClose: () => void;
  onAcknowledged: (operation: UserOperation | "create", userId: string, name: string) => void;
  onViewDeleted: (email: string, userId: string) => void;
  onRefresh: () => void;
  finalFocus: () => HTMLElement | null;
};
const FORM_FIELDS = ["name", "email", "password", "newPassword", "sendSetupEmail"] as const;
const ACKNOWLEDGED_OPERATIONS = {
  create: "create",
  rename: "update",
  reset: "resetPassword",
} as const satisfies Record<UserFormDialogProps["kind"], UserOperation | "create">;
const SUBMIT_KEYS = {
  create: "dialog.createSubmit",
  rename: "common:actions.save",
  reset: "actions.resetPassword",
} as const satisfies Record<UserFormDialogProps["kind"], string>;
// Each mode validates its own contract; the other modes' fields stay as inert draft values.
function createFormSchema(
  kind: UserFormDialogProps["kind"],
): z.ZodType<UserFormValues, UserFormValues> {
  if (kind === "create") {
    return createUserInputSchema.extend({
      sendSetupEmail: createUserInputSchema.shape.sendSetupEmail.unwrap(),
      email: z.string().trim().min(1).pipe(createUserInputSchema.shape.email),
      userId: z.string(),
      newPassword: z.string(),
    });
  }
  if (kind === "rename") {
    return updateUserInputSchema.extend({
      email: z.string(),
      password: z.string(),
      newPassword: z.string(),
      sendSetupEmail: z.boolean(),
    });
  }
  return resetUserPasswordInputSchema.extend({
    sendSetupEmail: resetUserPasswordInputSchema.shape.sendSetupEmail.unwrap(),
    name: z.string(),
    email: z.string(),
    password: z.string(),
  });
}
// Local drafts and credentials belong to this mounted dialog; each mode extends only its contract's UI fields.
export function UserFormDialog({
  kind,
  user,
  onClose,
  onAcknowledged,
  onViewDeleted,
  onRefresh,
  finalFocus,
}: UserFormDialogProps) {
  const { t } = useTranslation(["user", "common"]);
  const queryClient = useQueryClient();
  const create = useCreateUser();
  const update = useUpdateUser();
  const reset = useResetUserPassword();
  const signInOptions = useGetSignInOptions();
  const [error, setError] = useState<unknown>();
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [hasEmailUnavailable, setHasEmailUnavailable] = useState(false);
  const [deletedTarget, setDeletedTarget] = useState<{ email: string; userId: string }>();
  const [credentials, setCredentials] = useState<{
    email: string;
    password: string;
    sendSetupEmail: boolean;
    name: string;
  }>();
  const hasAcknowledged = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const canSendEmail =
    !hasEmailUnavailable &&
    signInOptions.data?.canResetPassword === true &&
    !(kind === "reset" && user?.status === "disabled");
  const schema = createFormSchema(kind);
  const isStateConflict =
    error instanceof TenonRemoteException &&
    (error.code === TENON_ERRORS.USER_STATE_CONFLICT.code ||
      error.code === TENON_ERRORS.USER_PROTECTED.code ||
      error.code === TENON_ERRORS.NOT_FOUND.code);
  const isBlocked =
    Boolean(credentials) || update.isSuccess || isUnconfirmedWrite(error) || isStateConflict;
  const form = useForm({
    defaultValues: {
      userId: user?.id ?? "",
      name: kind === "rename" ? (user?.name ?? "") : "",
      email: user?.email ?? "",
      password: "",
      newPassword: "",
      sendSetupEmail: false,
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: schema },
    listeners: {
      onChange: ({ formApi, fieldApi }) => {
        const changed: unknown = fieldApi.name;
        for (const name of FORM_FIELDS) {
          if (name === changed) {
            formApi.setFieldMeta(name, (previous) => ({
              ...previous,
              errorMap: { ...previous.errorMap, onServer: undefined },
            }));
          }
        }
        if (changed === "email") {
          setDeletedTarget(undefined);
        }
      },
    },
    onSubmit: async ({ value, formApi }) => {
      if (hasAcknowledged.current || isUnconfirmedWrite(error) || isStateConflict) {
        return;
      }
      setError(undefined);
      const acknowledge = (output: { userId: string }) => {
        // Record the server ACK and credential step before list invalidation can fail.
        hasAcknowledged.current = true;
        const name =
          kind === "create" || kind === "rename" ? value.name.trim() : (user?.name ?? "");
        if (kind !== "rename") {
          setCredentials({
            name,
            email: kind === "create" ? value.email.trim().toLowerCase() : (user?.email ?? ""),
            password: kind === "create" ? value.password : value.newPassword,
            sendSetupEmail: canSendEmail && value.sendSetupEmail,
          });
        }
        formApi.reset();
        onAcknowledged(ACKNOWLEDGED_OPERATIONS[kind], output.userId, name);
      };
      try {
        if (kind === "create") {
          await create.mutateAsync(
            {
              name: value.name,
              email: value.email,
              password: value.password,
              sendSetupEmail: canSendEmail && value.sendSetupEmail,
            },
            acknowledge,
          );
        } else if (kind === "rename") {
          await update.mutateAsync({ userId: value.userId, name: value.name }, acknowledge);
          onClose();
        } else {
          await reset.mutateAsync(
            {
              userId: value.userId,
              newPassword: value.newPassword,
              sendSetupEmail: canSendEmail && value.sendSetupEmail,
            },
            acknowledge,
          );
        }
      } catch (failure) {
        if (hasAcknowledged.current) {
          setError(failure);
          return;
        }
        const emptyFields: Record<(typeof FORM_FIELDS)[number], FormFieldError[]> = {
          name: [],
          email: [],
          password: [],
          newPassword: [],
          sendSetupEmail: [],
        };
        const mapped = getFormErrors(failure, emptyFields, {
          [TENON_ERRORS.EMAIL_TAKEN.code]: "email",
          [TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code]: "email",
        });
        setError(mapped.formError);
        // Other dialog modes and hidden mail controls have no mounted field metadata.
        for (const name of FORM_FIELDS) {
          if (!formApi.getFieldMeta(name)) {
            continue;
          }
          formApi.setFieldMeta(name, (previous) => ({
            ...previous,
            errorMap: {
              ...previous.errorMap,
              onServer: mapped.fields[name].length ? mapped.fields[name] : undefined,
            },
          }));
        }
        if (
          failure instanceof TenonRemoteException &&
          failure.code === TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code
        ) {
          const data = TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.data.safeParse(failure.data);
          if (data.success) {
            setDeletedTarget({ email: value.email.trim().toLowerCase(), userId: data.data.userId });
          }
        }
        if (
          failure instanceof TenonRemoteException &&
          failure.code === TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code
        ) {
          setHasEmailUnavailable(true);
          formApi.setFieldValue("sendSetupEmail", false);
          await invalidateSignInOptions(queryClient);
        }
      }
    },
  });
  const isPending = create.isPending || update.isPending || reset.isPending;
  // Close clears drafts immediately; pending writes keep the focus boundary until their result is known.
  function close() {
    form.reset();
    setCredentials(undefined);
    onClose();
  }
  function requestClose() {
    if (isPending) {
      return;
    }
    if (!credentials && !hasAcknowledged.current && form.state.isDirty) {
      setIsDiscardOpen(true);
    } else {
      close();
    }
  }
  // Fields retain validated server issues, while registered email conflicts use the same shared error copy.
  function fieldError(errors: readonly unknown[]) {
    return errors[0] instanceof TenonRemoteException
      ? getErrorMessage(errors[0], t)
      : getFieldErrorMessage(errors, t);
  }
  // The credential step replaces the form after create or reset; otherwise each mode names its action.
  function getHeading() {
    if (credentials) {
      return {
        title: t(kind === "create" ? "dialog.createdTitle" : "dialog.resetDoneTitle"),
        description: t(
          kind === "create" ? "dialog.createdDescription" : "dialog.resetDoneDescription",
          { name: credentials.name },
        ),
      };
    }
    if (kind === "create") {
      return { title: t("dialog.createTitle"), description: t("dialog.createDescription") };
    }
    if (kind === "rename") {
      return {
        title: t("dialog.renameTitle"),
        description: t("dialog.renameDescription", { email: user?.email }),
      };
    }
    return { title: t("dialog.resetTitle", { name: user?.name }), description: user?.email };
  }
  const { title, description } = getHeading();
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (!open) {
          details.cancel();
          requestClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={finalFocus}
        initialFocus={kind === "reset" ? undefined : nameInput}
        className="[&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-ring [&_input]:focus-visible:ring-2 [&_input]:focus-visible:ring-ring"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {credentials ? (
          <CredentialSlip {...credentials} onClose={close} />
        ) : (
          <form
            noValidate
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <div>
              <FormMessage
                tone="error"
                error={error}
                message={isStateConflict ? t("feedback.stateChanged") : undefined}
                recovery={
                  <Button
                    type="button"
                    variant="link"
                    className="mt-2 h-10 px-0 pointer-coarse:h-11"
                    onClick={onRefresh}
                  >
                    {t("common:actions.refreshList")}
                  </Button>
                }
              >
                {isStateConflict ? t("feedback.stateChanged") : undefined}
              </FormMessage>
              {kind === "reset" && (
                <FormMessage tone="info">
                  {t("dialog.resetNotice", { name: user?.name })}
                </FormMessage>
              )}
              <div className="grid gap-5">
                {kind !== "reset" && (
                  <form.Field name="name">
                    {(field) => (
                      <Field.Root
                        invalid={field.state.meta.errors.length > 0}
                        disabled={isPending}
                        className="grid gap-2"
                      >
                        <Field.Label className="text-sm font-medium">
                          {t("fields.name")}
                        </Field.Label>
                        <Input
                          ref={nameInput}
                          autoComplete="off"
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          onBlur={field.handleBlur}
                          className="h-10 pointer-coarse:h-11"
                        />
                        {field.state.meta.errors.length > 0 && (
                          <Field.Error match className="text-sm text-destructive">
                            {fieldError(field.state.meta.errors)}
                          </Field.Error>
                        )}
                      </Field.Root>
                    )}
                  </form.Field>
                )}
                {kind === "create" && (
                  <form.Field name="email">
                    {(field) => (
                      <div>
                        <EmailField
                          autoFocus={false}
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          onBlur={field.handleBlur}
                          error={fieldError(field.state.meta.errors)}
                          disabled={isPending}
                          enterKeyHint="next"
                        />
                        {deletedTarget && (
                          <Button
                            type="button"
                            variant="link"
                            className="h-10 px-0 pointer-coarse:h-11"
                            onClick={() => {
                              form.reset();
                              setCredentials(undefined);
                              onViewDeleted(deletedTarget.email, deletedTarget.userId);
                            }}
                          >
                            {t("feedback.viewRestore")}
                          </Button>
                        )}
                      </div>
                    )}
                  </form.Field>
                )}
                {kind !== "rename" && (
                  <form.Field name={kind === "create" ? "password" : "newPassword"}>
                    {(field) => (
                      <InitialPasswordField
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        onBlur={field.handleBlur}
                        error={fieldError(field.state.meta.errors)}
                        disabled={isPending}
                      />
                    )}
                  </form.Field>
                )}
                {kind !== "rename" && canSendEmail && (
                  <form.Field name="sendSetupEmail">
                    {(field) => (
                      <Field.Root className="grid gap-1" disabled={isPending}>
                        <Field.Label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium pointer-coarse:min-h-11">
                          <Checkbox
                            checked={field.state.value}
                            onCheckedChange={field.handleChange}
                          />
                          {t("setupEmail.label")}
                        </Field.Label>
                        <Field.Description className="pl-6.5 text-sm text-muted-foreground">
                          {t("setupEmail.help")}
                        </Field.Description>
                      </Field.Root>
                    )}
                  </form.Field>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-10 pointer-coarse:h-11"
                disabled={isPending}
                onClick={requestClose}
              >
                {t(
                  isStateConflict || isUnconfirmedWrite(error)
                    ? "common:actions.close"
                    : "common:actions.cancel",
                )}
              </Button>
              <form.Subscribe
                selector={(state) => ({
                  canSubmit: state.canSubmit,
                  name: state.values.name,
                  isSubmitting: state.isSubmitting,
                })}
              >
                {({ canSubmit, name, isSubmitting }) => (
                  <SubmitButton
                    variant={kind === "reset" ? "destructive" : "default"}
                    className="sm:w-auto"
                    isPending={isPending || isSubmitting}
                    isDisabled={
                      isBlocked ||
                      !canSubmit ||
                      (kind === "rename" &&
                        (name.trim() === user?.name || !name.trim() || name.trim().length > 100))
                    }
                  >
                    {t(SUBMIT_KEYS[kind])}
                  </SubmitButton>
                )}
              </form.Subscribe>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
      <AlertDialog open={isDiscardOpen} onOpenChange={setIsDiscardOpen}>
        <AlertDialogContent initialFocus={keepEditing}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common:discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("common:discard.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={keepEditing}>
              {t("common:actions.keepEditing")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setIsDiscardOpen(false);
                close();
              }}
            >
              {t("common:actions.discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
