import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";
import type { AuditHistoryTarget } from "#/routes/_app/system/-components/audit-history-sheet/types/audit-history-target.types.ts";
import { AUDIT_FIELDS } from "#/routes/_app/system/-constants/audit-fields.constants.ts";
import type { AuditLog } from "@tenon/contracts";

const MAX_SUMMARY_MEMBER_NAMES = 3;

// Describe membership changes from the drawer's user or role, regardless of which side logged them.
export function useHistorySummary(target: AuditHistoryTarget) {
  const { t, i18n } = useTranslation(["audit-log", "common"]);
  const localize = useLocalizedText();
  const list = new Intl.ListFormat(i18n.language, { style: "narrow", type: "conjunction" });

  // The other side's name: a membership record stored on a role or user names the drawer's target.
  function counterpartNames(log: AuditLog) {
    if (log.target?.type === "role") {
      return [localize(log.target.name)];
    }
    return log.target ? [log.target.name] : [];
  }
  // Names joining and leaving the other side of the drawer's target.
  function moved(log: AuditLog): [string[], string[]] {
    const roles = log.details.changes?.roles;
    const from = toKeys(roles?.from);
    const to = toKeys(roles?.to);
    const added = to.filter((key) => !from.includes(key));
    const removed = from.filter((key) => !to.includes(key));
    const own = log.targetId === target.id;
    if (target.type === "user") {
      if (!own) {
        return [
          log.details.addedUserIds?.includes(target.id) ? counterpartNames(log) : [],
          log.details.removedUserIds?.includes(target.id) ? counterpartNames(log) : [],
        ];
      }
      // Unknown keys stay as recorded.
      const roleName = (key: string) => {
        const role = log.references.roles.find((item) => item.key === key);
        return role ? localize(role.name) : key;
      };
      return [added.map(roleName), removed.map(roleName)];
    }
    if (!own) {
      return [
        added.includes(target.key) ? counterpartNames(log) : [],
        removed.includes(target.key) ? counterpartNames(log) : [],
      ];
    }
    const userName = (id: string) =>
      log.references.users.find((item) => item.id === id)?.name ?? getShortReferenceLabel(id);
    return [
      (log.details.addedUserIds ?? []).map(userName),
      (log.details.removedUserIds ?? []).map(userName),
    ];
  }

  return function summarize(log: AuditLog) {
    if (log.outcome === "failure") {
      // The database requires a code on every failure; an unknown one reads as the generic error.
      return t("history.notWritten", { reason: t(getErrorCodeMessageKey(log.errorCode ?? "")) });
    }
    const [joined, left] = moved(log);
    const phrases = [
      joined.length > 0 &&
        (target.type === "role" && joined.length > MAX_SUMMARY_MEMBER_NAMES
          ? t("history.addedMemberCount", { count: joined.length })
          : t(target.type === "user" ? "history.joinedRoles" : "history.addedMembers", {
              names: list.format(joined),
              count: joined.length,
            })),
      left.length > 0 &&
        (target.type === "role" && left.length > MAX_SUMMARY_MEMBER_NAMES
          ? t("history.removedMemberCount", { count: left.length })
          : t(target.type === "user" ? "history.leftRoles" : "history.removedMembers", {
              names: list.format(left),
              count: left.length,
            })),
    ].filter((phrase) => phrase !== false);
    if (phrases.length > 0) {
      return list.format(phrases);
    }
    const fields: Readonly<Record<string, { label: ParseKeys<"audit-log"> }>> =
      AUDIT_FIELDS[log.targetType];
    const changed = Object.keys(log.details.changes ?? {}).map((name) => {
      const field = fields[name];
      return field ? t(field.label) : name;
    });
    return changed.length > 0
      ? t("history.changedFields", { fields: list.format(changed) })
      : undefined;
  };
}

// A role change records role keys; any other recorded shape names none.
function toKeys(value: unknown) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}
