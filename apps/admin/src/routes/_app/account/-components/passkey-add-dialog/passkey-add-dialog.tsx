import NiceModal from "@ebay/nice-modal-react";
import { RiCheckboxCircleLine, RiLoader4Line } from "@remixicon/react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { DialogClose } from "#/components/ui/dialog.tsx";
import { useGetPasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { useRenamePasskey } from "#/lib/apis/account/rename-passkey.api.ts";
import { useAddPasskey } from "#/lib/apis/auth/add-passkey.api.ts";
import { useConfirmPasskeyPassword } from "#/lib/apis/auth/confirm-passkey-password.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import { PasskeyNameField } from "#/routes/_app/account/-components/passkey-name-field/passkey-name-field.tsx";
import { passkeyNameSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

// A prompt without an outcome or error is still waiting for the browser.
type Step =
  | { kind: "confirm"; isExpired: boolean }
  | { kind: "prompt"; outcome?: "cancelled" | "previouslyRegistered"; error?: unknown }
  | { kind: "saved"; passkeyId: string; name: string };

// Password confirmation, the browser prompt and naming share one dialog. The confirmed password
// grant survives a cancelled or failed prompt, so Try again goes straight back to the browser.
export const PasskeyAddDialog = NiceModal.create((dialog: TableDialogProps) => {
  const { t } = useTranslation(["account", "common"]);
  const passkeys = useGetPasskeys();
  const confirm = useConfirmPasskeyPassword();
  const add = useAddPasskey();
  const rename = useRenamePasskey();
  const [step, setStep] = useState<Step>({ kind: "confirm", isExpired: false });
  const title = useRef<HTMLSpanElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const hasStepChanged = useRef(false);
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  // A new step moves focus to its title; the saved step selects the default name for replacing.
  useEffect(() => {
    if (!hasStepChanged.current) {
      return;
    }
    hasStepChanged.current = false;
    if (step.kind === "saved") {
      nameInput.current?.focus();
      nameInput.current?.select();
    } else {
      title.current?.focus();
    }
  }, [step]);
  function goTo(next: Step) {
    hasStepChanged.current = true;
    setStep(next);
  }
  const form = useForm({
    defaultValues: { password: "", name: "" },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        password: step.kind === "confirm" ? z.string().min(1) : z.string(),
        name: step.kind === "saved" ? passkeyNameSchema : z.string(),
      }),
    },
  });
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  // The default label is the browser and OS, numbered when another passkey already uses it.
  function getDefaultName() {
    const base = describeUserAgent(navigator.userAgent) ?? t("passkeys.defaultName");
    const taken = new Set(passkeys.data?.items.map((item) => item.name));
    let name = base;
    for (let number = 2; taken.has(name); number++) {
      name = `${base} (${number})`;
    }
    return name;
  }
  async function createPasskey(authenticatorAttachment?: "cross-platform") {
    const name = getDefaultName();
    goTo({ kind: "prompt" });
    try {
      const result = await add.mutateAsync({
        name,
        ...(authenticatorAttachment && { authenticatorAttachment }),
      });
      if (!isMounted.current) {
        return;
      }
      if (result.outcome === "saved") {
        // A prefilled name is not an edit, so closing without changing it asks nothing.
        form.setFieldValue("name", name, { dontUpdateMeta: true });
        goTo({ kind: "saved", passkeyId: result.passkeyId, name });
      } else {
        goTo({ kind: "prompt", outcome: result.outcome });
      }
    } catch (error) {
      if (!isMounted.current) {
        return;
      }
      if (
        error instanceof TenonRemoteException &&
        error.code === TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED.code
      ) {
        goTo({ kind: "confirm", isExpired: true });
      } else {
        goTo({ kind: "prompt", error });
      }
    }
  }
  const actionClassName = "h-10 pointer-coarse:h-11";
  // Waiting offers only Cancel, a prompt outcome adds its recovery, and the saved step only Done.
  function renderStepActions({ cancel, submit }: { cancel: ReactNode; submit: ReactNode }) {
    if (step.kind === "saved") {
      return submit;
    }
    if (step.kind !== "prompt" || (!step.outcome && step.error === undefined)) {
      return cancel;
    }
    if (step.outcome === "previouslyRegistered") {
      return (
        <>
          {cancel}
          <Button
            type="button"
            variant="outline"
            className={actionClassName}
            onClick={() => void createPasskey("cross-platform")}
          >
            {t("passkeys.otherDevice")}
          </Button>
          <DialogClose render={<Button type="button" className={actionClassName} />}>
            {t("common:actions.done")}
          </DialogClose>
        </>
      );
    }
    // An unconfirmed verification may have saved the passkey; only a reload can tell.
    if (isUnconfirmedWrite(step.error)) {
      return cancel;
    }
    return (
      <>
        {cancel}
        <Button type="button" className={actionClassName} onClick={() => void createPasskey()}>
          {t("common:navigation.retry")}
        </Button>
      </>
    );
  }
  let stepMessage: string | undefined;
  if (step.kind === "confirm" && step.isExpired) {
    stepMessage = t("common:errors.passkeyConfirmationRequired");
  } else if (step.kind === "prompt" && step.outcome) {
    stepMessage = t(
      step.outcome === "cancelled" ? "passkeys.cancelled" : "passkeys.previouslyRegistered",
    );
  }
  const stepError = step.kind === "prompt" ? step.error : undefined;
  const titleKeys = {
    confirm: ["passkeys.confirmTitle", "passkeys.confirmDescription"],
    prompt: ["passkeys.promptTitle", "passkeys.promptDescription"],
    saved: ["passkeys.savedTitle", "passkeys.savedDescription"],
  } as const;
  const [titleKey, descriptionKey] = titleKeys[step.kind];
  return (
    <FormDialog
      {...dialog}
      form={form}
      title={
        <span
          ref={title}
          tabIndex={-1}
          className={cn("outline-none", step.kind === "saved" && "inline-flex items-center gap-2")}
        >
          {step.kind === "saved" && (
            <RiCheckboxCircleLine aria-hidden="true" className="size-5 shrink-0 text-success" />
          )}
          {t(titleKey)}
        </span>
      }
      description={t(descriptionKey)}
      submitLabel={t(step.kind === "saved" ? "common:actions.done" : "common:navigation.continue")}
      fieldErrors={{ INVALID_PASSWORD: "password" }}
      renderActions={step.kind === "confirm" ? undefined : renderStepActions}
      onSubmit={async (value, acknowledge) => {
        if (step.kind === "confirm") {
          await confirm.mutateAsync(value.password);
          if (isMounted.current) {
            // Clearing the password also clears its edit, so Cancel closes without a discard prompt.
            form.reset();
            void createPasskey();
          }
        } else if (step.kind === "saved") {
          const name = passkeyNameSchema.parse(value.name);
          if (name !== step.name) {
            await rename.mutateAsync({ passkeyId: step.passkeyId, name });
          }
          acknowledge({});
        }
      }}
    >
      {/* Authentication steps stack their labels, so "Current password" never wraps. */}
      <FormPresentation profile={{ layout: "vertical" }}>
        <FormMessage
          tone={stepError === undefined ? "info" : "error"}
          className={step.kind === "prompt" ? "mb-0" : undefined}
          message={stepMessage}
          error={stepError}
        />
        {step.kind === "confirm" && (
          <form.Field name="password">
            {(field) => (
              <PasswordField
                label={t("common:fields.currentPassword")}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                autoComplete="current-password"
                enterKeyHint="go"
                disabled={isSubmitting}
                error={getFieldErrorMessage(field.state.meta.errors, t)}
              />
            )}
          </form.Field>
        )}
        {step.kind === "prompt" && !step.outcome && step.error === undefined && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <RiLoader4Line
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
            {t("passkeys.waiting")}
          </p>
        )}
        {step.kind === "saved" && (
          <form.Field name="name">
            {(field) => (
              <PasskeyNameField
                inputRef={nameInput}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                errors={field.state.meta.errors}
                description={t("passkeys.nameHelp")}
              />
            )}
          </form.Field>
        )}
      </FormPresentation>
    </FormDialog>
  );
});
