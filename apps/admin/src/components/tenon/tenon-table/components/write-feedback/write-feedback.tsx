import { Translation, useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";

export const RETRY_LABEL = <Translation ns="common">{(t) => t("navigation.retry")}</Translation>;

type WriteFeedbackProps = { error: unknown };
// Structured failures follow the active language even while their toast stays open.
export function WriteFeedback({ error }: WriteFeedbackProps) {
  const { t } = useTranslation(["common"]);
  return (
    <>
      {getErrorMessage(error, t, "write")}
      <ErrorReference error={error} />
    </>
  );
}
