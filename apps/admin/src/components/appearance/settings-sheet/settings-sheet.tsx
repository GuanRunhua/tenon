import { Radio } from "@base-ui/react/radio";
import { Tabs } from "@base-ui/react/tabs";
import {
  RiCheckLine,
  RiCloseLine,
  RiComputerLine,
  RiMoonLine,
  RiSettings3Line,
  RiSunLine,
} from "@remixicon/react";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { useOptionalAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { getAccountCacheIdentity, getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getAppearanceSnapshot, resolveDarkTheme } from "#/lib/instances/appearance.instance.ts";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { getAppearanceResetPatch, getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { themeModeSchema, themeProfileSchema } from "@tenon/contracts/schemas";

import { BrandColorField } from "./brand-color-field.tsx";
import { FormSettings } from "./components/form-settings/form-settings.tsx";
import { GeneralSettings } from "./components/general-settings/general-settings.tsx";
import { LayoutSettings } from "./components/layout-settings/layout-settings.tsx";
import { SettingsNumber } from "./components/settings-number/settings-number.tsx";
import { SettingsToggle } from "./components/settings-toggle/settings-toggle.tsx";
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

export function SettingsSheet() {
  const { t } = useTranslation(["common"]);
  const { appearance, isDark, isChanging, failure } = useAppearance();
  const change = useChangeAppearance();
  const frame = useOptionalAppFrame();
  const queryClient = useQueryClient();
  const groupPanels = useRef<Record<string, HTMLDivElement | null>>({});
  const groupScroll = useRef<Record<string, number>>({});
  const scrollIdentity = useRef<object | undefined>(undefined);
  const { identity } = useCurrentAccount();
  const [previousIdentity, setPreviousIdentity] = useState(identity);
  const [colorDraftEpoch, setColorDraftEpoch] = useState(0);
  const [generalDraftEpoch, setGeneralDraftEpoch] = useState(0);
  const [group, setGroup] = useState("appearance");
  const [isResetOpen, setIsResetOpen] = useState(false);
  if (previousIdentity !== identity) {
    setPreviousIdentity(identity);
    setColorDraftEpoch((epoch) => epoch + 1);
    setGeneralDraftEpoch((epoch) => epoch + 1);
    setIsResetOpen(false);
    setGroup("appearance");
  }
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

  useLayoutEffect(() => {
    if (scrollIdentity.current !== identity) {
      scrollIdentity.current = identity;
      groupScroll.current = {};
      for (const panel of Object.values(groupPanels.current)) {
        if (panel) {
          panel.scrollTop = 0;
        }
      }
    }
    const panel = groupPanels.current[group];
    if (isOpen && panel) {
      panel.scrollTop = groupScroll.current[group] ?? 0;
    }
  }, [group, isOpen, identity]);
  function isAcknowledgedOwner(identity: object | undefined, accountId: string | undefined) {
    const current = getAppearanceSnapshot();
    return Boolean(
      identity &&
      accountId &&
      getAccountCacheIdentity(queryClient) === identity &&
      getCachedAccount(queryClient)?.id === accountId &&
      current.canSave &&
      current.accountId === accountId,
    );
  }
  async function applyPreset(profile: Parameters<typeof change.applyThemePreset>[0]) {
    const identity = getAccountCacheIdentity(queryClient);
    const accountId = getCachedAccount(queryClient)?.id;
    const acknowledged = await change.applyThemePreset(profile);
    if (acknowledged && isAcknowledgedOwner(identity, accountId)) {
      setColorDraftEpoch((epoch) => epoch + 1);
    }
  }
  async function resetAppearance() {
    const identity = getAccountCacheIdentity(queryClient);
    const accountId = getCachedAccount(queryClient)?.id;
    const acknowledged = await change.changeAppearance(getAppearanceResetPatch(), { kind: "fade" });
    if (acknowledged && isAcknowledgedOwner(identity, accountId)) {
      setColorDraftEpoch((epoch) => epoch + 1);
      setGeneralDraftEpoch((epoch) => epoch + 1);
      frame?.resetWideCollapse();
      setIsResetOpen(false);
    }
  }
  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          const panel = groupPanels.current[group];
          if (panel) {
            groupScroll.current[group] = panel.scrollTop;
          }
        }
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
        render={
          <div ref={isOpen ? focusSettingsOnMount : undefined} tabIndex={-1} inert={!isOpen} />
        }
        keepMounted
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
        <SheetDescription className="sr-only">{t("settings.note")}</SheetDescription>
        <Tabs.Root
          value={group}
          onValueChange={(value) => {
            if (typeof value === "string") {
              const panel = groupPanels.current[group];
              if (panel) {
                groupScroll.current[group] = panel.scrollTop;
              }
              setGroup(value);
            }
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Tabs.List className="settings-group-list" aria-label={t("settings.groups")}>
            {(["appearance", "layout", "form", "general", "presets"] as const).map((value) => (
              <Tabs.Tab key={value} value={value} className="settings-group-tab">
                {t(`settings.${value}`)}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {(["appearance", "layout", "form", "general", "presets"] as const).map((value) => (
            <Tabs.Panel
              key={value}
              value={value}
              keepMounted
              ref={(element) => {
                groupPanels.current[value] = element;
              }}
              onScroll={(event) => {
                if (isOpen && group === value) {
                  groupScroll.current[value] = event.currentTarget.scrollTop;
                }
              }}
              hidden={group !== value}
              inert={group !== value}
              className="settings-group-panel"
              tabIndex={-1}
            >
              <FormPresentation className="flex flex-col gap-5 p-5">
                {value === "appearance" && (
                  <>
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
                                ? {
                                    x: bounds.x + bounds.width / 2,
                                    y: bounds.y + bounds.height / 2,
                                  }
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

                    <SettingsNumber
                      label={t("settings.fontSize")}
                      value={appearance.fontSize}
                      actual={
                        typeof document === "undefined"
                          ? undefined
                          : Number.parseFloat(
                              getComputedStyle(document.documentElement).fontSize,
                            ) || undefined
                      }
                      min={14}
                      max={20}
                      step={1}
                      disabled={isReloadRequired}
                      readOnly={isContinuousReadOnly}
                      onPreview={(value) => change.previewChange({ fontSize: value })}
                      onCommit={() => void change.commitPreview()}
                      onAuto={() =>
                        void change.changeAppearance({ fontSize: null }, { kind: "immediate" })
                      }
                      reason={t("settings.fontSizeNote")}
                    />
                    <SettingsNumber
                      label={t("settings.radius")}
                      value={appearance.radius}
                      min={0}
                      max={16}
                      step={2}
                      disabled={isReloadRequired}
                      readOnly={isContinuousReadOnly}
                      onPreview={(value) => change.previewChange({ radius: value })}
                      onCommit={() => void change.commitPreview()}
                    />
                    {(
                      [
                        "isColorRecommendationEnabled",
                        "isInfoFollowingPrimary",
                        "isGrayscaleEnabled",
                        "isDarkSidebarEnabled",
                      ] as const
                    ).map((key) => (
                      <SettingsToggle
                        key={key}
                        label={t(`settings.${key}`)}
                        checked={appearance[key]}
                        disabled={
                          isReloadRequired ||
                          (key === "isDarkSidebarEnabled" && !frame?.applicability.darkSidebar)
                        }
                        readOnly={isChanging}
                        reason={
                          key === "isDarkSidebarEnabled" && !frame?.applicability.darkSidebar
                            ? t(
                                isDark
                                  ? "settings.darkSidebarThemeNote"
                                  : "settings.darkSidebarRegionNote",
                              )
                            : undefined
                        }
                        onChange={(checked) =>
                          void change.changeAppearance({ [key]: checked }, { kind: "immediate" })
                        }
                      />
                    ))}
                    {(
                      [
                        "brandColor",
                        "infoColor",
                        "successColor",
                        "warningColor",
                        "errorColor",
                      ] as const
                    ).map((colorKey) => (
                      <BrandColorField
                        key={colorKey}
                        colorKey={colorKey}
                        draftEpoch={colorDraftEpoch}
                        {...change}
                        isReloadRequired={isReloadRequired}
                        isContinuousReadOnly={isContinuousReadOnly}
                        isUnavailable={
                          colorKey === "infoColor" && appearance.isInfoFollowingPrimary
                        }
                      />
                    ))}
                  </>
                )}
                {value === "layout" && (
                  <LayoutSettings change={change} isReloadRequired={isReloadRequired} />
                )}
                {value === "form" && (
                  <FormSettings change={change} isReloadRequired={isReloadRequired} />
                )}
                {value === "general" && (
                  <GeneralSettings
                    change={change}
                    isReloadRequired={isReloadRequired}
                    draftEpoch={generalDraftEpoch}
                  />
                )}
                {value === "presets" && (
                  <>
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
                                  void applyPreset(profile);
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
                              {isSelected && (
                                <RiCheckLine aria-hidden="true" className="size-4 shrink-0" />
                              )}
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
                        {isThemeCustomized
                          ? t("settings.reapplyTheme")
                          : t("settings.presetThemeNote")}
                      </p>
                    </FormField>
                  </>
                )}
              </FormPresentation>
            </Tabs.Panel>
          ))}
        </Tabs.Root>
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
              onClick={() => {
                if (!isChanging) {
                  setIsResetOpen(true);
                }
              }}
            >
              {t("settings.reset")}
            </Button>
          )}
        </FormPresentation>
      </SheetContent>
      <AlertDialog open={isResetOpen} onOpenChange={setIsResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.confirmReset")}</AlertDialogTitle>
            <AlertDialogDescription>{t("settings.confirmResetNote")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isChanging || isReloadRequired}
              onClick={() => void resetAppearance()}
            >
              {t("settings.reset")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
