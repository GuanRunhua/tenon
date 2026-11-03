import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

// An Account dialog's lost-response warning: a reload checks the session, then Recent activity shows
// whether the write happened. The reload button sits on its own line under the message.
export function useReloadUnconfirmedFeedback() {
  const { t } = useTranslation(["account", "common"]);
  return {
    message: t("security.writeUnconfirmed"),
    recovery: (
      <Button
        type="button"
        variant="link"
        className="mt-2 flex h-auto w-fit p-0 pointer-coarse:min-h-11"
        onClick={() => window.location.reload()}
      >
        {t("common:navigation.reload")}
      </Button>
    ),
  };
}
