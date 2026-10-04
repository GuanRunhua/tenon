import { RiGlobalLine } from "@remixicon/react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { getAccountCacheIdentity, getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useUpdateLocale } from "#/lib/apis/account/update-locale.api.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { applyLocale, loadLocale } from "#/lib/utils/locale.util.ts";
import { localeSchema } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

// Both layouts use a fixed-width globe trigger; the signed-in top bar uses its compact 36px form.
type LanguageSelectorProps = { isCompact?: boolean };

// Save only available language resources and distinguish an accepted save from a failed UI refresh.
export function LanguageSelector({ isCompact = false }: LanguageSelectorProps) {
  const { t, i18n } = useTranslation(["common"]);
  // The application and guest layouts both put the current account in route context.
  const { me } = useRouteContext({ strict: false });
  const router = useRouter();
  const queryClient = useQueryClient();
  const isChanging = useRef(false);
  const mutation = useUpdateLocale();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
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
    const origin = getAccountCacheIdentity(queryClient);
    const isCurrentOperation = () =>
      getAccountCacheIdentity(queryClient) === origin &&
      getCachedAccount(queryClient)?.id === me?.id;
    if (!isCurrentOperation()) {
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
          if (isCurrentOperation()) {
            setIsLoadFailed(true);
            setIsMenuOpen(true);
          }
          return;
        }
        if (!isCurrentOperation()) {
          return;
        }
        await mutation.mutateAsync({ locale: parsed.data });
        hasSaved = true;
        if (!isCurrentOperation()) {
          return;
        }
        // The saved account replaced the cached one; rerun the layout to apply its language.
        await router.invalidate();
      } else {
        try {
          await applyLocale(i18n, parsed.data, isCurrentOperation);
        } catch {
          if (isCurrentOperation()) {
            setIsLoadFailed(true);
            setIsMenuOpen(true);
          }
          return;
        }
      }
      if (isCurrentOperation()) {
        setIsMenuOpen(false);
      }
    } catch (error) {
      if (!isCurrentOperation()) {
        return;
      }
      // Mutation failures retain their own error; a later refresh failure must not imply the save failed.
      if (hasSaved) {
        setHasCompletionFailed(true);
      }
      const isCancelled =
        error instanceof TenonCommunicationException && error.reason === "cancelled";
      setIsMenuOpen(!isCancelled);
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
      {mutation.isPending && <output className="sr-only">{t("language.saving")}</output>}
      <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <DropdownMenuTrigger
          openOnHover
          disabled={mutation.isPending}
          aria-label={t("language.current", { language: current })}
          aria-busy={mutation.isPending}
          render={
            <Button
              type="button"
              variant="ghost"
              className={cn(
                "size-10 p-0 data-popup-open:bg-muted pointer-coarse:size-11",
                isCompact && "size-9 focus-visible:ring-2 focus-visible:ring-ring",
              )}
            />
          }
        >
          <RiGlobalLine aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className={cn("w-auto max-w-[calc(100vw-2rem)] min-w-36", errorMessage && "w-72")}
        >
          <DropdownMenuRadioGroup
            aria-label={t("language.label")}
            value={i18n.language}
            onValueChange={(value) => void changeLocale(value)}
          >
            {items.map((item) => (
              <DropdownMenuRadioItem
                key={item.value}
                value={item.value}
                closeOnClick={false}
                disabled={
                  mutation.isPending || hasCompletionFailed || isUnconfirmedWrite(mutation.error)
                }
                className="min-h-9 pointer-coarse:min-h-11 data-checked:font-medium data-checked:text-brand"
              >
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {errorMessage && (
            <>
              <DropdownMenuSeparator />
              <div role="alert" className="px-2 py-2 text-sm whitespace-normal text-destructive">
                <p>{errorMessage}</p>
                {!hasCompletionFailed && !isLoadFailed && <ErrorReference error={mutation.error} />}
              </div>
              {(hasCompletionFailed || isLoadFailed || isUnconfirmedWrite(mutation.error)) && (
                <DropdownMenuItem
                  className="min-h-9 pointer-coarse:min-h-11"
                  onClick={() => window.location.reload()}
                >
                  {t("navigation.reload")}
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
