import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { useGetSignInOptions } from "#/lib/apis/account/get-sign-in-options.api.ts";
import {
  getTwoFactorStatusState,
  useGetTwoFactorStatus,
} from "#/lib/apis/account/get-two-factor-status.api.ts";
import { useEnableTwoFactor } from "#/lib/apis/auth/enable-two-factor.api.ts";
import { useGetAuthenticatorSetup } from "#/lib/apis/auth/get-authenticator-setup.api.ts";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useVerifyTwoFactorEmail } from "#/lib/apis/auth/verify-two-factor-email.api.ts";
import { useVerifyTwoFactorTotp } from "#/lib/apis/auth/verify-two-factor-totp.api.ts";
import {
  getErrorMessage,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { BackupCodes } from "#/routes/_app/account/-components/backup-codes/backup-codes.tsx";

// Password proof precedes QR/email proof; no factor is advertised as enabled until verification ACK.
export const TwoFactorSetupDialog = NiceModal.create(
  (dialog: TableDialogProps<{ mode: "enable" | "authenticator" }>) => {
    const { t } = useTranslation(["account", "common"]);
    const queryClient = useQueryClient();
    const status = useGetTwoFactorStatus();
    const { account } = useCurrentAccount();
    const capability = useGetSignInOptions();
    const enable = useEnableTwoFactor();
    const getAuthenticator = useGetAuthenticatorSetup();
    const send = useSendTwoFactorEmail();
    const verifyTotp = useVerifyTwoFactorTotp("account");
    const verifyEmail = useVerifyTwoFactorEmail("account");
    const [method, setMethod] = useState<"totp" | "otp">("totp");
    const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] }>();
    const [isUnconfirmed, setIsUnconfirmed] = useState(false);
    const [hasSent, setHasSent] = useState(false);
    const [sendError, setSendError] = useState<unknown>();
    const [resendUntil, setResendUntil] = useState(0);
    const [isCoolingDown, setIsCoolingDown] = useState(false);
    const isMounted = useRef(false);
    useEffect(() => {
      isMounted.current = true;
      return () => {
        isMounted.current = false;
      };
    }, []);
    useEffect(() => {
      if (!isCoolingDown) {
        return;
      }
      const timer = window.setTimeout(
        () => setIsCoolingDown(false),
        Math.max(0, resendUntil - Date.now()),
      );
      return () => window.clearTimeout(timer);
    }, [isCoolingDown, resendUntil]);
    const isAdding = dialog.mode === "authenticator";
    const isVerifying = setup !== undefined;
    function isEligible(data: typeof status.data) {
      if (!data) {
        return false;
      }
      return isAdding ? data.twoFactorEnabled && !data.hasAuthenticator : !data.twoFactorEnabled;
    }
    // Opening a dialog does not freeze its read eligibility; every stage uses the latest Query state.
    function canUpdateFactor() {
      const current = getTwoFactorStatusState(queryClient);
      return (
        current?.status === "success" && current.fetchStatus === "idle" && isEligible(current.data)
      );
    }
    const canAct = status.isSuccess && !status.isFetching && isEligible(status.data);
    const form = useForm({
      defaultValues: { password: "", code: "" },
      validationLogic: revalidateLogic(),
      validators: {
        onDynamic: z.object({
          password: isVerifying ? z.string() : z.string().min(1),
          code: isVerifying
            ? z
                .string()
                .min(1)
                .pipe(z.string().regex(/^[0-9]{6}$/))
            : z.string(),
        }),
      },
    });
    const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
    // Resends leave the setup row/codes intact and replace only the email challenge.
    async function sendCode() {
      if (!canUpdateFactor() || send.isPending || Date.now() < resendUntil || isUnconfirmed) {
        return;
      }
      setSendError(undefined);
      try {
        await send.mutateAsync();
        if (!isMounted.current) {
          return;
        }
        setHasSent(true);
        setResendUntil(Date.now() + 10_000);
        setIsCoolingDown(true);
      } catch (error) {
        setSendError(error);
        if (isUnconfirmedWrite(error)) {
          setIsUnconfirmed(true);
        }
      }
    }
    const manualKey = setup ? new URL(setup.totpURI).searchParams.get("secret") : null;
    const proofTitle = method === "otp" ? "twoFactor.emailTitle" : "twoFactor.authenticatorTitle";
    const proofDescription =
      method === "otp" ? "twoFactor.emailDescription" : "twoFactor.authenticatorDescription";
    const verificationLabel = isAdding ? "twoFactor.verifyAuthenticator" : "twoFactor.verifyEnable";
    const stageTitle = isVerifying ? proofTitle : "twoFactor.enableTitle";
    const idleSendLabel = hasSent ? "twoFactor.resend" : "twoFactor.send";
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t(isAdding ? "twoFactor.addTitle" : stageTitle)}
        description={t(isVerifying ? proofDescription : "twoFactor.passwordDescription")}
        submitLabel={t(isVerifying ? verificationLabel : "twoFactor.continue")}
        submitDisabled={
          !canAct ||
          isUnconfirmed ||
          send.isPending ||
          (isVerifying && method === "otp" && !hasSent)
        }
        fieldErrors={{ INVALID_PASSWORD: "password", INVALID_CODE: "code" }}
        unconfirmedFeedback={{
          message: t("common:errors.writeUnconfirmed"),
          recovery: (
            <Button type="button" variant="link" onClick={() => window.location.reload()}>
              {t("common:navigation.reload")}
            </Button>
          ),
        }}
        onSubmit={async (value, acknowledge) => {
          if (!canUpdateFactor()) {
            return;
          }
          try {
            if (!isVerifying) {
              if (isAdding) {
                const result = await getAuthenticator.mutateAsync(value.password);
                if (!isMounted.current) {
                  return;
                }
                setSetup({ ...result, backupCodes: [] });
              } else {
                const result = await enable.mutateAsync(value.password);
                if (!isMounted.current) {
                  return;
                }
                setSetup(result);
              }
              form.setFieldValue("password", "");
              if (method === "otp") {
                await sendCode();
              }
            } else {
              await (method === "otp" ? verifyEmail : verifyTotp).mutateAsync(value.code);
              if (!isMounted.current) {
                return;
              }
              const codes = setup.backupCodes;
              setSetup(undefined);
              acknowledge(
                isAdding
                  ? { message: t("twoFactor.authenticatorAdded") }
                  : {
                      message: t("twoFactor.enabled"),
                      result: (close) => <BackupCodes codes={codes} onDone={close} />,
                    },
              );
            }
          } catch (error) {
            if (isUnconfirmedWrite(error)) {
              setIsUnconfirmed(true);
            }
            throw error;
          }
        }}
      >
        {status.isError && (
          <div role="alert" className="text-sm text-destructive">
            <p>
              {getErrorMessage(status.error, t)}
              <ErrorReference error={status.error} />
            </p>
            <Button
              type="button"
              variant="link"
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {t("common:navigation.retry")}
            </Button>
          </div>
        )}
        {!canAct && !status.isError && !status.isFetching && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("twoFactor.statusChanged")}
          </p>
        )}
        {!isVerifying ? (
          <>
            {!isAdding && capability.data?.canUseEmailCode && !capability.isError && (
              <div className="grid gap-2" role="group" aria-label={t("twoFactor.method")}>
                <Button
                  type="button"
                  variant={method === "totp" ? "secondary" : "outline"}
                  aria-pressed={method === "totp"}
                  onClick={() => setMethod("totp")}
                >
                  {t("twoFactor.authenticator")}
                </Button>
                <Button
                  type="button"
                  variant={method === "otp" ? "secondary" : "outline"}
                  aria-pressed={method === "otp"}
                  onClick={() => setMethod("otp")}
                >
                  {t("twoFactor.email")}
                </Button>
              </div>
            )}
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
          </>
        ) : (
          <>
            {method === "totp" ? (
              <div className="grid min-w-0 gap-3">
                <QRCodeSVG
                  value={setup.totpURI}
                  role="img"
                  title={t("twoFactor.qrLabel")}
                  level="M"
                  marginSize={4}
                  size={180}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  className="mx-auto max-w-full"
                />
                <p className="text-sm text-muted-foreground">{t("twoFactor.manualKey")}</p>
                <p className="font-mono text-sm break-all select-all">{manualKey}</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {t("twoFactor.emailDestination", { email: account?.email ?? "" })}
                </p>
                <FormMessage tone="error" error={sendError} />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canAct || send.isPending || isUnconfirmed || isCoolingDown}
                  onClick={() => void sendCode()}
                >
                  {t(send.isPending ? "twoFactor.sending" : idleSendLabel)}
                </Button>
                <p role="status" className="text-sm text-muted-foreground">
                  {hasSent ? t("twoFactor.codeSent") : ""}
                </p>
              </>
            )}
            <form.Field name="code">
              {(field) => (
                <FormField
                  label={t("twoFactor.code")}
                  required
                  invalid={field.state.meta.errors.length > 0}
                  error={getFieldErrorMessage(field.state.meta.errors, t)}
                >
                  <Input
                    required
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    disabled={isSubmitting || isUnconfirmed}
                    className="font-mono"
                  />
                </FormField>
              )}
            </form.Field>
          </>
        )}
      </FormDialog>
    );
  },
);
