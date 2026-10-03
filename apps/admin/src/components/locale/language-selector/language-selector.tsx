import { RiGlobalLine } from "@remixicon/react";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useUpdateLocale } from "#/lib/apis/account/update-locale.api.ts";
import { applyLocale, loadLocale } from "#/lib/utils/locale.util.ts";
import { getRpcErrorKey } from "#/lib/utils/rpc-error.util.ts";
import { localeSchema } from "@tenon/contracts";

export function LanguageSelector() {
  const { t, i18n } = useTranslation(["common"]);
  // The application and guest layouts both put the current account in route context.
  const { me } = useRouteContext({ strict: false });
  const router = useRouter();
  const isChanging = useRef(false);
  const mutation = useUpdateLocale();
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const items = [
    { value: "zh-CN", label: t("language.chinese") },
    { value: "en", label: t("language.english") },
  ];
  const current = items.find((item) => item.value === i18n.language)?.label;

  async function changeLocale(value: unknown) {
    const parsed = localeSchema.safeParse(value);
    if (!parsed.success || parsed.data === i18n.language || isChanging.current) {
      return;
    }
    isChanging.current = true;
    // A new choice clears the previous failure, whether a failed save or a failed file load.
    setIsLoadFailed(false);
    mutation.reset();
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
        // The saved account replaced the cached one; rerun the layout to apply its language.
        await router.invalidate();
      } else {
        await applyLocale(i18n, parsed.data).catch(() => setIsLoadFailed(true));
      }
    } catch {
      // The mutation error is rendered below; keep the current language until a save succeeds.
    } finally {
      isChanging.current = false;
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      {mutation.isPending && (
        <output className="text-muted-foreground">{t("language.saving")}</output>
      )}
      {(mutation.isError || isLoadFailed) && (
        <p role="alert" className="text-destructive">
          {t(getRpcErrorKey(mutation.error))}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          openOnHover
          disabled={mutation.isPending}
          aria-label={t("language.current", { language: current })}
          render={
            <Button
              type="button"
              variant="ghost"
              className="h-10 gap-2 px-3 data-popup-open:bg-muted pointer-coarse:h-11"
            />
          }
        >
          <RiGlobalLine aria-hidden="true" />
          {current}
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
