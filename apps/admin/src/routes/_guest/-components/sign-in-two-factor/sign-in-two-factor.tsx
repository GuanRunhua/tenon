import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useVerifyTwoFactorBackupCode } from "#/lib/apis/auth/verify-two-factor-backup-code.api.ts";
import { useVerifyTwoFactorEmail } from "#/lib/apis/auth/verify-two-factor-email.api.ts";
import { useVerifyTwoFactorTotp } from "#/lib/apis/auth/verify-two-factor-totp.api.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

type SignInTwoFactorProps = {
  email: string;
  methods: string[];
  initialEmailSend?: Promise<void>;
  onContinue: () => Promise<void>;
  onBack: () => void;
};

// Keep the native challenge local to this card; full authentication owns navigation recovery.
export function SignInTwoFactor({
  email,
  methods,
  initialEmailSend,
  onContinue,
  onBack,
}: SignInTwoFactorProps) {
  const { t } = useTranslation(["auth", "common"]);
  const [method, setMethod] = useState<"totp" | "otp" | "backup">(() => {
    if (methods.includes("totp")) {
      return "totp";
    }
    return methods.includes("otp") ? "otp" : "backup";
  });
  // A sending failure; a verification failure stays in the form's own feedback.
  const [error, setError] = useState<unknown>();
  const [hasCompleted, setHasCompleted] = useState(false);
  const [isSending, setIsSending] = useState(Boolean(initialEmailSend));
  const [hasSent, setHasSent] = useState(false);
  const [resendUntil, setResendUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const send = useSendTwoFactorEmail();
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  // Only mounted proof owners may continue navigation after native authentication succeeds.
  async function completeSignIn() {
    if (!isMounted.current) {
      return;
    }
    // The session is acknowledged, so a failed navigation stays out of the form's feedback.
    feedback.reset(form.state.values);
    setHasCompleted(true);
    await onContinue();
  }
  const verifyTotp = useVerifyTwoFactorTotp("sign-in", { onSuccess: completeSignIn });
  const verifyEmail = useVerifyTwoFactorEmail("sign-in", { onSuccess: completeSignIn });
  const verifyBackup = useVerifyTwoFactorBackupCode("sign-in", { onSuccess: completeSignIn });
  const verify = { totp: verifyTotp, otp: verifyEmail, backup: verifyBackup }[method];
  // The password-transition owner starts this once; StrictMode/remount only observes the same Promise.
  useEffect(() => {
    let isActive = true;
    if (initialEmailSend) {
      void initialEmailSend
        .then(
          () => {
            if (isActive) {
              setHasSent(true);
              setNow(Date.now());
              setResendUntil(Date.now() + 10_000);
            }
          },
          (failure: unknown) => {
            if (isActive) {
              setError(failure);
            }
          },
        )
        .finally(() => {
          if (isActive) {
            setIsSending(false);
          }
        });
    }
    return () => {
      isActive = false;
    };
  }, [initialEmailSend]);
  useEffect(() => {
    if (resendUntil <= Date.now()) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendUntil, now]);
  const form = useTenonForm({
    defaultValues: { code: "" },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        code:
          method === "backup"
            ? z.string().min(1)
            : z
                .string()
                .min(1)
                .pipe(z.string().regex(/^[0-9]{6}$/)),
      }),
    },
    // A wrong code stays on the field until it is edited; other failures reach the message.
    errorFields: {
      [TENON_ERRORS.INVALID_CODE.code]: "code",
      [TENON_ERRORS.INVALID_BACKUP_CODE.code]: "code",
    },
    onSubmit: async ({ value }) => {
      setError(undefined);
      await verify.mutateAsync(value.code);
    },
  });
  const feedback = useTenonFormFeedback(form);
  const failure = error ?? feedback.formErrors[0];
  const code = useSelector(form.store, (state) => state.values.code);
  const isExpired =
    failure instanceof TenonRemoteException &&
    [
      TENON_ERRORS.INVALID_TWO_FACTOR_COOKIE.code,
      TENON_ERRORS.TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE.code,
      TENON_ERRORS.TWO_FACTOR_NOT_ENABLED.code,
      TENON_ERRORS.TOTP_NOT_ENABLED.code,
      TENON_ERRORS.BACKUP_CODES_NOT_ENABLED.code,
    ].some((code) => code === failure.code);
  const isLocked = isUnconfirmedWrite(failure);
  const isBusy = verify.isPending || isSending;
  // In email mode no submit entry, Enter and a programmatic submit included, verifies before a code
  // was sent; an empty code still validates and shows its message.
  const isCodeUnsent = method === "otp" && !hasSent;
  const seconds = Math.max(0, Math.ceil((resendUntil - now) / 1000));
  const emailSendStatus = hasSent ? t("twoFactor.sent") : "";
  const sendStatus = isSending ? t("twoFactor.sending") : emailSendStatus;
  // Switching methods clears only the draft and feedback; it does not retire the server challenge.
  async function sendEmailCode() {
    if (isBusy || isLocked || isExpired || seconds > 0) {
      return;
    }
    setMethod("otp");
    feedback.reset();
    setError(undefined);
    setIsSending(true);
    try {
      await send.mutateAsync();
      setHasSent(true);
      setNow(Date.now());
      setResendUntil(Date.now() + 10_000);
    } catch (failure) {
      setError(failure);
    } finally {
      setIsSending(false);
    }
  }
  function switchMethod(next: "totp" | "backup") {
    if (isBusy || isLocked || isExpired) {
      return;
    }
    setMethod(next);
    feedback.reset();
    setError(undefined);
  }
  if (hasCompleted) {
    return (
      <CompletedAction
        title={t("signIn.completed")}
        steps={[t("completedSteps.passwordVerified"), t("completedSteps.codeVerified")]}
        description={t("navigation.openingPage")}
        failedDescription={t("navigation.pageNotOpened")}
        isPending={verify.isPending}
        onContinue={onContinue}
      />
    );
  }
  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-lg font-semibold">{t(`twoFactor.${method}Title`)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(`twoFactor.${method}Description`)}</p>
        {method === "otp" && (
          <p className="mt-1 text-sm break-all text-muted-foreground">
            {t("twoFactor.emailDestination", { email })}
          </p>
        )}
      </div>
      <FormMessage tone="error" error={failure} />
      {isExpired ? (
        <Button type="button" onClick={onBack}>
          {t("twoFactor.restart")}
        </Button>
      ) : (
        <TenonForm
          form={form}
          size="xl"
          layout="vertical"
          disabled={isBusy || isLocked}
          isPresentedFailure={() => true}
          onSubmitCapture={(event) => {
            if (isBusy || isLocked || isCodeUnsent) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <FieldGroup>
            <form.Input
              name="code"
              label={t(method === "backup" ? "twoFactor.backupCode" : "twoFactor.code")}
              required
              autoComplete="one-time-code"
              maxLength={method === "backup" ? undefined : 6}
              slotProps={{
                control: {
                  inputMode: method === "backup" ? "text" : "numeric",
                  autoCapitalize: "none",
                  autoCorrect: "off",
                  spellCheck: false,
                  enterKeyHint: "go",
                  className: "font-mono",
                },
              }}
            />
            {method === "otp" && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy || isLocked || seconds > 0}
                  onClick={() => void sendEmailCode()}
                >
                  {seconds > 0
                    ? t("twoFactor.resendAfter", { seconds })
                    : t(hasSent ? "twoFactor.resend" : "twoFactor.send")}
                </Button>
                <p role="status" className="text-sm text-muted-foreground">
                  {sendStatus}
                </p>
              </div>
            )}
            <form.Submit disabled={!code || isCodeUnsent} className="w-full">
              {t("twoFactor.verify")}
            </form.Submit>
          </FieldGroup>
        </TenonForm>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {method !== "backup" && (
          <Button
            type="button"
            variant="link"
            disabled={isBusy || isLocked || isExpired}
            onClick={() => switchMethod("backup")}
          >
            {t("twoFactor.useBackup")}
          </Button>
        )}
        {method !== "totp" && methods.includes("totp") && (
          <Button
            type="button"
            variant="link"
            disabled={isBusy || isLocked || isExpired}
            onClick={() => switchMethod("totp")}
          >
            {t("twoFactor.useAuthenticator")}
          </Button>
        )}
        {method !== "otp" && methods.includes("otp") && (
          <Button
            type="button"
            variant="link"
            disabled={isBusy || isLocked || isExpired || seconds > 0}
            onClick={() => void sendEmailCode()}
          >
            {t("twoFactor.useEmail")}
          </Button>
        )}
      </div>
      <Button type="button" variant="ghost" disabled={isBusy || isLocked} onClick={onBack}>
        {t("twoFactor.back")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("twoFactor.recovery")}</p>
    </div>
  );
}
