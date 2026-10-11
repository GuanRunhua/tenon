import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";

// Names resolve at read time; a soft-deleted actor, target or reference keeps its name with this marker.
export function DeletedMarker() {
  const { t } = useTranslation(["audit-log"]);
  return (
    <Badge variant="secondary" className="shrink-0 rounded-[min(6px,var(--radius))]">
      {t("audit-log:labels.deleted")}
    </Badge>
  );
}
