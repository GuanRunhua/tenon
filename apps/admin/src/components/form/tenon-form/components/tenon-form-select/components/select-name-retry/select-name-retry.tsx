import { RiRefreshLine } from "@remixicon/react";
import { cn } from "cn";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

// The one Retry beside a Select, outside its menu and also in read-only display, for selected names
// whose last read failed. It takes the field's control height and 14px text, and never submits the
// form.
export function SelectNameRetry({
  onRetry,
  className,
}: {
  onRetry: () => void;
  className?: string;
}) {
  const { t } = useTranslation(["common"]);
  return (
    <Button
      type="button"
      variant="outline"
      className={cn("h-(--form-control-height) shrink-0", className)}
      aria-label={t("form.retryNames")}
      onClick={onRetry}
    >
      <RiRefreshLine aria-hidden="true" data-icon="inline-start" />
      {t("form.retry")}
    </Button>
  );
}
