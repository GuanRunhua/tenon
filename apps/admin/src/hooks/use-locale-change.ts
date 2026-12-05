import { useRouteContext, useRouter } from "@tanstack/react-router";
import { createContext, useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useUpdateLocale } from "#/lib/apis/account/update-locale.api.ts";
import { runWithCleanupAsync } from "#/lib/utils/cleanup.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { switchAndRememberLocale, loadLocale } from "#/lib/utils/locale.util.ts";
import { localeSchema } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

// Header and General share serialization, resource loading, acknowledgement and recovery.
export function useCreateLocaleChange() {
  const { t, i18n } = useTranslation(["common"]);
  // The application and guest layouts both put the current account in route context.
  const me = useRouteContext({ strict: false, select: (context) => context.me });
  const router = useRouter();
  const isChanging = useRef(false);
  const mutation = useUpdateLocale();
  const [isBusy, setIsBusy] = useState(false);
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [hasCompletionFailed, setHasCompletionFailed] = useState(false);
  // Once a save is acknowledged, a failed layout refresh offers reload rather than another write.
  async function changeLocale(value: unknown) {
    const parsed = localeSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data === i18n.language ||
      isChanging.current ||
      hasCompletionFailed ||
      isUnconfirmedWrite(mutation.error)
    ) {
      return "ignored";
    }
    isChanging.current = true;
    setIsBusy(true);
    // A new choice clears the previous failure, whether a failed save or a failed file load.
    setIsLoadFailed(false);
    mutation.reset();
    return runWithCleanupAsync(
      async () => {
        let hasSaved = false;
        try {
          // A language whose files fail to load is neither saved nor applied; report it like a
          // failed save. The API saves a language only after first-password setup; until then it
          // stays in the browser.
          if (me && !me.isPasswordSetupRequired) {
            try {
              await loadLocale(i18n, parsed.data);
            } catch {
              setIsLoadFailed(true);
              return "failed";
            }
            await mutation.mutateAsync({ locale: parsed.data });
            hasSaved = true;
            // The saved account replaced the cached one; rerun the layout to apply its language.
            await router.invalidate();
          } else {
            try {
              await switchAndRememberLocale(i18n, parsed.data);
            } catch {
              setIsLoadFailed(true);
              return "failed";
            }
          }
          return "completed";
        } catch (error) {
          // Mutation failures retain their own error; a later refresh failure must not imply the
          // save failed.
          if (hasSaved) {
            setHasCompletionFailed(true);
          }
          const isCancelled =
            error instanceof TenonCommunicationException && error.reason === "cancelled";
          return isCancelled ? "cancelled" : "failed";
        }
      },
      () => {
        isChanging.current = false;
        setIsBusy(false);
      },
    );
  }

  let errorMessage: string | undefined;
  if (hasCompletionFailed) {
    errorMessage = t("errors.completionFailed");
  } else if (isLoadFailed) {
    errorMessage = t("errors.generic");
  } else if (mutation.isError) {
    errorMessage = getErrorMessage(mutation.error, t, "write");
  }

  return {
    changeLocale,
    isBusy,
    errorMessage,
    error: mutation.error,
    isReloadRequired: hasCompletionFailed || isLoadFailed || isUnconfirmedWrite(mutation.error),
    hasErrorReference: !hasCompletionFailed && !isLoadFailed,
    isReadOnly: isBusy || hasCompletionFailed || isUnconfirmedWrite(mutation.error),
  };
}

export const LocaleChangeContext = createContext<
  ReturnType<typeof useCreateLocaleChange> | undefined
>(undefined);
export function useOptionalLocaleChange() {
  return useContext(LocaleChangeContext);
}
