import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

type WriteFeedbackProps = { error: unknown };
// Structured failures follow the active language even while their toast stays open.
export function WriteFeedback({ error }: WriteFeedbackProps) {
  const { t } = useTranslation(["common"]);
  return (
    <>
      {isUnconfirmedWrite(error)
        ? t("errors.listWriteUnconfirmed")
        : getErrorMessage(error, t, "write")}
      <ErrorReference error={error} />
    </>
  );
}
