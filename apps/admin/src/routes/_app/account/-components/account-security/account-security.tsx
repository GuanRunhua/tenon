import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetSignInOptions } from "#/lib/apis/account/get-sign-in-options.api.ts";
import { useGetTwoFactorStatus } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { AccountPasskeys } from "#/routes/_app/account/-components/account-passkeys/account-passkeys.tsx";
import { ChangePasswordDialog } from "#/routes/_app/account/-components/change-password-dialog/change-password-dialog.tsx";
import { TwoFactorPasswordDialog } from "#/routes/_app/account/-components/two-factor-password-dialog/two-factor-password-dialog.tsx";
import { TwoFactorSetupDialog } from "#/routes/_app/account/-components/two-factor-setup-dialog/two-factor-setup-dialog.tsx";

const openChangePasswordDialog = createDialogOpener(ChangePasswordDialog);
const openTwoFactorPasswordDialog = createDialogOpener(TwoFactorPasswordDialog);
const openTwoFactorSetupDialog = createDialogOpener(TwoFactorSetupDialog);

// Protected status stays authoritative: a failed read never silently presents 2FA as off.
export function AccountSecurity() {
  const { t } = useTranslation(["account", "common"]);
  const status = useGetTwoFactorStatus();
  const pausedMessage = usePausedReadMessage(status.isPaused);
  const capability = useGetSignInOptions();
  const canAct = Boolean(status.data) && !status.isError && !status.isFetching;
  const unavailableEmailKey = status.data?.hasAuthenticator
    ? "twoFactor.emailUnavailable"
    : "twoFactor.emailRecovery";
  const emailStatusKey = capability.data?.canUseEmailCode
    ? "twoFactor.emailAvailable"
    : unavailableEmailKey;
  const onAcknowledged = ({ message: text }: TableAcknowledgement) => message.success(text);
  return (
    <>
      <h2 className="text-lg font-semibold">{t("sections.security")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("security.description")}</p>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t py-6">
        <div className="max-w-lg">
          <h3 className="font-medium">{t("security.password")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("security.passwordDescription")}</p>
        </div>
        <Button variant="outline" onClick={() => void openChangePasswordDialog({ onAcknowledged })}>
          {t("security.changePassword")}
        </Button>
      </div>
      <section className="border-t py-6" aria-labelledby="two-factor-heading">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="two-factor-heading" className="font-medium">
              {t("twoFactor.title")}
            </h3>
            {status.data && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  status.data.twoFactorEnabled
                    ? "twoFactor.onDescription"
                    : "twoFactor.offDescription",
                )}
              </p>
            )}
          </div>
          {status.data && (
            <Button
              variant="outline"
              className="shrink-0"
              disabled={!canAct}
              onClick={() => {
                if (!canAct) {
                  return;
                }
                if (status.data.twoFactorEnabled) {
                  void openTwoFactorPasswordDialog({ mode: "disable", onAcknowledged });
                  return;
                }
                void openTwoFactorSetupDialog({ mode: "enable", onAcknowledged });
              }}
            >
              {t(status.data.twoFactorEnabled ? "twoFactor.turnOff" : "twoFactor.turnOn")}
            </Button>
          )}
        </div>
        {(pausedMessage || status.isPending) && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {pausedMessage ?? t("twoFactor.loading")}
          </p>
        )}
        {status.isError && !status.isPaused && (
          <div role="alert" className="mt-3 text-sm text-destructive">
            <p>
              {getErrorMessage(status.error, t)}
              <ErrorReference error={status.error} />
            </p>
            <Button type="button" variant="link" onClick={() => void status.refetch()}>
              {t("common:navigation.retry")}
            </Button>
          </div>
        )}
        {status.data?.twoFactorEnabled && (
          <div className="mt-6 grid gap-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-medium">{t("twoFactor.authenticator")}</h4>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t(
                    status.data.hasAuthenticator
                      ? "twoFactor.authenticatorPresent"
                      : "twoFactor.authenticatorAbsent",
                  )}
                </p>
              </div>
              {!status.data.hasAuthenticator && (
                <Button
                  variant="outline"
                  disabled={!canAct}
                  onClick={() => {
                    if (canAct) {
                      void openTwoFactorSetupDialog({ mode: "authenticator", onAcknowledged });
                    }
                  }}
                >
                  {t("twoFactor.addAuthenticator")}
                </Button>
              )}
            </div>
            {capability.isError ? (
              <div role="alert" className="text-sm text-destructive">
                <p>
                  {getErrorMessage(capability.error, t)}
                  <ErrorReference error={capability.error} />
                </p>
                <Button type="button" variant="link" onClick={() => void capability.refetch()}>
                  {t("common:navigation.retry")}
                </Button>
              </div>
            ) : (
              capability.data && (
                <p className="text-sm text-muted-foreground">{t(emailStatusKey)}</p>
              )
            )}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-medium">{t("twoFactor.backupCodes")}</h4>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("twoFactor.remaining", { count: status.data.backupCodesRemaining })}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={!canAct}
                onClick={() => {
                  if (canAct) {
                    void openTwoFactorPasswordDialog({ mode: "regenerate", onAcknowledged });
                  }
                }}
              >
                {t("twoFactor.regenerate")}
              </Button>
            </div>
          </div>
        )}
      </section>
      <AccountPasskeys />
    </>
  );
}
