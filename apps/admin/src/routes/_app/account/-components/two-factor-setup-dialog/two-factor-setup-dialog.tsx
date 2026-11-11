import { revalidateLogic } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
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
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { BackupCodes } from "#/routes/_app/account/-components/backup-codes/backup-codes.tsx";
import { useReloadUnconfirmedFeedback } from "#/routes/_app/account/-hooks/use-reload-unconfirmed-feedback.tsx";

type TwoFactorSetupDialogProps = Pick<TableDialogProps, "onAcknowledged"> & {
  mode: "enable" | "authenticator";
};

// Password proof precedes QR/email proof; no factor is advertised as enabled until verification ACK.
export function TwoFactorSetupDialog({ mode, onAcknowledged }: TwoFactorSetupDialogProps) {
  const { t } = useTranslation(["account", "common"]);
  const queryClient = useQueryClient();
  const status = useGetTwoFactorStatus();
  const pausedMessage = usePausedReadMessage(status.isPaused);
  const { account } = useCurrentAccount();
  const capability = useGetSignInOptions();
  const enable = useEnableTwoFactor();
  const getAuthenticator = useGetAuthenticatorSetup();
  const send = useSendTwoFactorEmail();
  const verifyTotp = useVerifyTwoFactorTotp("account");
  const verifyEmail = useVerifyTwoFactorEmail("account");
  const unconfirmedFeedback = useReloadUnconfirmedFeedback();
  const [method, setMethod] = useState<"totp" | "otp">("totp");
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] }>();
  const [codes, setCodes] = useState<string[]>();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const [hasSent, setHasSent] = useState(false);
  const [sendError, setSendError] = useState<unknown>();
  const [resendUntil, setResendUntil] = useState(0);
  const [isCoolingDown, setIsCoolingDown] = useState(false);
  const title = useRef<HTMLSpanElement>(null);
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
  const isAdding = mode === "authenticator";
  const isVerifying = setup !== undefined;
  // The proof step replaces the focused password input, so focus moves to its title.
  useEffect(() => {
    if (isVerifying) {
      title.current?.focus();
    }
  }, [isVerifying]);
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
  const form = useTenonDialogForm({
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
    errorFields: { INVALID_PASSWORD: "password", INVALID_CODE: "code" },
    onSubmit: async ({ value, formApi }) => {
      if (!canUpdateFactor()) {
        return false;
      }
      try {
        if (!isVerifying) {
          const result = isAdding
            ? { ...(await getAuthenticator.mutateAsync(value.password)), backupCodes: [] }
            : await enable.mutateAsync(value.password);
          if (!isMounted.current) {
            return false;
          }
          setSetup(result);
          formApi.setFieldValue("password", "");
          if (method === "otp") {
            await sendCode();
          }
          return false;
        }
        await (method === "otp" ? verifyEmail : verifyTotp).mutateAsync(value.code);
        if (!isMounted.current) {
          return false;
        }
        if (isAdding) {
          onAcknowledged?.({ message: t("twoFactor.authenticatorAdded") });
          return;
        }
        onAcknowledged?.({ message: t("twoFactor.enabled") });
        setCodes(setup.backupCodes);
        setSetup(undefined);
        return false;
      } catch (error) {
        if (isUnconfirmedWrite(error)) {
          setIsUnconfirmed(true);
        }
        throw error;
      }
    },
  });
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
  const formTitle = isAdding ? "twoFactor.addTitle" : stageTitle;
  const idleSendLabel = hasSent ? "twoFactor.resend" : "twoFactor.send";
  return (
    <TenonDialogForm
      form={form}
      title={
        <span ref={title} tabIndex={-1} className="outline-none">
          {t(codes ? "twoFactor.saveCodesTitle" : formTitle)}
        </span>
      }
      description={
        codes ? undefined : t(isVerifying ? proofDescription : "twoFactor.passwordDescription")
      }
      submitLabel={t(isVerifying ? verificationLabel : "twoFactor.continue")}
      submitDisabled={
        !canAct || isUnconfirmed || send.isPending || (isVerifying && method === "otp" && !hasSent)
      }
      unconfirmedFeedback={unconfirmedFeedback}
      resultContent={codes && <BackupCodes codes={codes} />}
    >
      {status.isError && !status.isPaused && (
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
      {(pausedMessage || (!canAct && !status.isError && !status.isFetching)) && (
        <p role="status" className="text-sm text-muted-foreground">
          {pausedMessage ?? t("twoFactor.statusChanged")}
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
                data-form-action=""
                onClick={() => setMethod("totp")}
              >
                {t("twoFactor.authenticator")}
              </Button>
              <Button
                type="button"
                variant={method === "otp" ? "secondary" : "outline"}
                aria-pressed={method === "otp"}
                data-form-action=""
                onClick={() => setMethod("otp")}
              >
                {t("twoFactor.email")}
              </Button>
            </div>
          )}
          <form.Input
            name="password"
            label={t("common:fields.currentPassword")}
            type="password"
            required
            autoComplete="current-password"
            slotProps={{ control: { enterKeyHint: "go" } }}
          />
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
              <FormMessage tone="error" className="mb-0" error={sendError} />
              <Button
                type="button"
                variant="outline"
                data-form-action=""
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
          <form.Input
            name="code"
            label={t("twoFactor.code")}
            required
            autoComplete="one-time-code"
            maxLength={6}
            disabled={isUnconfirmed}
            slotProps={{
              control: {
                inputMode: "numeric",
                autoCapitalize: "none",
                autoCorrect: "off",
                spellCheck: false,
                enterKeyHint: "go",
                className: "font-mono",
              },
            }}
          />
        </>
      )}
    </TenonDialogForm>
  );
}
