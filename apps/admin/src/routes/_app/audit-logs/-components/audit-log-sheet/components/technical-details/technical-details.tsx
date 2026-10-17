import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowDownSLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AuditLog } from "@tenon/contracts";

type TechnicalDetailsProps = { log: AuditLog };

// Identifiers and the request's origin, collapsed beneath the record so they stay available without
// competing with the summary. The panel unmounts when closed, so closed details add no focus stops.
export function TechnicalDetails({ log }: TechnicalDetailsProps) {
  const { t } = useTranslation(["audit-log"]);
  const notRecorded = <span className="text-muted-foreground">{t("sheet.notRecorded")}</span>;
  // An exact identifier tells apart equal names; an anonymous actor and a rejected creation have none.
  const ids = (["actorId", "targetId", "requestId"] as const).filter((key) => log[key] !== null);
  const items: TenonDescriptionsItem<AuditLog>[] = [
    ...ids.map((key) => ({ key, label: t(`sheet.${key}`), mono: true, copyable: true })),
    { key: "ipAddress", label: t("sheet.ipAddress"), mono: true, empty: notRecorded },
    {
      key: "userAgent",
      label: t("sheet.device"),
      empty: notRecorded,
      // Admins read the device label and, as the recorded technical value, the raw agent beneath it.
      render: ({ userAgent }) => {
        const device = describeUserAgent(userAgent);
        return device ? (
          <>
            <div>{device}</div>
            <div className="mt-0.5 text-xs break-words text-muted-foreground">{userAgent}</div>
          </>
        ) : (
          <span className="break-words">{userAgent}</span>
        );
      },
    },
  ];
  return (
    <Collapsible.Root className="border-t pt-1">
      <h3>
        <Collapsible.Trigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="-mx-2 flex h-10 w-[calc(100%+1rem)] justify-between gap-2 px-2 aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50 pointer-coarse:h-11"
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
      <Collapsible.Panel className="-mx-1 h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-180 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <TenonDescriptions data={log} items={items} labelWidth="10rem" className="px-1" />
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
