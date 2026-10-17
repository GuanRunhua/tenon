import { useTranslation } from "react-i18next";

import { Descriptions } from "#/routes/_app/-components/descriptions/descriptions.tsx";
import type { DescriptionsItem } from "#/routes/_app/-components/descriptions/descriptions.tsx";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AuditDetails } from "@tenon/contracts";

type EventInformationProps = { details: AuditDetails };

// Missing historical information is omitted; recorded zero and false remain meaningful impacts.
export function EventInformation({ details }: EventInformationProps) {
  const { t } = useTranslation(["audit-log"]);
  const items: DescriptionsItem<AuditDetails>[] = [
    { key: "twoFactorCleared", label: t("extras.twoFactorCleared"), valueType: "boolean" },
    { key: "passkeysRemoved", label: t("extras.passkeysRemoved"), valueType: "number" },
    { key: "passkeyName", label: t("extras.passkeyName") },
    { key: "revokedSessionCount", label: t("extras.revokedSessionCount"), valueType: "number" },
    {
      key: "affectedUserAgent",
      label: t("extras.affectedUserAgent"),
      empty: t("sheet.notRecorded"),
      render: ({ affectedUserAgent = null }) =>
        describeUserAgent(affectedUserAgent) ?? t("sheet.notRecorded"),
    },
  ];
  const recorded = items.filter((item) => Reflect.get(details, item.key) !== undefined);
  if (!recorded.length) {
    return null;
  }
  return (
    <section className="grid gap-2" aria-label={t("sheet.eventInformation")}>
      <h3 className="text-xs font-medium text-muted-foreground">{t("sheet.eventInformation")}</h3>
      <Descriptions data={details} items={recorded} labelWidth="10rem" />
    </section>
  );
}
