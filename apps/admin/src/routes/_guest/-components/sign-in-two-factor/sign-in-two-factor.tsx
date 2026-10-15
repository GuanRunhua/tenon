import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useVerifyTwoFactorBackupCode } from "#/lib/apis/auth/verify-two-factor-backup-code.api.ts";
import { useVerifyTwoFactorEmail } from "#/lib/apis/auth/verify-two-factor-email.api.ts";
import { useVerifyTwoFactorTotp } from "#/lib/apis/auth/verify-two-factor-totp.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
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
  const [error, setError] = useState<unknown>();
  const [fieldError, setFieldError] = useState<unknown>();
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
  const form = useForm({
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
    onSubmit: async ({ value }) => {
      if (hasCompleted || isUnconfirmedWrite(error) || verify.isPending || isSending) {
        return;
      }
      setError(undefined);
      setFieldError(undefined);
      try {
        await verify.mutateAsync(value.code);
      } catch (failure) {
        if (
          failure instanceof TenonRemoteException &&
          (failure.code === TENON_ERRORS.INVALID_CODE.code ||
            failure.code === TENON_ERRORS.INVALID_BACKUP_CODE.code)
        ) {
          setFieldError(failure);
        } else {
          setError(failure);
        }
      }
    },
  });
  const code = useSelector(form.store, (state) => state.values.code);
  const isExpired =
    error instanceof TenonRemoteException &&
    [
      TENON_ERRORS.INVALID_TWO_FACTOR_COOKIE.code,
      TENON_ERRORS.TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE.code,
      TENON_ERRORS.TWO_FACTOR_NOT_ENABLED.code,
      TENON_ERRORS.TOTP_NOT_ENABLED.code,
      TENON_ERRORS.BACKUP_CODES_NOT_ENABLED.code,
    ].some((code) => code === error.code);
  const isLocked = isUnconfirmedWrite(error);
  const isBusy = verify.isPending || isSending;
  const seconds = Math.max(0, Math.ceil((resendUntil - now) / 1000));
  const emailSendStatus = hasSent ? t("twoFactor.sent") : "";
  const sendStatus = isSending ? t("twoFactor.sending") : emailSendStatus;
  // Switching methods clears only the draft and feedback; it does not retire the server challenge.
  async function sendEmailCode() {
    if (isBusy || isLocked || isExpired || seconds > 0) {
      return;
    }
    setMethod("otp");
    form.reset();
    setFieldError(undefined);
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
    form.reset();
    setError(undefined);
    setFieldError(undefined);
  }
  if (hasCompleted) {
    return (
      <CompletedAction
        isPending={verify.isPending}
        hasFailed={verify.isError}
        onContinue={onContinue}
      />
    );
  }
  return (
    <FormPresentation profile={{ layout: "vertical" }} className="contents">
      <div className="grid gap-5">
        <div>
          <h2 className="text-lg font-semibold">{t(`twoFactor.${method}Title`)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(`twoFactor.${method}Description`)}
          </p>
          {method === "otp" && (
            <p className="mt-1 text-sm break-all text-muted-foreground">
              {t("twoFactor.emailDestination", { email })}
            </p>
          )}
        </div>
        <FormMessage tone="error" error={error} />
        {isExpired ? (
          <Button type="button" onClick={onBack}>
            {t("twoFactor.restart")}
          </Button>
        ) : (
          <form
            noValidate
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="code">
              {(field) => (
                <FormField
                  label={t(method === "backup" ? "twoFactor.backupCode" : "twoFactor.code")}
                  required
                  invalid={Boolean(fieldError) || field.state.meta.errors.length > 0}
                  error={getFieldErrorMessage(
                    fieldError ? [fieldError] : field.state.meta.errors,
                    t,
                  )}
                >
                  <Input
                    required
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                      setFieldError(undefined);
                    }}
                    onBlur={field.handleBlur}
                    inputMode={method === "backup" ? "text" : "numeric"}
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={method === "backup" ? undefined : 6}
                    disabled={isBusy || isLocked}
                    enterKeyHint="go"
                    className="font-mono"
                  />
                </FormField>
              )}
            </form.Field>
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
            <SubmitButton
              isPending={verify.isPending}
              isDisabled={isBusy || isLocked || !code || (method === "otp" && !hasSent)}
            >
              {t("twoFactor.verify")}
            </SubmitButton>
          </form>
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
    </FormPresentation>
  );
}
