import { RiHistoryLine, RiLockLine, RiRefreshLine } from "@remixicon/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { formatDateValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import { Button } from "#/components/ui/button.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import {
  getSecurityActivityQueryOptions,
  refreshSecurityActivity,
  useGetSecurityActivity,
} from "#/lib/apis/account/get-security-activity.api.ts";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
} from "#/routes/_app/system/logs/audit/-constants/audit-log-options.constants.ts";

// Only this body scrolls; accumulated pages and failed reads leave its offset intact.
export function AccountActivity() {
  const { t, i18n } = useTranslation(["account", "audit-log", "common"]);
  const query = useGetSecurityActivity();
  const pausedMessage = usePausedReadMessage(query.isPaused);
  const queryClient = useQueryClient();
  // Query clears isFetchingNextPage while paused; its fetch metadata still identifies append work.
  const isPausedAppend =
    query.isPaused &&
    queryClient.getQueryState(getSecurityActivityQueryOptions().queryKey)?.fetchMeta?.fetchMore
      ?.direction === "forward";
  const tabs = usePageTabsStore();
  const headingId = useId();
  const body = useRef<HTMLDivElement>(null);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const refresh = useCallback(
    async function refreshActivity() {
      try {
        await refreshSecurityActivity(queryClient);
        if (body.current) {
          body.current.scrollTop = 0;
        }
        return true;
      } catch {
        return false;
      }
    },
    [queryClient],
  );
  useEffect(() => {
    if (query.data?.pages.length === 1 && body.current) {
      body.current.scrollTop = 0;
    }
  }, [query.dataUpdatedAt, query.data?.pages.length]);
  useEffect(() => tabs.getState().registerBeforeRefresh(refresh), [tabs, refresh]);
  let readErrorKey: "activity.readError" | "activity.pageError" | "activity.refreshError" =
    "activity.readError";
  if (query.isFetchNextPageError) {
    readErrorKey = "activity.pageError";
  } else if (query.isRefetchError) {
    readErrorKey = "activity.refreshError";
  }
  const readError = query.isError && !query.isPaused && (
    <FormMessage
      tone="error"
      error={query.error}
      className="shrink-0"
      message={t(readErrorKey)}
      recovery={
        <Button
          type="button"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => {
            if (query.isFetchNextPageError) {
              void query.fetchNextPage();
            } else {
              void refresh();
            }
          }}
        >
          {t("common:navigation.retry")}
        </Button>
      }
    />
  );
  return (
    <section className="@container/activity flex min-h-0 flex-1 flex-col">
      <div className="mb-5 flex shrink-0 items-start justify-between gap-3">
        <div>
          <h2 id={headingId} className="text-lg font-semibold">
            {t("sections.activity")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("activity.description")}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void refresh()}
        >
          <RiRefreshLine
            aria-hidden="true"
            className={query.isFetching ? "animate-spin motion-reduce:animate-none" : undefined}
          />
          {t("common:tabs.refresh")}
        </Button>
      </div>
      {!query.isFetchNextPageError && readError}
      <div
        ref={body}
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        aria-busy={query.isFetching}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {((pausedMessage && !isPausedAppend) || query.isPending) && (
          <p role="status" className="py-6 text-sm text-muted-foreground">
            {pausedMessage ?? t("common:navigation.loading")}
          </p>
        )}
        {query.isSuccess && !query.isPaused && items.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <RiHistoryLine aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("activity.empty")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        <ul className="divide-y border-y">
          {items.map((item) => {
            let Icon = item.action === "user.signIn" ? RiHistoryLine : RiLockLine;
            if (item.outcome === "failure") {
              Icon = AUDIT_OUTCOME_OPTIONS.failure.icon;
            }
            return (
              <li key={item.id} className="flex gap-4 py-5 text-sm">
                <Icon
                  aria-hidden="true"
                  className={`mt-0.5 size-4 shrink-0 ${item.outcome === "failure" ? "text-tn-error-fg" : "text-muted-foreground"}`}
                />
                <div className="grid min-w-0 flex-1 gap-2">
                  <div className="flex flex-col gap-2 @min-[32rem]/activity:flex-row @min-[32rem]/activity:items-start @min-[32rem]/activity:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {t(AUDIT_ACTION_OPTIONS[item.action].label)}
                      </span>
                      <TenonValue
                        value={item.outcome}
                        valueType={{ type: "enum", options: AUDIT_OUTCOME_OPTIONS }}
                      />
                    </div>
                    <time
                      dateTime={item.occurredAt}
                      className="shrink-0 text-xs text-muted-foreground tabular-nums"
                    >
                      {formatDateValue(item.occurredAt, i18n.language, {
                        type: "dateTime",
                        format: { second: "2-digit" },
                      })?.text ?? item.occurredAt}
                    </time>
                  </div>
                  {item.administratorName !== null && (
                    <p>{t("activity.administrator", { name: item.administratorName })}</p>
                  )}
                  <p className="text-muted-foreground">
                    {t("activity.ipAddress", {
                      ip: item.ipAddress ?? t("audit-log:sheet.notRecorded"),
                    })}
                  </p>
                  <p className="text-muted-foreground">
                    {t("activity.initiatingDevice", {
                      device: item.userAgent
                        ? (describeUserAgent(item.userAgent) ?? t("devices.unknown"))
                        : t("audit-log:sheet.notRecorded"),
                    })}
                  </p>
                  {item.errorCode !== null && (
                    <p className="text-tn-error-fg">{t(getErrorCodeMessageKey(item.errorCode))}</p>
                  )}
                  {item.passkeyName !== null && (
                    <p>{t("activity.passkey", { name: item.passkeyName })}</p>
                  )}
                  {item.revokedSessionCount !== null && (
                    <p>{t("activity.revoked", { count: item.revokedSessionCount })}</p>
                  )}
                  {(item.affectedUserAgent !== null ||
                    (item.action === "user.revokeSession" &&
                      item.revokedSessionCount !== null)) && (
                    <p>
                      {t("activity.affectedDevice", {
                        device: item.affectedUserAgent
                          ? (describeUserAgent(item.affectedUserAgent) ?? t("devices.unknown"))
                          : t("audit-log:sheet.notRecorded"),
                      })}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {query.isFetchNextPageError && readError}
        {((pausedMessage && isPausedAppend) || (query.isFetching && !query.isPending)) && (
          <p role="status" className="py-3 text-center text-sm text-muted-foreground">
            {pausedMessage ?? t("common:navigation.loading")}
          </p>
        )}
        {!query.isError && query.hasNextPage && (
          <div className="py-4 text-center">
            <Button
              type="button"
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              {t("activity.loadMore")}
            </Button>
          </div>
        )}
        {!query.isPaused && !query.hasNextPage && items.length > 0 && (
          <p className="py-4 text-center text-xs text-muted-foreground">{t("activity.end")}</p>
        )}
      </div>
    </section>
  );
}
