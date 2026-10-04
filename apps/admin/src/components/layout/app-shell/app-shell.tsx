import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useSignOut } from "#/lib/apis/auth/sign-out.api.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

// A completed sign-out only retries navigation; failed transport keeps the current account visible.
export function AppShell() {
  const { t } = useTranslation(["common"]);
  const navigate = useNavigate();
  const [hasCompleted, setHasCompleted] = useState(false);
  // Continue after server acknowledgement without sending another sign-out request.
  async function continueToPage() {
    await navigate({ to: "/sign-in" });
  }
  const signOut = useSignOut({
    onSuccess: async () => {
      setHasCompleted(true);
      await continueToPage();
    },
  });
  if (hasCompleted) {
    return (
      <main className="max-w-md space-y-4 p-6">
        <CompletedAction
          isPending={signOut.isPending}
          hasFailed={signOut.isError}
          onContinue={continueToPage}
        />
      </main>
    );
  }

  return (
    <main>
      <div className="flex flex-wrap items-center justify-end gap-4 border-b border-border p-4">
        <LanguageSelector />
        <Button
          type="button"
          variant="outline"
          disabled={signOut.isPending || isUnconfirmedWrite(signOut.error)}
          onClick={() => signOut.mutate()}
        >
          {t("account.signOut")}
        </Button>
        {signOut.isError && getErrorMessage(signOut.error, t, "write") && (
          <div role="alert">
            <p>
              {getErrorMessage(signOut.error, t, "write")}
              <ErrorReference error={signOut.error} />
            </p>
            {isUnconfirmedWrite(signOut.error) && (
              <Button type="button" variant="link" onClick={() => window.location.reload()}>
                {t("navigation.reload")}
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
