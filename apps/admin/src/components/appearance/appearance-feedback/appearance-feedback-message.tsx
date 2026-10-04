import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";

type AppearanceFeedbackMessageProps = { failure: AppearanceFailure };

// Toast.Description is a paragraph; keep its accessible description to phrasing content and references.
export function AppearanceFeedbackMessage({ failure }: AppearanceFeedbackMessageProps) {
  const { t } = useTranslation(["common"]);
  return (
    <span className="text-foreground">
      {failure.kind === "completion"
        ? t("errors.completionFailed")
        : getErrorMessage(failure.error, t, "write")}
      {failure.kind !== "completion" && <ErrorReference error={failure.error} />}
    </span>
  );
}
