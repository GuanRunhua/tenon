import { RiGlobalLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { LocaleChangeProvider } from "#/components/locale/locale-change-provider/locale-change-provider.tsx";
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
import { FORM_CONTROL_CLASS } from "#/components/ui/input.tsx";
import { useOptionalLocaleChange } from "#/hooks/use-locale-change.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

type LanguageSelectorProps = { isCompact?: boolean; isLabelVisible?: boolean };
// Signed-in consumers use the frame owner; the guest layout retains its original local wrapper.
export function LanguageSelector(props: LanguageSelectorProps) {
  const owner = useOptionalLocaleChange();
  return owner ? (
    <LanguageControl {...props} />
  ) : (
    <LocaleChangeProvider>
      <LanguageControl {...props} />
    </LocaleChangeProvider>
  );
}
function LanguageControl({ isCompact = false, isLabelVisible = false }: LanguageSelectorProps) {
  const owner = useOptionalLocaleChange();
  const { t, i18n } = useTranslation(["common"]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  if (!owner) {
    throw new Error("Language selector requires its locale owner");
  }
  const items = [
    { value: "zh-CN", label: t("language.chinese") },
    { value: "en", label: t("language.english") },
  ];
  const current = items.find((item) => item.value === i18n.language)?.label;
  const { errorMessage } = owner;
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      {owner.isBusy && <output className="sr-only">{t("language.saving")}</output>}
      <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <DropdownMenuTrigger
          openOnHover
          disabled={owner.isBusy}
          aria-label={t("language.current", { language: current })}
          aria-busy={owner.isBusy}
          render={
            <Button
              type="button"
              data-form-control={isLabelVisible ? "" : undefined}
              variant="ghost"
              className={cn(
                isLabelVisible
                  ? [
                      // The labelled selector sits in the Settings form and takes its control recipe.
                      "h-(--form-control-box-height,--spacing(10)) gap-2 px-3 py-(--form-control-padding-block,0px) text-(length:--form-control-font-size,var(--text-sm))/(--text-sm--line-height) [--button-min-height:var(--form-control-min-height)]",
                      "border-(--form-control-border,transparent) bg-(--form-control-background,transparent) hover:bg-(--form-control-background,var(--muted)) aria-expanded:bg-(--form-control-background,var(--muted)) dark:hover:bg-(--form-control-background,color-mix(in_oklab,var(--muted)_50%,transparent))",
                      FORM_CONTROL_CLASS,
                    ]
                  : "size-10 p-0 data-popup-open:bg-muted pointer-coarse:size-11",
                isCompact && "size-9",
              )}
            />
          }
        >
          <RiGlobalLine aria-hidden="true" />
          {isLabelVisible && current}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className={cn("w-auto max-w-[calc(100vw-2rem)] min-w-36", errorMessage && "w-72")}
        >
          <DropdownMenuRadioGroup
            aria-label={t("language.label")}
            value={i18n.language}
            onValueChange={(value) =>
              void owner.changeLocale(value).then((result) => {
                if (result === "completed" || result === "cancelled") {
                  setIsMenuOpen(false);
                }
                if (result === "failed") {
                  setIsMenuOpen(true);
                }
              })
            }
          >
            {items.map((item) => (
              <DropdownMenuRadioItem
                key={item.value}
                value={item.value}
                closeOnClick={false}
                disabled={owner.isBusy || owner.isReadOnly}
                className="min-h-9 pointer-coarse:min-h-11 data-checked:font-medium data-checked:text-tn-brand-solid"
              >
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {!isLabelVisible && errorMessage && (
            <>
              <DropdownMenuSeparator />
              <div role="alert" className="px-2 py-2 text-sm whitespace-normal text-tn-error-fg">
                <p>{errorMessage}</p>
                {owner.hasErrorReference && <ErrorReference error={owner.error} />}
              </div>
              {owner.isReloadRequired && (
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
      {isLabelVisible && errorMessage && (
        <div className="w-full text-sm text-tn-error-fg" role="alert">
          <p>{errorMessage}</p>
          {owner.hasErrorReference && <ErrorReference error={owner.error} />}
          {owner.isReloadRequired && (
            <Button
              type="button"
              variant="outline"
              className="mt-2 pointer-coarse:min-h-11"
              onClick={() => window.location.reload()}
            >
              {t("navigation.reload")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
