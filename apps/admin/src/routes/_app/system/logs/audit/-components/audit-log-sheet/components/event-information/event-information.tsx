import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AuditDetails } from "@tenon/contracts";

type EventInformationProps = { details: AuditDetails };

// Missing historical information is omitted; recorded zero and false remain meaningful impacts.
export function EventInformation({ details }: EventInformationProps) {
  const { t } = useTranslation(["audit-log"]);
  const items: TenonDescriptionsItem<AuditDetails>[] = [
    { key: "isTwoFactorCleared", label: t("extras.isTwoFactorCleared"), valueType: "boolean" },
    { key: "removedPasskeyCount", label: t("extras.removedPasskeyCount"), valueType: "number" },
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
      <TenonDescriptions data={details} items={recorded} labelWidth="10rem" />
    </section>
  );
}
