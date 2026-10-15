import { useTranslation } from "react-i18next";

import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import type { AuditDetails } from "@tenon/contracts";

import { DetailEntry } from "../detail-entry/detail-entry.tsx";

type EventInformationProps = { details: AuditDetails };

// Missing historical information is omitted; recorded zero and false remain meaningful impacts.
export function EventInformation({ details }: EventInformationProps) {
  const { t } = useTranslation(["audit-log"]);
  if (
    details.revokedSessionCount === undefined &&
    details.affectedUserAgent === undefined &&
    details.twoFactorCleared === undefined &&
    details.passkeyName === undefined &&
    details.passkeysRemoved === undefined
  ) {
    return null;
  }
  return (
    <section className="grid gap-2" aria-label={t("sheet.eventInformation")}>
      <h3 className="text-xs font-medium text-muted-foreground">{t("sheet.eventInformation")}</h3>
      <dl className="grid text-sm">
        {details.twoFactorCleared !== undefined && (
          <DetailEntry label={t("extras.twoFactorCleared")}>
            {t(details.twoFactorCleared ? "values.yes" : "values.no")}
          </DetailEntry>
        )}
        {details.passkeysRemoved !== undefined && (
          <DetailEntry label={t("extras.passkeysRemoved")}>{details.passkeysRemoved}</DetailEntry>
        )}
        {details.passkeyName !== undefined && (
          <DetailEntry label={t("extras.passkeyName")}>{details.passkeyName}</DetailEntry>
        )}
        {details.revokedSessionCount !== undefined && (
          <DetailEntry label={t("extras.revokedSessionCount")}>
            {details.revokedSessionCount}
          </DetailEntry>
        )}
        {details.affectedUserAgent !== undefined && (
          <DetailEntry label={t("extras.affectedUserAgent")}>
            {describeUserAgent(details.affectedUserAgent) ?? t("sheet.notRecorded")}
          </DetailEntry>
        )}
      </dl>
    </section>
  );
}
