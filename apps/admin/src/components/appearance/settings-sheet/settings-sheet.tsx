import { Radio } from "@base-ui/react/radio";
import {
  RiCheckLine,
  RiCloseLine,
  RiComputerLine,
  RiMoonLine,
  RiSettings3Line,
  RiSunLine,
} from "@remixicon/react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { RadioGroup, RadioGroupItem } from "#/components/ui/radio-group.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Slider } from "#/components/ui/slider.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { resolveDarkTheme } from "#/lib/instances/appearance.instance.ts";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { getAppearanceResetPatch, getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import {
  layoutPreferencesSchema,
  themeModeSchema,
  themeProfileSchema,
} from "@tenon/contracts/schemas";

import { BrandColorField } from "./brand-color-field.tsx";

const THEME_ICONS = { light: RiSunLine, dark: RiMoonLine, system: RiComputerLine };
const THEME_BUNDLE_FIELDS = [
  "themeProfile",
  "brandColor",
  "infoColor",
  "successColor",
  "warningColor",
  "errorColor",
  "radius",
] as const;

// Enter the modal before Base UI hides the focused gear; its deferred initial focus then selects Close.
function focusSettingsOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}

// The circle grows into dark and shrinks into light; a mode that keeps the theme changes instantly.
function getThemeTransitionKind(nextDark: boolean, isDark: boolean) {
  if (nextDark === isDark) {
    return "immediate";
  }
  return nextDark ? "expand" : "shrink";
}

// A completion failure follows an acknowledged write: the value is saved, only the page update failed.
function getSaveStatus(isChanging: boolean, failure: AppearanceFailure | undefined) {
  if (isChanging) {
    return "settings.saving";
  }
  if (failure?.kind === "completion") {
    return "settings.savedNeedsReload";
  }
  if (failure) {
    return "settings.saveFailed";
  }
  return "settings.saved";
}

