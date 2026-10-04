import { RiGlobalLine } from "@remixicon/react";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useUpdateLocale } from "#/lib/apis/account/update-locale.api.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { applyLocale, loadLocale } from "#/lib/utils/locale.util.ts";
import { localeSchema } from "@tenon/contracts";

// `isCompact` is the signed-in top bar's form: a 36px trigger with the app layout's opaque focus ring
// that shows only the globe on phones. The guest pages use the default form.
type LanguageSelectorProps = { isCompact?: boolean };

// Save only available language resources and distinguish an accepted save from a failed UI refresh.
export function LanguageSelector({ isCompact = false }: LanguageSelectorProps) {
  const { t, i18n } = useTranslation(["common"]);
  // The application and guest layouts both put the current account in route context.
  const { me } = useRouteContext({ strict: false });
  const router = useRouter();
  const isChanging = useRef(false);
  const mutation = useUpdateLocale();
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [hasCompletionFailed, setHasCompletionFailed] = useState(false);
  const items = [
    { value: "zh-CN", label: t("language.chinese") },
    { value: "en", label: t("language.english") },
  ];
  const current = items.find((item) => item.value === i18n.language)?.label;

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
      return;
    }
    isChanging.current = true;
    // A new choice clears the previous failure, whether a failed save or a failed file load.
    setIsLoadFailed(false);
    mutation.reset();
    let hasSaved = false;
    try {
      // A language whose files fail to load is neither saved nor applied; report it like a failed
      // save. The API saves a language only after first-password setup; until then it stays in the
      // browser.
      if (me && !me.isPasswordSetupRequired) {
        try {
          await loadLocale(i18n, parsed.data);
        } catch {
          setIsLoadFailed(true);
          return;
        }
        await mutation.mutateAsync({ locale: parsed.data });
        hasSaved = true;
        // The saved account replaced the cached one; rerun the layout to apply its language.
        await router.invalidate();
      } else {
        await applyLocale(i18n, parsed.data).catch(() => setIsLoadFailed(true));
      }
    } catch {
      // Mutation failures retain their own error; a later refresh failure must not imply the save failed.
      if (hasSaved) {
        setHasCompletionFailed(true);
      }
    } finally {
      isChanging.current = false;
    }
  }

  let errorMessage: string | undefined;
  if (hasCompletionFailed) {
    errorMessage = t("errors.completionFailed");
  } else if (isLoadFailed) {
    errorMessage = t("errors.generic");
  } else if (mutation.isError) {
    errorMessage = getErrorMessage(mutation.error, t, "write");
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      {mutation.isPending && (
        <output className="text-muted-foreground">{t("language.saving")}</output>
      )}
      {errorMessage && (
        <div role="alert" className="text-destructive">
          <p>
            {errorMessage}
            {!hasCompletionFailed && !isLoadFailed && <ErrorReference error={mutation.error} />}
          </p>
          {(hasCompletionFailed || isLoadFailed || isUnconfirmedWrite(mutation.error)) && (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => window.location.reload()}
            >
              {t("navigation.reload")}
            </Button>
          )}
        </div>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          openOnHover
          disabled={mutation.isPending || hasCompletionFailed || isUnconfirmedWrite(mutation.error)}
          aria-label={t("language.current", { language: current })}
          render={
            <Button
              type="button"
              variant="ghost"
              className={cn(
                "h-10 gap-2 px-3 data-popup-open:bg-muted pointer-coarse:h-11",
                isCompact &&
                  "h-9 focus-visible:ring-2 focus-visible:ring-ring max-md:w-9 max-md:px-0 pointer-coarse:max-md:w-11",
              )}
            />
          }
        >
          <RiGlobalLine aria-hidden="true" />
          {isCompact ? <span className="max-md:hidden">{current}</span> : current}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-36">
          <DropdownMenuRadioGroup
            aria-label={t("language.label")}
            value={i18n.language}
            onValueChange={(value) => void changeLocale(value)}
          >
            {items.map((item) => (
              <DropdownMenuRadioItem
                key={item.value}
                value={item.value}
                closeOnClick
                className="min-h-9 pointer-coarse:min-h-11 data-checked:font-medium data-checked:text-brand"
              >
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
