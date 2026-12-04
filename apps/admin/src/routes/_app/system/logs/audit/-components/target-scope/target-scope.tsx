import { RiCloseLine } from "@remixicon/react";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { useGetAuditTarget } from "#/lib/apis/audit-log/get-audit-target.api.ts";
import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";
import { AuditTarget } from "#/routes/_app/system/logs/audit/-components/audit-target/audit-target.tsx";

// Cursor anchors belong to the scoped result set, so leaving the scope restarts at the newest page.
const CLEARED_KEYS = new Set(["targetId", "after", "before"]);

type TargetScopeProps = { targetId: string; onCleared: () => void };

// The one-object condition a Users or Roles row action opens; clearing keeps every other search choice.
// The name is read by ID, since a filter can leave only records stored on the other side of a
// membership; show the short ID until the name resolves.
export function TargetScope({ targetId, onCleared }: TargetScopeProps) {
  const { t } = useTranslation(["audit-log"]);
  const router = useRouter();
  const { data: target } = useGetAuditTarget({ targetId });
  async function clear() {
    const { search } = router.parseLocation(router.history.location);
    await router.navigate({
      to: ".",
      unsafeRelative: "path",
      search: Object.fromEntries(Object.entries(search).filter(([key]) => !CLEARED_KEYS.has(key))),
      hash: true,
      state: true,
      resetScroll: false,
    });
    onCleared();
  }
  return (
    <span className="flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border bg-muted/40 pr-0.5 pl-2.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{t("audit-log:scope.target")}</span>
      <span className="flex max-w-64 min-w-0">
        {target ? (
          <AuditTarget log={{ targetType: target.type, targetId, target, details: {} }} />
        ) : (
          <span className="truncate font-mono text-xs" title={targetId}>
            {getShortReferenceLabel(targetId)}
          </span>
        )}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="shrink-0"
        aria-label={t("audit-log:scope.clear")}
        onClick={() => void clear()}
      >
        <RiCloseLine aria-hidden="true" />
      </Button>
    </span>
  );
}
