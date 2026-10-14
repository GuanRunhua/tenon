import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowDownSLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AuditLog } from "@tenon/contracts";

import { DetailEntry } from "../detail-entry/detail-entry.tsx";
import { CopyableId } from "./components/copyable-id/copyable-id.tsx";

type TechnicalDetailsProps = { log: AuditLog };

// Identifiers and the request's origin, collapsed beneath the record so they stay available without
// competing with the summary. The panel unmounts when closed, so closed details add no focus stops.
export function TechnicalDetails({ log }: TechnicalDetailsProps) {
  const { t } = useTranslation(["audit-log"]);
  const notRecorded = <span className="text-muted-foreground">{t("sheet.notRecorded")}</span>;
  // Admins read the device label and, as the recorded technical value, the raw agent beneath it.
  const device = describeUserAgent(log.userAgent);
  let deviceValue: ReactNode = notRecorded;
  if (log.userAgent && device) {
    deviceValue = (
      <>
        <div>{device}</div>
        <div className="mt-0.5 text-[0.8125rem] break-words text-muted-foreground">
          {log.userAgent}
        </div>
      </>
    );
  } else if (log.userAgent) {
    deviceValue = <span className="break-words">{log.userAgent}</span>;
  }
  return (
    <Collapsible.Root className="border-t pt-1">
      <h3>
        <Collapsible.Trigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="-mx-2 flex h-10 w-[calc(100%+1rem)] justify-between gap-2 px-2 focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50 pointer-coarse:h-11"
            />
          }
        >
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
            <span>{t("sheet.technicalDetails")}</span>
            <span className="truncate font-normal">{t("sheet.technicalDetailsHint")}</span>
          </span>
          <RiArrowDownSLine
            aria-hidden="true"
            className="text-muted-foreground transition-transform duration-180 group-data-panel-open/button:rotate-180 motion-reduce:transition-none"
          />
        </Collapsible.Trigger>
      </h3>
      <Collapsible.Panel className="-mx-1 h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <dl className="grid px-1 text-sm">
          {log.actorId !== null && (
            <DetailEntry label={t("sheet.actorId")}>
              <CopyableId value={log.actorId} label={t("sheet.actorId")} />
            </DetailEntry>
          )}
          {log.targetId !== null && (
            <DetailEntry label={t("sheet.targetId")}>
              <CopyableId value={log.targetId} label={t("sheet.targetId")} />
            </DetailEntry>
          )}
          <DetailEntry label={t("sheet.requestId")}>
            <CopyableId value={log.requestId} label={t("sheet.requestId")} />
          </DetailEntry>
          <DetailEntry label={t("sheet.ipAddress")}>
            {log.ipAddress ? (
              <span className="font-mono text-xs break-all">{log.ipAddress}</span>
            ) : (
              notRecorded
            )}
          </DetailEntry>
          <DetailEntry label={t("sheet.device")}>{deviceValue}</DetailEntry>
        </dl>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
