import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

// An Account dialog's lost-response warning: a reload checks the session, then Recent activity shows
// whether the write happened. The reload button is the warning's action.
export function useReloadUnconfirmedFeedback() {
  const { t } = useTranslation(["account", "common"]);
  return {
    message: t("security.writeUnconfirmed"),
    recovery: (
      <Button
        type="button"
        variant="outline"
        data-form-action=""
        onClick={() => window.location.reload()}
      >
        {t("common:navigation.reload")}
      </Button>
    ),
  };
}
