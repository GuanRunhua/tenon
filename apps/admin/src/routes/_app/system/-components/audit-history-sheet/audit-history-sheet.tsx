import NiceModal from "@ebay/nice-modal-react";
import { RiArrowDownSLine, RiArrowRightLine, RiCloseLine, RiHistoryLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { isThisYear, isToday, isYesterday } from "date-fns";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { Loading } from "#/components/feedback/loading/loading.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetAuditLogList } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
} from "#/routes/_app/-constants/audit-log-options.constants.ts";
import { AuditChangeList } from "#/routes/_app/system/-components/audit-change-list/audit-change-list.tsx";
import { HISTORY_ACTION_ICONS } from "#/routes/_app/system/-components/audit-history-sheet/constants/history-action-icons.constants.ts";
import { useHistorySummary } from "#/routes/_app/system/-components/audit-history-sheet/hooks/use-history-summary.ts";
import type { AuditHistoryTarget } from "#/routes/_app/system/-components/audit-history-sheet/types/audit-history-target.types.ts";
import type { AuditLog } from "@tenon/contracts";

// Older records and sign-ins stay on the full operation log page.
const HISTORY_PAGE_SIZE = 50;
const TIME = {
  type: "dateTime",
  format: { year: undefined, month: undefined, day: undefined, hourCycle: "h23" },
} as const;

