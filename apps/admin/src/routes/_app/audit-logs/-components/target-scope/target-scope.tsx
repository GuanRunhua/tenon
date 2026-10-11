import { RiCloseLine } from "@remixicon/react";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { getShortReferenceLabel } from "#/routes/_app/-utils/reference-label.util.ts";
import { AuditTarget } from "#/routes/_app/audit-logs/-components/audit-target/audit-target.tsx";
import type { AuditLog } from "@tenon/contracts";

// Cursor anchors belong to the scoped result set, so leaving the scope restarts at the newest page.
const CLEARED_KEYS = new Set(["targetId", "after", "before"]);

type TargetScopeProps = {
  targetId: string;
  // Any listed record of this target; without one the condition shows the ID's short form.
  log: AuditLog | undefined;
  onCleared: () => void;
};

// The one-object condition a Users or Roles row action opens; clearing keeps every other search choice.
export function TargetScope({ targetId, log, onCleared }: TargetScopeProps) {
  const { t } = useTranslation(["audit-log"]);
  const router = useRouter();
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
        {log ? (
          <AuditTarget log={log} />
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
        className="shrink-0 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        aria-label={t("audit-log:scope.clear")}
        onClick={() => void clear()}
      >
        <RiCloseLine aria-hidden="true" />
      </Button>
    </span>
  );
}
