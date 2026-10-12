import { Tabs } from "@base-ui/react/tabs";
import { RiCheckLine, RiCloseLine, RiSettings3Line } from "@remixicon/react";
import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { SegmentItem } from "#/components/form/segment/components/segment-item/segment-item.tsx";
import { Segment } from "#/components/form/segment/segment.tsx";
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
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import type { AppearanceFailure } from "#/lib/instances/appearance.instance.ts";
import { getAppearanceResetPatch } from "#/lib/utils/appearance-patch.util.ts";

import { AppearanceSettings } from "./components/appearance-settings/appearance-settings.tsx";
import { FormSettings } from "./components/form-settings/form-settings.tsx";
import { GeneralSettings } from "./components/general-settings/general-settings.tsx";
import { LayoutSettings } from "./components/layout-settings/layout-settings.tsx";
import { PresetSettings } from "./components/preset-settings/preset-settings.tsx";
import { SETTINGS_SHEET_PRESENTATION } from "./constants/settings-sheet.constants.ts";
import { SettingsPanelContext } from "./hooks/use-settings-panel.ts";

// Enter the modal before Base UI hides the focused gear; its deferred initial focus then selects Close.
function focusSettingsOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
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

// The Sheet owns mounted groups, browse positions, draft acknowledgements and reset/recovery.
export function SettingsSheet() {
  const { t } = useTranslation(["common"]);
  const { isChanging, failure } = useAppearance();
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
  const closeRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isReloadRequired = Boolean(failure && failure.kind !== "rejected");
  const saveStatus = getSaveStatus(isChanging, failure);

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
      onOpenChange={(open, details) => {
        // View Transition rendering suppression retargets pointer hits to the document root.
        // Cancel that synthetic outside press without blocking explicit modal dismissal.
        if (
          !open &&
          details.reason === "outside-press" &&
          ["expand", "shrink", "fade"].includes(document.documentElement.dataset.vt ?? "") &&
          details.event.target === document.documentElement
        ) {
          details.cancel();
          return;
        }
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
          <Tabs.List
            render={<Segment />}
            className="settings-group-list"
            aria-label={t("settings.groups")}
          >
            {(["appearance", "layout", "form", "general", "presets"] as const).map((value) => (
              <Tabs.Tab
                key={value}
                value={value}
                className="settings-group-tab"
                render={(props, state) => <SegmentItem {...props} selected={state.active} />}
              >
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
              <SettingsPanelContext.Provider
                value={{
                  isActive: isOpen && group === value,
                  identity,
                  generalDraftEpoch,
                  colorDraftEpoch,
                }}
              >
                <FormPresentation
                  profile={SETTINGS_SHEET_PRESENTATION}
                  className="settings-group-body flex flex-col gap-5 p-5"
                >
                  {value === "appearance" && (
                    <AppearanceSettings
                      change={change}
                      isReloadRequired={isReloadRequired}
                      draftEpoch={colorDraftEpoch}
                    />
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
                    <PresetSettings isReloadRequired={isReloadRequired} applyPreset={applyPreset} />
                  )}
                </FormPresentation>
              </SettingsPanelContext.Provider>
            </Tabs.Panel>
          ))}
        </Tabs.Root>
        <FormPresentation
          profile={SETTINGS_SHEET_PRESENTATION}
          className="flex shrink-0 items-center justify-between gap-3 border-t px-5 py-3.5"
        >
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
