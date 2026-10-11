import { RiCloseLine } from "@remixicon/react";
import { useId, useRef } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { TableValue } from "#/routes/_app/-components/table-value/table-value.tsx";
import { formatDateValue } from "#/routes/_app/-utils/value-format.util.ts";
import { AuditTarget } from "#/routes/_app/audit-logs/-components/audit-target/audit-target.tsx";
import { DeletedMarker } from "#/routes/_app/audit-logs/-components/deleted-marker/deleted-marker.tsx";
import { AUDIT_ACTION_OPTIONS } from "#/routes/_app/audit-logs/-constants/audit-log-options.constants.ts";
import type { AuditLog } from "@tenon/contracts";

import { AuditChangeList } from "./components/audit-change-list/audit-change-list.tsx";
import { CopyableId } from "./components/copyable-id/copyable-id.tsx";

type AuditLogSheetProps = {
  log: AuditLog;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: () => HTMLElement | null;
};

// Enter the modal before Base UI hides the focused action button; its deferred initial focus then
// selects Close.
function focusSheetOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}

// One labelled metadata value; long recorded values wrap instead of truncating.
function MetadataEntry({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  );
}

// A read-only record: what changed first, then who acted, when and from where. The record arrives
// with its list row, so opening it sends no request.
export function AuditLogSheet({ log, open, onOpenChange, finalFocus }: AuditLogSheetProps) {
  const { t, i18n } = useTranslation(["audit-log", "common"]);
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const occurredAt = formatDateValue(log.occurredAt, i18n.language, {
    type: "dateTime",
    format: { second: "2-digit" },
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        render={<div ref={focusSheetOnMount} tabIndex={-1} />}
        showCloseButton={false}
        initialFocus={closeRef}
        finalFocus={finalFocus}
        className="detail-sheet"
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
          <SheetDescription className="text-foreground">
            <AuditTarget log={log} />
          </SheetDescription>
          <section className="flex flex-col gap-3" aria-labelledby={`${id}-changes`}>
            <h3 id={`${id}-changes`} className="text-xs font-medium text-muted-foreground">
              {t("sheet.changes")}
            </h3>
            <AuditChangeList log={log} />
          </section>
          <section className="flex flex-col gap-3" aria-labelledby={`${id}-details`}>
            <h3 id={`${id}-details`} className="text-xs font-medium text-muted-foreground">
              {t("sheet.details")}
            </h3>
            <dl className="grid gap-4 text-sm">
              <MetadataEntry label={t("sheet.occurredAt")}>
                {occurredAt ? (
                  <time dateTime={occurredAt.dateTime} className="tabular-nums">
                    {occurredAt.text}
                  </time>
                ) : (
                  log.occurredAt
                )}
              </MetadataEntry>
              <MetadataEntry label={t("sheet.actor")}>
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="break-words">{log.actorName}</span>
                  <span className="break-all text-muted-foreground">{log.actorEmail}</span>
                  {log.actorDeleted && <DeletedMarker />}
                </span>
              </MetadataEntry>
              <MetadataEntry label={t("sheet.actorId")}>
                <CopyableId value={log.actorId} label={t("sheet.actorId")} />
              </MetadataEntry>
              {log.targetId !== null && (
                <MetadataEntry label={t("sheet.targetId")}>
                  <CopyableId value={log.targetId} label={t("sheet.targetId")} />
                </MetadataEntry>
              )}
              <MetadataEntry label={t("sheet.requestId")}>
                <CopyableId value={log.requestId} label={t("sheet.requestId")} />
              </MetadataEntry>
              <MetadataEntry label={t("sheet.ipAddress")}>
                {log.ipAddress === null ? (
                  <TableValue value={null} />
                ) : (
                  <span className="font-mono text-xs break-all">{log.ipAddress}</span>
                )}
              </MetadataEntry>
              <MetadataEntry label={t("sheet.userAgent")}>
                {log.userAgent === null ? (
                  <TableValue value={null} />
                ) : (
                  <span className="break-words">{log.userAgent}</span>
                )}
              </MetadataEntry>
            </dl>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
