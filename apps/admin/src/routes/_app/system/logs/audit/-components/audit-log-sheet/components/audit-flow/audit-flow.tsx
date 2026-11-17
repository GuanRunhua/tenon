import { RiMailLine, RiShieldUserLine, RiUserLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";
import { DeletedMarker } from "#/routes/_app/system/logs/-components/deleted-marker/deleted-marker.tsx";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
} from "#/routes/_app/system/logs/audit/-constants/audit-log-options.constants.ts";
import type { AuditLog, AuditTargetType } from "@tenon/contracts";

type AuditFlowProps = { log: AuditLog };

const TARGET_ICONS = {
  user: RiUserLine,
  role: RiShieldUserLine,
  email: RiMailLine,
} satisfies Record<AuditTargetType, RemixiconComponentType>;
const FailedIcon = AUDIT_OUTCOME_OPTIONS.failure.icon;
const NAME_LINE = "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium";

// Who did what to which object, as one TenonTimeline of neutral nodes. A failure shows itself: a
// close-circle action node, a dashed rail and a muted target, so the attempt never reads as done.
export function AuditFlow({ log }: AuditFlowProps) {
  const { t } = useTranslation(["audit-log"]);
  const localize = useLocalizedText();
  const isFailure = log.outcome === "failure";
  const type = t(AUDIT_TARGET_TYPE_OPTIONS[log.targetType].label);
  const TargetIcon = TARGET_ICONS[log.targetType];
  // The Account Menu avatar's character; `Array.from` keeps one outside the Basic Multilingual Plane whole.
  const initial = Array.from((log.actorName ?? "").trim())[0];
  const { target } = log;
  let targetTitle: ReactNode;
  let targetDetail: ReactNode;
  if (log.targetType === "email") {
    // A test email has no stored target; its recipient names it.
    targetTitle = (
      <div className={cn(NAME_LINE, isFailure && "font-normal")}>
        <span className="min-w-0 wrap-break-word">{log.details.recipient}</span>
      </div>
    );
    targetDetail = type;
  } else if (target) {
    const name = target.type === "role" ? localize(target.name) : target.name;
    targetTitle = (
      <div className={cn(NAME_LINE, isFailure && "font-normal")}>
        <span className="min-w-0 wrap-break-word">{name}</span>
        {target.deleted && <DeletedMarker />}
      </div>
    );
    targetDetail = (
      <>
        {type}
        <span aria-hidden="true"> ·</span> {target.type === "role" ? target.key : target.email}
      </>
    );
  } else if (log.targetId === null) {
    // A rejected creation names its attempt; writers record one only for these records.
    const attempt = log.details.email ?? log.details.key;
    targetTitle = (
      <div className={cn(NAME_LINE, "font-normal text-muted-foreground")}>
        {t("labels.notCreated")}
      </div>
    );
    targetDetail = (
      <>
        {type}
        {attempt !== undefined && (
          <>
            <span aria-hidden="true"> ·</span> {attempt}
          </>
        )}
      </>
    );
  } else {
    targetTitle = (
      <div className={cn(NAME_LINE, isFailure && "font-normal", "text-muted-foreground")}>
        {t("labels.targetMissing", { type })}
      </div>
    );
    targetDetail = (
      <span className="font-mono" title={log.targetId}>
        {getShortReferenceLabel(log.targetId)}
      </span>
    );
  }
  return (
    // Unlabelled on purpose: a list label would replace these steps in the dialog's description.
    <TenonTimeline
      items={[
        {
          key: "actor",
          label: t("fields.actor"),
          center: true,
          nodeShape: "circle",
          node: initial ? initial.toLocaleUpperCase() : <RiUserLine />,
          title: (
            <div className={NAME_LINE}>
              <span className="min-w-0 wrap-break-word">
                {log.actorName ?? t("labels.notSignedIn")}
              </span>
              {log.actorDeleted && <DeletedMarker />}
            </div>
          ),
          content: log.actorEmail ?? undefined,
        },
        {
          key: "action",
          label: t("fields.action"),
          center: true,
          rail: isFailure ? "dashed" : "solid",
          node: isFailure ? <FailedIcon /> : undefined,
          tone: isFailure ? "error" : undefined,
          title: (
            <>
              {t(AUDIT_ACTION_OPTIONS[log.action].label)}
              {isFailure && <span className="sr-only"> {t("sheet.actionFailed")}</span>}
            </>
          ),
        },
        {
          key: "target",
          label: t("fields.target"),
          center: true,
          muted: isFailure,
          nodeShape: "square",
          node: <TargetIcon />,
          title: targetTitle,
          content: targetDetail,
        },
      ]}
    />
  );
}
