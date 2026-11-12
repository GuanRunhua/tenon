import NiceModal from "@ebay/nice-modal-react";
import { RiFingerprintLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { formatDateValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetPasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { useGetTwoFactorStatus } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { isPasskeySupported } from "#/lib/utils/passkey-support.util.ts";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { PasskeyAddDialog } from "#/routes/_app/account/-components/passkey-add-dialog/passkey-add-dialog.tsx";
import { PasskeyDeleteDialog } from "#/routes/_app/account/-components/passkey-delete-dialog/passkey-delete-dialog.tsx";
import { PasskeyRenameDialog } from "#/routes/_app/account/-components/passkey-rename-dialog/passkey-rename-dialog.tsx";

const openPasskeyAddDialog = createDialogOpener(PasskeyAddDialog);
const openPasskeyRenameDialog = createDialogOpener(PasskeyRenameDialog);

// Existing passkeys stay manageable in any browser; only adding one needs WebAuthn here.
export function AccountPasskeys() {
  const { t, i18n } = useTranslation(["account", "common"]);
  const query = useGetPasskeys();
  const pausedMessage = usePausedReadMessage(query.isPaused);
  const twoFactor = useGetTwoFactorStatus();
  const [isSupported] = useState(isPasskeySupported);
  const items = query.data?.items ?? [];
  const isEmpty = query.isSuccess && items.length === 0;
  const onAcknowledged = ({ message: text }: TableAcknowledgement) => message.success(text);
  return (
    <section className="border-t py-6" aria-labelledby="passkeys-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="passkeys-heading" className="font-medium">
            {t("passkeys.title")}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              twoFactor.data?.twoFactorEnabled
                ? "passkeys.descriptionWithCode"
                : "passkeys.description",
            )}
          </p>
          {!isSupported && (
            <p className="mt-2 text-sm text-muted-foreground">
              {t(isEmpty ? "passkeys.unsupportedEmpty" : "passkeys.unsupported")}
            </p>
          )}
        </div>
        {isSupported && (
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            onClick={() => void openPasskeyAddDialog({})}
          >
            {t("passkeys.add")}
          </Button>
        )}
      </div>
      {(pausedMessage || query.isPending) && (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          {pausedMessage ?? t("common:navigation.loading")}
        </p>
      )}
      {query.isError && !query.isPaused && (
        <div className="mt-6">
          <FormMessage
            tone="error"
            className="mb-0"
            error={query.error}
            message={t("passkeys.readError")}
            recovery={
              <Button
                type="button"
                variant="link"
                className="mt-2 h-auto p-0"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                {t("common:navigation.retry")}
              </Button>
            }
          />
        </div>
      )}
      {isEmpty && isSupported && !query.isPaused && (
        <Empty className="mt-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RiFingerprintLine aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("passkeys.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      {items.length > 0 && (
        <ul className="mt-6 divide-y border-y" aria-label={t("passkeys.title")}>
          {items.map((item) => {
            const label = item.name ?? t("passkeys.unnamed");
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-5">
                <div className="flex min-w-0 flex-1 basis-56 items-center gap-4">
                  <RiFingerprintLine
                    aria-hidden="true"
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                  <div className="min-w-0 wrap-break-word">
                    <span className="font-medium">{label}</span>
                    <p className="mt-1 text-sm text-muted-foreground">
                      <span className="whitespace-nowrap">
                        {t("passkeys.added", {
                          time:
                            formatDateValue(item.createdAt, i18n.language, "dateTime")?.text ??
                            item.createdAt,
                        })}
                      </span>
                    </p>
                  </div>
                </div>
                {/* Below sm the actions take their own row, aligned with the name. */}
                <div className="flex gap-3 max-sm:basis-full max-sm:pl-9">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t("passkeys.renameLabel", { name: label })}
                    onClick={() =>
                      void openPasskeyRenameDialog({
                        passkey: { id: item.id, name: item.name, label },
                        onAcknowledged,
                      })
                    }
                  >
                    {t("passkeys.rename")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t("passkeys.deleteLabel", { name: label })}
                    onClick={() =>
                      void NiceModal.show(PasskeyDeleteDialog, {
                        passkey: { id: item.id, label },
                        onAcknowledged,
                      })
                    }
                  >
                    {t("passkeys.delete")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