// The user or role row supplies the heading, so opening the drawer only fetches audit records.
export const AuditHistorySheet = NiceModal.create(
  ({ target, returnFocus }: TableDialogProps<{ target: AuditHistoryTarget }>) => {
    const modal = NiceModal.useModal();
    const { t } = useTranslation(["audit-log", "common"]);
    const localize = useLocalizedText();
    const summarize = useHistorySummary(target);
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
    const closeRef = useRef<HTMLButtonElement>(null);
    // As in AuditLogSheet: Close takes focus before Base UI hides the row menu that opened the drawer.
    const enterOnClose = useCallback((element: HTMLDivElement | null) => {
      if (element) {
        closeRef.current?.focus({ preventScroll: true });
      }
    }, []);
    const query = useGetAuditLogList({
      pagination: "cursor",
      pageSize: HISTORY_PAGE_SIZE,
      targetId: target.id,
      filter: {
        combinator: "and",
        rules: [{ field: "action", operator: "!=", value: "user.signIn" }],
      },
    });
    const pausedMessage = usePausedReadMessage(query.isPaused, query.isPlaceholderData);
    const items = query.data?.items ?? [];
    const days = groupByDay(items);
    function toggle(id: string) {
      setExpanded((current) => {
        const next = new Set(current);
        if (!next.delete(id)) {
          next.add(id);
        }
        return next;
      });
    }
    return (
      <Sheet
        open={modal.visible}
        onOpenChange={(open) => {
          if (!open) {
            void modal.hide();
          }
        }}
        onOpenChangeComplete={(open) => {
          if (!open) {
            modal.remove();
          }
        }}
      >
        <SheetContent
          render={<div ref={enterOnClose} tabIndex={-1} />}
          showCloseButton={false}
          initialFocus={closeRef}
          finalFocus={returnFocus}
          className="detail-sheet"
        >
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-5 pr-2.5">
            <div className="grid min-w-0">
              <SheetTitle className="truncate font-semibold">
                {t("history.title", {
                  name: target.type === "user" ? target.name : localize(target.name),
                })}
              </SheetTitle>
              <SheetDescription className="truncate text-xs">
                {target.type === "user" ? target.email : target.key}
              </SheetDescription>
            </div>
            <SheetClose
              render={
                <Button
                  ref={closeRef}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-10 shrink-0"
                  aria-label={t("history.close")}
                />
              }
            >
              <RiCloseLine aria-hidden="true" className="size-4.5" />
            </SheetClose>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            {isDemoMode() && (
              <p className="text-sm text-muted-foreground">{t("common:demo.auditRecords")}</p>
            )}
            {pausedMessage && <p className="text-sm text-muted-foreground">{pausedMessage}</p>}
            {query.isPending && !query.isPaused && <Loading className="py-6" />}
            {query.isError && !query.isPaused && (
              <ReadErrorAlert
                error={query.error}
                message={getErrorMessage(query.error, t)}
                disabled={query.isFetching}
                onRetry={() => void query.refetch()}
              />
            )}
            {query.isSuccess && !query.isPaused && items.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <RiHistoryLine aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>{t("labels.noLogs")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
            {days.map((day) => (
              <div key={day.key}>
                {/* The day stays in view while its entries scroll under it; -top-5 is the body's p-5. */}
                <h3 className="sticky -top-5 z-10 mb-1 bg-popover py-1 text-xs font-medium text-muted-foreground">
                  <DayHeading occurredAt={day.logs[0].occurredAt} />
                </h3>
                <TenonTimeline
                  items={day.logs.map((log) => {
                    const NodeIcon = HISTORY_ACTION_ICONS[log.action];
                    const failed = log.outcome === "failure";
                    const OutcomeIcon = STATUS_ICONS[failed ? "error" : "success"].filled;
                    const isOpen = expanded.has(log.id);
                    const summary = summarize(log);
                    return {
                      key: log.id,
                      node: (
                        <span className="relative" aria-hidden="true">
                          <NodeIcon />
                          <OutcomeIcon
                            data-slot="history-outcome-mark"
                            className={cn(
                              "absolute -end-1.25 -bottom-1.5 max-h-3 max-w-3 rounded-full bg-popover",
                              failed ? "text-tn-error-fg" : "text-tn-success-fg",
                            )}
                          />
                        </span>
                      ),
                      title: (
                        <Button
                          type="button"
                          variant="ghost"
                          aria-expanded={isOpen}
                          onClick={() => toggle(log.id)}
                          // -mt-1.25 cancels py-1 and the 1px border, so the first line stays centred on the node.
                          className="-mx-2 -mt-1.25 h-auto min-h-8 w-[calc(100%+1rem)] items-start justify-start gap-2 px-2 py-1 text-left whitespace-normal aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50"
                        >
                          <span className="min-w-0 wrap-anywhere">
                            {t(AUDIT_ACTION_OPTIONS[log.action].label)}
                          </span>
                          {failed && (
                            <span className="flex h-5 shrink-0 items-center">
                              <TenonValue
                                value={log.outcome}
                                valueType={{ type: "enum", options: AUDIT_OUTCOME_OPTIONS }}
                              />
                            </span>
                          )}
                          <span className="ms-auto flex h-5 shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums">
                            <TenonValue value={log.occurredAt} valueType={TIME} />
                            <RiArrowDownSLine
                              aria-hidden="true"
                              className="transition-transform duration-(--tn-duration-disclosure) group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
                            />
                          </span>
                        </Button>
                      ),
                      content: (
                        <>
                          <div className="flex flex-wrap items-baseline gap-x-3">
                            {summary !== undefined && (
                              <p className="min-w-0 grow basis-48 text-pretty">{summary}</p>
                            )}
                            {/* Offset the chevron, gap and border to align the actor with the time. */}
                            <span className="ms-auto pe-5.25 text-right">
                              {log.actorName ?? t("labels.notSignedIn")}
                            </span>
                          </div>
                          {isOpen && (
                            <div className="mt-2 text-sm text-foreground">
                              <AuditChangeList log={log} />
                            </div>
                          )}
                        </>
                      ),
                    };
                  })}
                />
              </div>
            ))}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-t px-5 py-2.5">
            {query.data?.pagination.hasNextPage && (
              <span className="text-xs text-muted-foreground">
                {t("history.capped", { limit: HISTORY_PAGE_SIZE })}
              </span>
            )}
            <Link
              to="/system/logs/audit"
              search={{ targetId: target.id }}
              className={cn(buttonVariants({ variant: "link" }), "-mx-2.5")}
            >
              {t("history.viewAll")}
              <RiArrowRightLine aria-hidden="true" data-icon="inline-end" />
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    );
  },
);

// Records arrive newest first, so each local day is one consecutive run.
function groupByDay(logs: readonly AuditLog[]) {
  const days: { key: string; logs: [AuditLog, ...AuditLog[]] }[] = [];
  for (const log of logs) {
    const key = new Date(log.occurredAt).toDateString();
    const day = days.at(-1);
    if (day?.key === key) {
      day.logs.push(log);
    } else {
      days.push({ key, logs: [log] });
    }
  }
  return days;
}

// Today and yesterday by name, then the date, with its year outside this year.
function DayHeading({ occurredAt }: { occurredAt: string }) {
  const { t } = useTranslation("audit-log");
  const date = new Date(occurredAt);
  if (isToday(date)) {
    return t("history.today");
  }
  if (isYesterday(date)) {
    return t("history.yesterday");
  }
  return (
    <TenonValue
      value={occurredAt}
      valueType={{
        type: "date",
        format: { year: isThisYear(date) ? undefined : "numeric", month: "long", day: "numeric" },
      }}
    />
  );
}
