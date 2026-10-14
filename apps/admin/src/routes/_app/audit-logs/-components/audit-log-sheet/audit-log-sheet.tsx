import { RiCloseLine } from "@remixicon/react";
import { useCallback, useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { TableValue } from "#/routes/_app/-components/table-value/table-value.tsx";
import { formatDateValue } from "#/routes/_app/-utils/value-format.util.ts";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
} from "#/routes/_app/audit-logs/-constants/audit-log-options.constants.ts";
import type { AuditLog } from "@tenon/contracts";
import { AUDIT_ACTION_GROUPS } from "@tenon/contracts";

import { AuditChangeList } from "./components/audit-change-list/audit-change-list.tsx";
import { AuditFlow } from "./components/audit-flow/audit-flow.tsx";
import { EventInformation } from "./components/event-information/event-information.tsx";
import { TechnicalDetails } from "./components/technical-details/technical-details.tsx";

type AuditLogSheetProps = {
  log: AuditLog;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: () => HTMLElement | null;
};

// A read-only record: its outcome and who did what to which object first, then a failure's reason,
// the changes and the collapsed technical details. The record arrives with its list row, so opening
// it sends no request.
export function AuditLogSheet({ log, open, onOpenChange, finalFocus }: AuditLogSheetProps) {
  const { t, i18n } = useTranslation(["audit-log", "common"]);
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  // Enter the modal on Close before Base UI hides the focused action button. Base UI skips
  // `initialFocus` once focus is inside, and Close's ref attaches before the panel's, so this places it.
  const enterOnClose = useCallback((element: HTMLDivElement | null) => {
    if (element) {
      closeRef.current?.focus({ preventScroll: true });
    }
  }, []);
  const hasChanges = Object.keys(log.details.changes ?? {}).length > 0;
  const isSecurity =
    AUDIT_ACTION_GROUPS.security.some((action) => action === log.action) ||
    log.action === "user.revokeSessions";
  const occurredAt = formatDateValue(log.occurredAt, i18n.language, {
    type: "dateTime",
    format: { second: "2-digit" },
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        render={<div ref={enterOnClose} tabIndex={-1} />}
        showCloseButton={false}
        initialFocus={closeRef}
        finalFocus={finalFocus}
        className="detail-sheet @container/audit-log-sheet"
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-5 pr-2.5">
          <SheetTitle className="truncate font-semibold tracking-[-0.015em]">
            {t(AUDIT_ACTION_OPTIONS[log.action].label)}
          </SheetTitle>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 shrink-0 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                aria-label={t("sheet.close")}
              />
            }
          >
            <RiCloseLine aria-hidden="true" className="size-4.5" />
          </SheetClose>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-5">
          <SheetDescription render={<div />} className="grid gap-4 text-foreground">
            <span className="flex flex-wrap items-center gap-2.5">
              <TableValue
                value={log.outcome}
                valueType={{ type: "enum", options: AUDIT_OUTCOME_OPTIONS }}
              />
              {occurredAt ? (
                <time dateTime={occurredAt.dateTime} className="text-muted-foreground tabular-nums">
                  {occurredAt.text}
                </time>
              ) : (
                <span className="text-muted-foreground">{log.occurredAt}</span>
              )}
            </span>
            <AuditFlow log={log} />
          </SheetDescription>
          {log.outcome === "failure" && (
            <FormMessage
              tone="error"
              className="mb-0"
              // The database requires a code on every failure; an unknown one reads as the generic error.
              message={t(getErrorCodeMessageKey(log.errorCode ?? ""))}
            />
          )}
          {(!isSecurity || hasChanges) && (
            <section className="flex flex-col gap-2" aria-labelledby={`${id}-changes`}>
              <h3 id={`${id}-changes`} className="text-xs font-medium text-muted-foreground">
                {t("sheet.changes")}
              </h3>
              <AuditChangeList log={log} />
            </section>
          )}
          <EventInformation details={log.details} />
          <TechnicalDetails log={log} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
