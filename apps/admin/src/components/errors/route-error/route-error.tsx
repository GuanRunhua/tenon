import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { getRpcErrorKey } from "#/lib/utils/rpc-error.util.ts";

export function RouteError({ error }: ErrorComponentProps) {
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  return (
    <main className="space-y-4 p-6">
      <p role="alert">{t(getRpcErrorKey(error))}</p>
      <Button type="button" onClick={() => void router.invalidate()}>
        {t("navigation.retry")}
      </Button>
    </main>
  );
}
