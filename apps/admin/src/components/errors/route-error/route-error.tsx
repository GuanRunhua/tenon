import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

// Reads can retry in place; local rendering or chunk failures recover through a full reload. A
// cancelled read stays quiet but still needs a way back to the page. It renders inside a layout's
// `main`, so a page failure keeps the app layout around it.
export function RouteError({ error }: ErrorComponentProps) {
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  const message = getErrorMessage(error, t);
  const canRetry =
    error instanceof TenonRemoteException || error instanceof TenonCommunicationException;
  return (
    <div className="space-y-4">
      {message && (
        <p role="alert">
          {message}
          <ErrorReference error={error} />
        </p>
      )}
      <Button
        type="button"
        onClick={() => (canRetry ? void router.invalidate() : window.location.reload())}
      >
        {t(canRetry ? "navigation.retry" : "navigation.reload")}
      </Button>
    </div>
  );
}
