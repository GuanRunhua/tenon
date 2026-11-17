import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";
import { DeletedMarker } from "#/routes/_app/system/logs/-components/deleted-marker/deleted-marker.tsx";
import { AUDIT_TARGET_TYPE_OPTIONS } from "#/routes/_app/system/logs/audit/-constants/audit-log-options.constants.ts";
import type { AuditLog } from "@tenon/contracts";

type AuditTargetProps = { log: Pick<AuditLog, "targetType" | "targetId" | "target" | "details"> };

// One line naming the target type and its current name; a rejected creation names its attempt instead.
export function AuditTarget({ log }: AuditTargetProps) {
  const { t } = useTranslation(["audit-log"]);
  const localize = useLocalizedText();
  const { target } = log;
  const type = t(AUDIT_TARGET_TYPE_OPTIONS[log.targetType].label);
  if (!target && log.targetId !== null) {
    // An object that no longer resolves says so, naming its type, beside its ID's short form, as
    // unnamed picker choices do; the full ID stays on hover and in the record's technical details.
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-muted-foreground">
          {t("audit-log:labels.targetMissing", { type })}
        </span>
        <span aria-hidden="true" className="shrink-0 text-muted-foreground">
          ·
        </span>
        <span className="shrink-0 font-mono text-xs" title={log.targetId}>
          {getShortReferenceLabel(log.targetId)}
        </span>
      </span>
    );
  }
  let content;
  if (log.targetType === "email") {
    // A test email has no stored target; its recipient names it.
    content = (
      <span className="truncate" title={log.details.recipient}>
        {log.details.recipient}
      </span>
    );
  } else if (target) {
    const name = target.type === "role" ? localize(target.name) : target.name;
    const identity = target.type === "role" ? target.key : target.email;
    content = (
      <>
        <span className="truncate" title={`${name} (${identity})`}>
          {name}
        </span>
        {target.deleted && <DeletedMarker />}
      </>
    );
  } else {
    const attempt = log.details.email ?? log.details.key;
    content = (
      <>
        <span className="shrink-0 text-muted-foreground">{t("audit-log:labels.notCreated")}</span>
        {attempt !== undefined && (
          <>
            <span aria-hidden="true" className="shrink-0 text-muted-foreground">
              ·
            </span>
            <span className="truncate" title={attempt}>
              {attempt}
            </span>
          </>
        )}
      </>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="shrink-0 text-muted-foreground">{type}</span>
      <span aria-hidden="true" className="shrink-0 text-muted-foreground">
        ·
      </span>
      {content}
    </span>
  );
}
