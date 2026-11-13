import { Trans, useTranslation } from "react-i18next";

import { TenonRemoteException } from "@tenon/exceptions";

type ErrorReferenceProps = { error: unknown };

// Form and page failures expose selectable references; field, communication and local errors do not.
// Each label stays on one line with the start of its value, so in a narrow column only a long
// request ID breaks. Inside a TenonAlert description it takes the description colour, which stays
// readable on every status surface.
export function ErrorReference({ error }: ErrorReferenceProps) {
  const { t } = useTranslation(["common"]);
  if (!(error instanceof TenonRemoteException)) {
    return null;
  }
  return (
    <span className="mt-1 block text-xs text-muted-foreground select-all in-data-[slot=alert-description]:text-current">
      <span className="whitespace-nowrap">
        {t("errorReference.code", { codeNumber: error.codeNumber })}
      </span>
      {error.requestId && (
        <>
          {" · "}
          <span className="whitespace-nowrap">
            <Trans
              t={t}
              i18nKey="errorReference.request"
              values={{ requestId: error.requestId }}
              components={{ id: <span className="wrap-anywhere whitespace-normal" /> }}
            />
          </span>
        </>
      )}
    </span>
  );
}
