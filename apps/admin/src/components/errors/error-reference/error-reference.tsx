import { useTranslation } from "react-i18next";

import { TenonRemoteException } from "@tenon/exceptions";

type ErrorReferenceProps = { error: unknown };

// Form and page failures expose selectable references; field, communication and local errors do not.
export function ErrorReference({ error }: ErrorReferenceProps) {
  const { t } = useTranslation(["common"]);
  if (!(error instanceof TenonRemoteException)) {
    return null;
  }
  return (
    <span className="mt-1 block text-xs [overflow-wrap:anywhere] text-muted-foreground select-all">
      {t("errorReference.code", { codeNumber: error.codeNumber })}
      {error.requestId && <> · {t("errorReference.request", { requestId: error.requestId })}</>}
    </span>
  );
}
