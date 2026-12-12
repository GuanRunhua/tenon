import { RiComputerLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { formatDateValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { useRevokeOtherSessions } from "#/lib/apis/account/revoke-other-sessions.api.ts";
import { useRevokeSession } from "#/lib/apis/account/revoke-session.api.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getDaysSinceActive } from "#/routes/_app/-utils/days-since-active.util.ts";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AccountSession } from "@tenon/contracts/schemas";

// Reads and confirmed writes have separate feedback: an acknowledged deletion is never retried.
export function AccountDevices() {
  const { t, i18n } = useTranslation(["account", "common"]);
  const isDemo = isDemoMode();
  const query = useGetSessions();
  const pausedMessage = usePausedReadMessage(query.isPaused);
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [target, setTarget] = useState<AccountSession | "others">();
  const [error, setError] = useState<unknown>();
  const [hasAcknowledgedWrite, setHasAcknowledgedWrite] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const idempotencyKey = useRef<string | undefined>(undefined);
  const [isPending, setIsPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isAcknowledgedReadFailure = hasAcknowledgedWrite && query.isError;
  const items = query.data?.items ?? [];
  const hasOthers = items.some((item) => !item.isCurrent);
  const canWrite = !query.isError && !isPending;
  // A selected target owns its key only across unconfirmed retries in this open confirmation.
  async function confirm() {
    if (!target || submitting.current || !canWrite) {
      return;
    }
    // Current-session protection uses the current read as well as the row selected earlier.
    if (
      target !== "others" &&
      (!items.some((item) => item.id === target.id && !item.isCurrent) || target.isCurrent)
    ) {
      setTarget(undefined);
      return;
    }
    submitting.current = true;
    setIsPending(true);
    setError(undefined);
    const key = (idempotencyKey.current ??= crypto.randomUUID());
    try {
      if (target === "others") {
        await revokeOthers.mutateAsync(undefined, key);
      } else {
        await revoke.mutateAsync({ sessionId: target.id }, key);
      }
      // The shared message outlives this pane, so an acknowledged sign-out is confirmed after leaving.
      message.success(
        target === "others"
          ? t("devices.othersSignedOut")
          : t("devices.signedOut", { device: deviceName(target) }),
      );
      if (!mounted.current) {
        return;
      }
      setHasAcknowledgedWrite(true);
      setTarget(undefined);
    } catch (failure) {
      if (!isUnconfirmedWrite(failure)) {
        idempotencyKey.current = undefined;
      }
      if (mounted.current) {
        setError(failure);
      }
    } finally {
      submitting.current = false;
      if (mounted.current) {
        setIsPending(false);
      }
    }
  }
  function activity(item: AccountSession) {
    if (isDemo) {
      return t("devices.sampleActivity", {
        time:
          formatDateValue(item.lastActiveAt, i18n.language, "dateTime")?.text ?? item.lastActiveAt,
      });
    }
    if (item.isCurrent) {
      return t("devices.activeNow");
    }
    const days = getDaysSinceActive(new Date(item.lastActiveAt));
    if (days === 0) {
      return t("devices.activeToday");
    }
    if (days === 1) {
      return t("devices.activeYesterday");
    }
    return t("devices.activeDays", { days });
  }
  // Opening another action retires any earlier target's unconfirmed key and feedback.
  function open(value: AccountSession | "others") {
    idempotencyKey.current = undefined;
    setError(undefined);
    setTarget(value);
  }
  function deviceName(item: AccountSession) {
    return describeUserAgent(item.userAgent) ?? t("devices.unknown");
  }
  // The closing confirmation keeps its last target's copy through the exit animation.
  const [shown, setShown] = useState(target);
  if (target !== undefined && target !== shown) {
    setShown(target);
  }
  const isOthersShown = shown === "others";
  const shownDevice = shown && shown !== "others" ? deviceName(shown) : "";
  return (
    <>
      <h2 className="text-lg font-semibold">{t("sections.devices")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(isDemo ? "devices.demoDescription" : "devices.description")}
      </p>
      {query.isError && (!query.isPaused || isAcknowledgedReadFailure) && (
        <ReadErrorAlert
          className="mt-6"
          error={query.error}
          message={t(
            isAcknowledgedReadFailure ? "devices.acknowledgedReadError" : "devices.readError",
          )}
          onRetry={() => {
            void query.refetch().then((result) => {
              if (result.isSuccess) {
                setHasAcknowledgedWrite(false);
              }
            });
          }}
        />
      )}
      {(pausedMessage || query.isPending) && (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          {pausedMessage ?? t("common:navigation.loading")}
        </p>
      )}
      {query.isSuccess && !query.isPaused && items.length === 0 && (
        <Empty className="mt-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RiComputerLine aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("devices.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      <ul className="mt-6 divide-y border-y" aria-label={t("sections.devices")}>
        {items.map((item) => (
          <li
            key={item.id}
            data-current-device={String(item.isCurrent)}
            className="flex flex-wrap items-center gap-4 py-5"
          >
            <RiComputerLine aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{deviceName(item)}</span>
                {isDemo ? (
                  <Badge variant="outline">{t("devices.sample")}</Badge>
                ) : (
                  item.isCurrent && <Badge variant="secondary">{t("devices.thisDevice")}</Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {item.ipAddress ?? t("devices.unknownIp")} · {activity(item)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("devices.signedIn", {
                  time:
                    formatDateValue(item.createdAt, i18n.language, "dateTime")?.text ??
                    item.createdAt,
                })}
              </p>
            </div>
            {!item.isCurrent && (
              <Button
                type="button"
                variant="outline"
                disabled={!canWrite}
                onClick={() => open(item)}
              >
                {t("devices.signOut")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={!hasOthers || !canWrite}
          onClick={() => open("others")}
        >
          {t("devices.signOutOthers")}
        </Button>
      </div>
      <AlertDialog
        open={target !== undefined}
        onOpenChange={(open, details) => {
          if (!open) {
            if (submitting.current) {
              details.cancel();
            } else {
              setTarget(undefined);
            }
          }
        }}
      >
        <AlertDialogContent initialFocus={cancel}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isOthersShown
                ? t("devices.othersTitle")
                : t("devices.signOutTitle", { device: shownDevice })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(isOthersShown ? "devices.othersDescription" : "devices.signOutDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error !== undefined && <FormMessage tone="error" error={error} recovery={false} />}
          <AlertDialogFooter>
            <Button
              variant="outline"
              ref={cancel}
              disabled={isPending}
              onClick={() => setTarget(undefined)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={!canWrite}
              onClick={() => {
                void confirm();
              }}
            >
              {t(isOthersShown ? "devices.signOutOthers" : "devices.signOut")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
