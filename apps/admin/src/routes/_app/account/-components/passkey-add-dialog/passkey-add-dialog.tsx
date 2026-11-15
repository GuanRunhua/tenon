import { RiLoader4Line } from "@remixicon/react";
import { revalidateLogic } from "@tanstack/react-form";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useGetPasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { useRenamePasskey } from "#/lib/apis/account/rename-passkey.api.ts";
import { useAddPasskey } from "#/lib/apis/auth/add-passkey.api.ts";
import { useConfirmPasskeyPassword } from "#/lib/apis/auth/confirm-passkey-password.api.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import { useReloadUnconfirmedFeedback } from "#/routes/_app/account/-hooks/use-reload-unconfirmed-feedback.tsx";
import { validatePasskeyName } from "#/routes/_app/account/-utils/passkey-name.util.ts";
import { passkeyNameSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

// A prompt without an outcome or error is still waiting for the browser.
type Step =
  | { kind: "confirm"; isExpired: boolean }
  | { kind: "prompt"; outcome?: "cancelled" | "previouslyRegistered"; error?: unknown }
  | { kind: "saved"; passkeyId: string; name: string };

// Password confirmation, the browser prompt and naming share one dialog. The confirmed password
// grant survives a cancelled or failed prompt, so Try again goes straight back to the browser. The
// prompt runs outside the submission, so Cancel stays live during it.
export function PasskeyAddDialog() {
  const { t } = useTranslation(["account", "common"]);
  const passkeys = useGetPasskeys();
  const confirm = useConfirmPasskeyPassword();
  const add = useAddPasskey();
  const rename = useRenamePasskey();
  const unconfirmedFeedback = useReloadUnconfirmedFeedback();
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
      return;
    }
    title.current?.focus();
  }, [step]);
  function goTo(next: Step) {
    hasStepChanged.current = true;
    setStep(next);
  }
  const form = useTenonDialogForm({
    defaultValues: { password: "", name: "" },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        password: step.kind === "confirm" ? z.string().min(1) : z.string(),
        name: z.string(),
      }),
    },
    errorFields: { INVALID_PASSWORD: "password" },
    onSubmit: async ({ value, formApi, idempotencyKey }) => {
      if (step.kind === "confirm") {
        await confirm.mutateAsync(value.password);
        if (isMounted.current) {
          // Clearing the password also clears its edit, so Cancel closes without a discard prompt.
          formApi.reset();
          void createPasskey();
        }
        return false;
      }
      if (step.kind !== "saved") {
        return false;
      }
      const name = passkeyNameSchema.parse(value.name);
      if (name !== step.name) {
        await rename.mutateAsync({ passkeyId: step.passkeyId, name }, idempotencyKey);
      }
    },
  });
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
      if (result.outcome !== "saved") {
        goTo({ kind: "prompt", outcome: result.outcome });
        return;
      }
      // A prefilled name is not an edit, so closing without changing it asks nothing.
      form.setFieldValue("name", name, { dontUpdateMeta: true });
      goTo({ kind: "saved", passkeyId: result.passkeyId, name });
    } catch (error) {
      if (!isMounted.current) {
        return;
      }
      if (
        error instanceof TenonRemoteException &&
        error.code === TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED.code
      ) {
        goTo({ kind: "confirm", isExpired: true });
        return;
      }
      goTo({ kind: "prompt", error });
    }
  }
  const isWaiting = step.kind === "prompt" && !step.outcome && step.error === undefined;
  const stepMessageKey = getStepMessageKey(step);
  const titleKeys = {
    confirm: ["passkeys.confirmTitle", "passkeys.confirmDescription"],
    prompt: ["passkeys.promptTitle", "passkeys.promptDescription"],
    saved: ["passkeys.savedTitle", "passkeys.savedDescription"],
  } as const;
  const [titleKey, descriptionKey] = titleKeys[step.kind];
  return (
    <TenonDialogForm
      form={form}
      unconfirmedFeedback={unconfirmedFeedback}
      title={
        <span
          ref={title}
          tabIndex={-1}
          className={cn("outline-none", step.kind === "saved" && "inline-flex items-center gap-2")}
        >
          {step.kind === "saved" && (
            <STATUS_ICONS.success.line
              aria-hidden="true"
              className="size-5 shrink-0 text-tn-success-fg"
            />
          )}
          {t(titleKey)}
        </span>
      }
      description={t(descriptionKey)}
      submitLabel={t(step.kind === "saved" ? "common:actions.done" : "common:navigation.continue")}
      // Authentication steps stack their labels, so "Current password" never wraps.
      formConfig={{ layout: "vertical" }}
      // Waiting offers only Cancel, a prompt outcome adds its recovery, and the saved step only Done.
      renderActions={({ cancel, submit, requestClose }) => {
        if (step.kind === "saved") {
          return submit;
        }
        if (step.kind === "confirm") {
          return (
            <>
              {cancel}
              {submit}
            </>
          );
        }
        if (step.outcome === "previouslyRegistered") {
          return (
            <>
              {cancel}
              <Button
                type="button"
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={() => void createPasskey("cross-platform")}
              >
                {t("passkeys.otherDevice")}
              </Button>
              <Button
                type="button"
                className="pointer-coarse:h-11"
                onClick={() => void requestClose()}
              >
                {t("common:actions.done")}
              </Button>
            </>
          );
        }
        // An unconfirmed verification may have saved the passkey; only a reload can tell.
        if (isWaiting || isUnconfirmedWrite(step.error)) {
          return cancel;
        }
        return (
          <>
            {cancel}
            <Button
              type="button"
              className="pointer-coarse:h-11"
              onClick={() => void createPasskey()}
            >
              {t("common:navigation.retry")}
            </Button>
          </>
        );
      }}
    >
      {/* One child of the shell's field grid, so the mounted live region adds no gap while empty. */}
      <div>
        <FormMessage
          tone={step.kind === "prompt" && step.error !== undefined ? "error" : "info"}
          className={step.kind === "prompt" ? "mb-0" : undefined}
          message={stepMessageKey && t(stepMessageKey)}
          error={step.kind === "prompt" ? step.error : undefined}
        />
        {step.kind === "confirm" && (
          <form.Input
            name="password"
            label={t("common:fields.currentPassword")}
            type="password"
            required
            autoComplete="current-password"
            slotProps={{ control: { enterKeyHint: "go" } }}
          />
        )}
        {isWaiting && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <RiLoader4Line
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
            {t("passkeys.waiting")}
          </p>
        )}
        {step.kind === "saved" && (
          <form.Input
            name="name"
            label={t("passkeys.name")}
            required
            autoComplete="off"
            description={t("passkeys.nameHelp")}
            validators={{
              onDynamic: ({ value }) => validatePasskeyName(value, t("passkeys.nameRequired")),
            }}
            slotProps={{ control: { ref: nameInput } }}
          />
        )}
      </div>
    </TenonDialogForm>
  );
}

// The step's own notice: an expired password grant, or how the browser prompt ended.
function getStepMessageKey(step: Step) {
  if (step.kind === "confirm" && step.isExpired) {
    return "common:errors.passkeyConfirmationRequired";
  }
  if (step.kind !== "prompt" || !step.outcome) {
    return undefined;
  }
  return step.outcome === "cancelled" ? "passkeys.cancelled" : "passkeys.previouslyRegistered";
}
