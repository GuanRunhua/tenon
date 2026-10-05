import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import type { UserOperation } from "@tenon/contracts";

type UserFeedbackProps = { operation: UserOperation | "create"; name: string; error?: unknown };
// Toasts keep structured operation/error data so an already-visible result follows language changes.
export function UserFeedback({ operation, name, error }: UserFeedbackProps) {
  const { t } = useTranslation(["user", "common"]);
  return error ? (
    <>
      {getErrorMessage(error, t, "write")}
      <ErrorReference error={error} />
    </>
  ) : (
    <>{t(`feedback.${operation}`, { name })}</>
  );
}
