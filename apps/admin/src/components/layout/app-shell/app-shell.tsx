import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useSignOut } from "#/lib/apis/auth/sign-out.api.ts";

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signOut = useSignOut({ onSuccess: () => navigate({ to: "/sign-in" }) });

  return (
    <main>
      <div className="flex flex-wrap items-center justify-end gap-4 border-b border-border p-4">
        <LanguageSelector />
        <Button
          type="button"
          variant="outline"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          {t("account.signOut")}
        </Button>
        {signOut.isError && <p role="alert">{t("errors.generic")}</p>}
      </div>
    </main>
  );
}
