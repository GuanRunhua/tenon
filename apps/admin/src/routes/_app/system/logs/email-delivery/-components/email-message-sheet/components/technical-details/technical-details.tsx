import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowDownSLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { EmailMessage } from "@tenon/contracts";

type TechnicalDetailsProps = { message: EmailMessage };

// The identifiers that trace a send through the provider and the logs, collapsed beneath the
// record. The panel unmounts when closed, so closed details add no focus stops.
export function TechnicalDetails({ message }: TechnicalDetailsProps) {
  const { t } = useTranslation(["email"]);
  const items: TenonDescriptionsItem<EmailMessage>[] = (
    ["providerMessageId", "requestId", "commitHash", "idempotencyKey"] as const
  ).map((key) => ({ key, label: t(`sheet.${key}`), mono: true, copyable: true }));
  return (
    <Collapsible.Root className="border-t pt-1">
      <h3>
        <Collapsible.Trigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="-mx-2 flex h-10 w-[calc(100%+1rem)] justify-between gap-2 px-2 aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50 pointer-coarse:min-h-tn-touch-fluid"
            />
          }
        >
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
            <span>{t("sheet.technicalDetails")}</span>
            <span className="truncate font-normal">{t("sheet.technicalDetailsHint")}</span>
          </span>
          <RiArrowDownSLine
            aria-hidden="true"
            className="text-muted-foreground transition-transform duration-(--tn-duration-disclosure) group-data-panel-open/button:rotate-180 motion-reduce:transition-none"
          />
        </Collapsible.Trigger>
      </h3>
      <Collapsible.Panel
        className="tenon-disclosure-motion -mx-1 overflow-hidden"
        render={(props, state) => <div {...props} inert={!state.open} aria-hidden={!state.open} />}
      >
        <TenonDescriptions data={message} items={items} labelWidth="10rem" className="px-1" />
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