// The panel stays mounted above its portal so closing it can flush the current valid preview.
export function SettingsSheet() {
  const { t } = useTranslation(["common"]);
  const { appearance, isDark, isChanging, failure } = useAppearance();
  const change = useChangeAppearance();
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const themeGroupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isReloadRequired = Boolean(failure && failure.kind !== "rejected");
  // Saving makes controls read-only without blurring focus; only recovery and unavailable options disable them.
  const isContinuousReadOnly = isChanging && !change.isPreviewing;
  const saveStatus = getSaveStatus(isChanging, failure);
  const themePreset = getThemePresetPatch(appearance.themeProfile);
  const isThemeCustomized = THEME_BUNDLE_FIELDS.some(
    (field) => appearance[field] !== themePreset[field],
  );

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) {
          void change.commitPreview();
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <SheetTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("settings.title")}
                  className="size-9 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                />
              }
            />
          }
        >
          <RiSettings3Line aria-hidden="true" className="size-4.5" />
        </TooltipTrigger>
        <TooltipContent>{t("settings.title")}</TooltipContent>
      </Tooltip>
      <SheetContent
        render={<div ref={focusSettingsOnMount} tabIndex={-1} />}
        showCloseButton={false}
        initialFocus={closeRef}
        className="settings-sheet"
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-5 pr-2.5">
          <SheetTitle className="font-semibold tracking-[-0.015em]">
            {t("settings.title")}
          </SheetTitle>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                aria-label={t("settings.close")}
              />
            }
          >
            <RiCloseLine aria-hidden="true" className="size-4.5" />
          </SheetClose>
        </div>
        <FormPresentation className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-5">
          <SheetDescription>{t("settings.note")}</SheetDescription>
          <section className="flex flex-col gap-4" aria-labelledby={`${id}-appearance`}>
            <h3 id={`${id}-appearance`} className="text-xs font-medium text-muted-foreground">
              {t("settings.appearance")}
            </h3>
            <FormField label={t("settings.presetTheme")} required={false} isGroup>
              <div className="grid grid-cols-2 gap-2">
                {themeProfileSchema.options.map((profile) => {
                  const isSelected = profile === appearance.themeProfile;
                  return (
                    <Button
                      key={profile}
                      type="button"
                      variant="outline"
                      aria-labelledby={`${id}-preset-${profile}`}
                      aria-describedby={`${id}-preset-${profile}-description`}
                      aria-pressed={isSelected}
                      disabled={isReloadRequired}
                      aria-disabled={isChanging || isReloadRequired}
                      className={cn(
                        "h-auto min-h-[44px] items-start justify-start gap-2 px-3 py-3 text-start whitespace-normal",
                        isSelected &&
                          "border-brand bg-brand-soft hover:bg-brand-soft dark:border-brand dark:bg-brand-soft dark:hover:bg-brand-soft",
                      )}
                      onClick={() => {
                        if (!isChanging && !isReloadRequired) {
                          void change.applyThemePreset(profile);
                        }
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span id={`${id}-preset-${profile}`} className="block font-medium">
                          {t(`settings.themePresets.${profile}.name`)}
                        </span>
                        <span
                          id={`${id}-preset-${profile}-description`}
                          className="mt-1 block text-xs font-normal text-muted-foreground"
                        >
                          {t(`settings.themePresets.${profile}.description`)}
                        </span>
                      </span>
                      {isSelected && <RiCheckLine aria-hidden="true" className="size-4 shrink-0" />}
                    </Button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {t("settings.currentTheme", {
                  name: t(`settings.themePresets.${appearance.themeProfile}.name`),
                })}
                {isThemeCustomized && ` · ${t("settings.themeCustomized")}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {isThemeCustomized ? t("settings.reapplyTheme") : t("settings.presetThemeNote")}
              </p>
            </FormField>
            <FormField
              label={t("settings.themeMode")}
              labelId={`${id}-theme`}
              required={false}
              isGroup
            >
              <RadioGroup
                ref={themeGroupRef}
                className="settings-segment"
                aria-labelledby={`${id}-theme`}
                value={appearance.themeMode}
                disabled={isReloadRequired}
                readOnly={isChanging}
                aria-disabled={isChanging || isReloadRequired}
                onValueChange={(value) => {
                  const mode = themeModeSchema.parse(value);
                  const nextDark = resolveDarkTheme(mode);
                  // Base UI can target its sibling hidden input; anchor pointer and keyboard changes to the chosen option.
                  const bounds = themeGroupRef.current
                    ?.querySelector(`[data-theme-mode="${mode}"]`)
                    ?.getBoundingClientRect();
                  void change.changeAppearance(
                    { themeMode: mode },
                    {
                      kind: getThemeTransitionKind(nextDark, isDark),
                      origin: bounds
                        ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
                        : undefined,
                    },
                  );
                }}
              >
                {themeModeSchema.options.map((mode) => {
                  const Icon = THEME_ICONS[mode];
                  return (
                    <Radio.Root
                      key={mode}
                      value={mode}
                      data-theme-mode={mode}
                      nativeButton
                      render={
                        <button
                          type="button"
                          data-form-action=""
                          aria-label={t(`appearance.${mode}`)}
                        />
                      }
                    >
                      <Icon aria-hidden="true" className="size-4" />
                      {t(`appearance.${mode}`)}
                    </Radio.Root>
                  );
                })}
              </RadioGroup>
            </FormField>
            <BrandColorField
              {...change}
              isReloadRequired={isReloadRequired}
              isContinuousReadOnly={isContinuousReadOnly}
            />
          </section>
          <section className="flex flex-col gap-4" aria-labelledby={`${id}-layout`}>
            <h3 id={`${id}-layout`} className="text-xs font-medium text-muted-foreground">
              {t("settings.layout")}
            </h3>
            {(["tabs", "breadcrumb"] as const).map((key) => (
              <FormField
                key={key}
                label={t(`settings.${key}`)}
                labelId={`${id}-${key}-label`}
                required={false}
              >
                <Switch
                  id={`${id}-${key}`}
                  nativeButton
                  render={<button type="button" aria-labelledby={`${id}-${key}-label`} />}
                  checked={appearance.layout[key]}
                  disabled={isReloadRequired}
                  readOnly={isChanging}
                  aria-disabled={isChanging || isReloadRequired}
                  className="settings-switch"
                  onCheckedChange={(checked) =>
                    void change.changeAppearance(
                      { layout: { [key]: checked } },
                      { kind: "immediate" },
                    )
                  }
                />
              </FormField>
            ))}
            <FormField
              label={t("settings.tabStyle")}
              labelId={`${id}-style`}
              required={false}
              isGroup
            >
              <RadioGroup
                className="settings-segment"
                aria-labelledby={`${id}-style`}
                value={appearance.layout.tabStyle}
                disabled={!appearance.layout.tabs || isReloadRequired}
                readOnly={isChanging}
                aria-disabled={!appearance.layout.tabs || isChanging || isReloadRequired}
                onValueChange={(value) =>
                  void change.changeAppearance(
                    { layout: { tabStyle: layoutPreferencesSchema.shape.tabStyle.parse(value) } },
                    { kind: "immediate" },
                  )
                }
              >
                {layoutPreferencesSchema.shape.tabStyle.unwrap().options.map((style) => (
                  <Radio.Root
                    key={style}
                    value={style}
                    nativeButton
                    render={
                      <button
                        type="button"
                        data-form-action=""
                        aria-label={t(`settings.${style}`)}
                      />
                    }
                  >
                    {t(`settings.${style}`)}
                  </Radio.Root>
                ))}
              </RadioGroup>
            </FormField>
            <FormField
              label={t("settings.contentSurface")}
              labelId={`${id}-surface`}
              required={false}
              isGroup
            >
              {/* Independent of tabs: the panel surface keeps its content panel with tabs off. */}
              <RadioGroup
                className="settings-segment"
                aria-labelledby={`${id}-surface`}
                value={appearance.layout.contentSurface}
                disabled={isReloadRequired}
                readOnly={isChanging}
                aria-disabled={isChanging || isReloadRequired}
                onValueChange={(value) =>
                  void change.changeAppearance(
                    {
                      layout: {
                        contentSurface: layoutPreferencesSchema.shape.contentSurface.parse(value),
                      },
                    },
                    { kind: "immediate" },
                  )
                }
              >
                {layoutPreferencesSchema.shape.contentSurface.unwrap().options.map((surface) => (
                  <Radio.Root
                    key={surface}
                    value={surface}
                    nativeButton
                    render={
                      <button
                        type="button"
                        data-form-action=""
                        aria-label={t(`settings.${surface}`)}
                      />
                    }
                  >
                    {t(`settings.${surface}`)}
                  </Radio.Root>
                ))}
              </RadioGroup>
            </FormField>
            <FormField
              label={t("settings.tabMaxWidth")}
              labelId={`${id}-width`}
              required={false}
              isGroup
            >
              <div className="flex items-center justify-between gap-3">
                {/* The slider announces its own value; a live output would announce each step twice. */}
                <output aria-live="off" className="text-xs text-muted-foreground tabular-nums">
                  {t("settings.widthValue", { width: appearance.layout.tabMaxWidth })}
                </output>
              </div>
              <Slider
                className="settings-slider"
                aria-labelledby={`${id}-width`}
                value={[appearance.layout.tabMaxWidth]}
                min={120}
                max={320}
                step={8}
                // Base UI's default large step of 10 would leave the contract's 8px grid.
                largeStep={40}
                disabled={!appearance.layout.tabs || isReloadRequired}
                aria-disabled={!appearance.layout.tabs || isContinuousReadOnly || isReloadRequired}
                onValueChange={(value) => {
                  const width = Array.isArray(value) ? value[0] : value;
                  if (typeof width === "number") {
                    change.previewChange({ layout: { tabMaxWidth: width } });
                  }
                }}
                onValueCommitted={() => void change.commitPreview()}
              />
            </FormField>
            <FormField
              label={t("settings.pageTransition")}
              labelId={`${id}-transition`}
              required={false}
              isGroup
            >
              <RadioGroup
                className="grid grid-cols-2 gap-2"
                aria-labelledby={`${id}-transition`}
                value={appearance.layout.pageTransition}
                disabled={isReloadRequired}
                readOnly={isChanging}
                aria-disabled={isChanging || isReloadRequired}
                onValueChange={(value) =>
                  void change.changeAppearance(
                    {
                      layout: {
                        pageTransition: layoutPreferencesSchema.shape.pageTransition.parse(value),
                      },
                    },
                    { kind: "immediate" },
                  )
                }
              >
                {layoutPreferencesSchema.shape.pageTransition.unwrap().options.map((transition) => (
                  <label
                    key={transition}
                    htmlFor={`${id}-${transition}`}
                    className="settings-radio-card"
                  >
                    <RadioGroupItem
                      id={`${id}-${transition}`}
                      value={transition}
                      className="focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span>{t(`settings.${transition}`)}</span>
                  </label>
                ))}
              </RadioGroup>
            </FormField>
          </section>
        </FormPresentation>
        <FormPresentation className="flex shrink-0 items-center justify-between gap-3 border-t px-5 py-3.5">
          <output className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {saveStatus === "settings.saved" && (
              <RiCheckLine aria-hidden="true" className="size-4" />
            )}
            {t(saveStatus)}
          </output>
          {isReloadRequired ? (
            <Button
              type="button"
              variant="outline"
              data-form-action=""
              className="h-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              onClick={() => window.location.reload()}
            >
              {t("navigation.reload")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              aria-disabled={isChanging}
              data-form-action=""
              className="h-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              onClick={() =>
                void change.changeAppearance(getAppearanceResetPatch(), { kind: "fade" })
              }
            >
              {t("settings.reset")}
            </Button>
          )}
        </FormPresentation>
      </SheetContent>
    </Sheet>
  );
}
