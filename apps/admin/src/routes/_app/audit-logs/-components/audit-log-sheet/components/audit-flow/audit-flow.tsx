import { RiShieldUserLine, RiUserLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getShortReferenceLabel } from "#/routes/_app/-utils/reference-label.util.ts";
import { DeletedMarker } from "#/routes/_app/audit-logs/-components/deleted-marker/deleted-marker.tsx";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
} from "#/routes/_app/audit-logs/-constants/audit-log-options.constants.ts";
import type { AuditLog, AuditTargetType } from "@tenon/contracts";

type AuditFlowProps = { log: AuditLog };

type FlowStepProps = {
  label: string;
  node: ReactNode;
  // The rail down to the next node; the last step has none.
  rail?: "solid" | "dashed";
  isMuted?: boolean;
  children: ReactNode;
};

const TARGET_ICONS = {
  user: RiUserLine,
  role: RiShieldUserLine,
} satisfies Record<AuditTargetType, RemixiconComponentType>;
const FailedIcon = AUDIT_OUTCOME_OPTIONS.failure.icon;
const NAME_LINE = "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium";
const DETAIL_LINE = "text-[0.8125rem] break-words text-muted-foreground";

// Each step draws its node and the rail down to the next node, so rails always meet nodes; its
// field name leads the step for screen readers.
function FlowStep({ label, node, rail, isMuted = false, children }: FlowStepProps) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      <span aria-hidden="true" className="flex flex-col items-center">
        {node}
        {rail && (
          <span
            className={cn(
              "min-h-3 flex-1",
              rail === "dashed" ? "border-l-2 border-dashed" : "w-0.5 bg-border",
            )}
          />
        )}
      </span>
      <div
        className={cn(
          "grid min-h-8 min-w-0 content-center",
          rail && "pb-3",
          isMuted && "text-muted-foreground",
        )}
      >
        <span className="sr-only">{label}</span>
        {children}
      </div>
    </li>
  );
}

// Who did what to which object, as one vertical flow of neutral nodes. A failure shows itself: a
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
  let targetLines: ReactNode;
  if (target) {
    const name = target.type === "role" ? localize(target.name) : target.name;
    targetLines = (
      <>
        <div className={cn(NAME_LINE, isFailure && "font-normal")}>
          <span className="min-w-0 break-words">{name}</span>
          {target.deleted && <DeletedMarker />}
        </div>
        <div className={DETAIL_LINE}>
          {type}
          <span aria-hidden="true"> ·</span> {target.type === "role" ? target.key : target.email}
        </div>
      </>
    );
  } else if (log.targetId === null) {
    // A rejected creation names its attempt; writers record one only for these records.
    const attempt = log.details.email ?? log.details.key;
    targetLines = (
      <>
        <div className={cn(NAME_LINE, "font-normal text-muted-foreground")}>
          {t("labels.notCreated")}
        </div>
        <div className={DETAIL_LINE}>
          {type}
          {attempt !== undefined && (
            <>
              <span aria-hidden="true"> ·</span> {attempt}
            </>
          )}
        </div>
      </>
    );
  } else {
    targetLines = (
      <>
        <div className={cn(NAME_LINE, isFailure && "font-normal", "text-muted-foreground")}>
          {t("labels.targetMissing", { type })}
        </div>
        <div className={cn(DETAIL_LINE, "font-mono text-xs")} title={log.targetId}>
          {getShortReferenceLabel(log.targetId)}
        </div>
      </>
    );
  }
  return (
    // Unlabelled on purpose: a list label would replace these steps in the dialog's description.
    <ol className="grid">
      <FlowStep
        label={t("fields.actor")}
        rail="solid"
        node={
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold text-foreground">
            {initial ? initial.toLocaleUpperCase() : <RiUserLine className="size-4" />}
          </span>
        }
      >
        <div className={NAME_LINE}>
          <span className="min-w-0 break-words">{log.actorName ?? t("labels.notSignedIn")}</span>
          {log.actorDeleted && <DeletedMarker />}
        </div>
        {log.actorEmail !== null && <div className={DETAIL_LINE}>{log.actorEmail}</div>}
      </FlowStep>
      <FlowStep
        label={t("fields.action")}
        rail={isFailure ? "dashed" : "solid"}
        node={
          <span className="grid size-8 shrink-0 place-items-center">
            {isFailure ? (
              <FailedIcon className="size-4.5 text-destructive" />
            ) : (
              <span className="size-2 rounded-full bg-muted-foreground" />
            )}
          </span>
        }
      >
        <div className="font-medium">
          {t(AUDIT_ACTION_OPTIONS[log.action].label)}
          {isFailure && <span className="sr-only"> {t("sheet.actionFailed")}</span>}
        </div>
      </FlowStep>
      <FlowStep
        label={t("fields.target")}
        isMuted={isFailure}
        node={
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
            <TargetIcon className="size-4" />
          </span>
        }
      >
        {targetLines}
      </FlowStep>
    </ol>
  );
}
