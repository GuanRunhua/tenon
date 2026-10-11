import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useOptionalAppFrame } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { SettingsChoice } from "../settings-choice/settings-choice.tsx";
import { SettingsNumber } from "../settings-number/settings-number.tsx";
import { SettingsToggle } from "../settings-toggle/settings-toggle.tsx";

type Props = { change: ReturnType<typeof useChangeAppearance>; isReloadRequired: boolean };
export function LayoutSettings({ change, isReloadRequired }: Props) {
  const { t } = useTranslation(["common"]);
  const { appearance, isChanging } = useAppearance();
  const frame = useOptionalAppFrame();
  const layout = appearance.layout;
  const availability = { disabled: isReloadRequired, readOnly: isChanging };
  const continuous = { disabled: isReloadRequired, readOnly: isChanging && !change.isPreviewing };
  const id = useId();
  const choices = ["navigationMode", "tabStyle", "contentSurface", "scrollMode"] as const;
  const toggles = [
    "isSubpanelPinned",
    "tabs",
    "isMiddleClickCloseEnabled",
    "isTabRestorationEnabled",
    "breadcrumb",
    "hasBreadcrumbIcons",
    "isHeaderAndTabsFixed",
    "isFooterVisible",
    "isFooterFixed",
  ] as const;
  const numbers = [
    {
      key: "sidebarExpandedWidth",
      min: 200,
      max: 320,
      step: 8,
      eligible: frame?.applicability.sidebarDimensions,
      actual: frame?.open ? frame.geometry.sidebarWidth : undefined,
    },
    {
      key: "sidebarCollapsedWidth",
      min: 64,
      max: 96,
      step: 8,
      eligible: frame?.applicability.sidebarDimensions,
      actual: frame && !frame.open ? frame.geometry.sidebarWidth : undefined,
    },
    {
      key: "subpanelWidth",
      min: 200,
      max: 320,
      step: 8,
      eligible: frame?.applicability.subpanelDimensions,
      actual: frame?.applicability.subpanel ? frame.geometry.subpanelWidth : undefined,
    },
    {
      key: "headerHeight",
      min: 48,
      max: 80,
      step: 4,
      eligible: true,
      actual: frame?.geometry.headerHeight,
    },
    { key: "tabMaxWidth", min: 120, max: 320, step: 8, eligible: layout.tabs },
    {
      key: "tabHeight",
      min: 28,
      max: 56,
      step: 2,
      eligible: frame?.applicability.tabHeight,
      actual: frame?.applicability.tabHeight ? frame.geometry.tabHeight : undefined,
    },
    {
      key: "footerMinHeight",
      min: 32,
      max: 96,
      step: 4,
      eligible: layout.isFooterVisible,
      actual: frame?.applicability.footerDimensions ? frame.geometry.footerHeight : undefined,
    },
  ] as const;
  function isToggleEligible(key: (typeof toggles)[number]) {
    if (key === "isSubpanelPinned") {
      return Boolean(frame?.applicability.subpanelPin);
    }
    if (key === "hasBreadcrumbIcons") {
      return layout.breadcrumb;
    }
    if (key === "isHeaderAndTabsFixed") {
      return layout.scrollMode === "layout";
    }
    if (key === "isFooterFixed") {
      return layout.isFooterVisible;
    }
    if (key === "isMiddleClickCloseEnabled" || key === "isTabRestorationEnabled") {
      return layout.tabs;
    }
    return true;
  }
  function getChoiceReason(key: (typeof choices)[number]) {
    if (key === "navigationMode" && frame?.isMobile) {
      return t("settings.mobileNavigationNote");
    }
    if (key === "tabStyle" && !layout.tabs) {
      return t("settings.tabsOffNote");
    }
    return undefined;
  }
  function getNumberReason(key: (typeof numbers)[number]["key"], eligible: boolean | undefined) {
    if (!eligible) {
      if (key === "footerMinHeight") {
        return t("settings.footerHiddenNote");
      }
      if (key === "tabMaxWidth" || (key === "tabHeight" && !layout.tabs)) {
        return t("settings.tabsOffNote");
      }
      if (key === "tabHeight" && frame?.isMobile) {
        return t("settings.mobileTabsNote");
      }
      if (frame?.isMobile) {
        return t("settings.mobileDimensionsNote");
      }
      if (key === "subpanelWidth") {
        return t("settings.panelUnavailableNote");
      }
      return t("settings.sideUnavailableNote");
    }
    if (key === "tabHeight") {
      return t("settings.tabBodyNote");
    }
    return undefined;
  }
  function getToggleReason(key: (typeof toggles)[number]) {
    if (!isToggleEligible(key)) {
      if (key === "isSubpanelPinned") {
        if (frame?.isMobile) {
          return t("settings.mobileNavigationNote");
        }
        if (frame?.applicability.subpanelFloatOnly) {
          return t("settings.compactPanelNote");
        }
        return t("settings.panelUnavailableNote");
      }
      if (key === "isFooterFixed") {
        return t("settings.footerHiddenNote");
      }
      if (key === "isHeaderAndTabsFixed") {
        return t("settings.contentFixedNote");
      }
      if (key === "hasBreadcrumbIcons") {
        return t("settings.breadcrumbOffNote");
      }
      return t("settings.tabsOffNote");
    }
    if (key === "isTabRestorationEnabled") {
      return t("settings.restorationNote");
    }
    return undefined;
  }
  function renderChoice(key: (typeof choices)[number]) {
    return (
      <SettingsChoice
        key={key}
        {...availability}
        label={t(`settings.${key}`)}
        value={layout[key]}
        items={layoutPreferencesFieldsSchema.shape[key].options.map((value) => ({
          value,
          label: t(`settings.options.${value}`),
        }))}
        disabled={isReloadRequired || (key === "tabStyle" && !layout.tabs)}
        reason={getChoiceReason(key)}
        onChange={(value) =>
          void change.changeAppearance(
            { layout: { [key]: layoutPreferencesFieldsSchema.shape[key].parse(value) } },
            { kind: "immediate" },
          )
        }
      />
    );
  }
  function renderNumber(key: (typeof numbers)[number]["key"]) {
    const item = numbers.find((number) => number.key === key);
    if (!item) {
      throw new Error("Unknown layout dimension");
    }
    return (
      <SettingsNumber
        {...continuous}
        {...item}
        key={key}
        label={t(`settings.${key}`)}
        value={layout[key]}
        disabled={isReloadRequired || !item.eligible}
        reason={getNumberReason(key, item.eligible)}
        onPreview={(value) => change.previewChange({ layout: { [key]: value } })}
        onCommit={() => void change.commitPreview()}
        onAuto={
          key === "tabHeight"
            ? () =>
                void change.changeAppearance({ layout: { tabHeight: null } }, { kind: "immediate" })
            : undefined
        }
      />
    );
  }
  function renderToggle(key: (typeof toggles)[number]) {
    return (
      <SettingsToggle
        key={key}
        {...availability}
        label={t(`settings.${key}`)}
        checked={layout[key]}
        disabled={isReloadRequired || !isToggleEligible(key)}
        reason={getToggleReason(key)}
        onChange={(checked) =>
          void change.changeAppearance({ layout: { [key]: checked } }, { kind: "immediate" })
        }
      />
    );
  }
  return (
    <>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-navigation`}>
        <h3 id={`${id}-navigation`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.navigation")}
        </h3>
        {renderChoice("navigationMode")}
        {renderNumber("sidebarExpandedWidth")}
        {renderNumber("sidebarCollapsedWidth")}
        {renderNumber("subpanelWidth")}
        {renderToggle("isSubpanelPinned")}
      </section>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-header`}>
        <h3 id={`${id}-header`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.header")}
        </h3>
        {renderNumber("headerHeight")}
      </section>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-tabs`}>
        <h3 id={`${id}-tabs`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.tabs")}
        </h3>
        {renderToggle("tabs")}
        {renderChoice("tabStyle")}
        {renderNumber("tabMaxWidth")}
        {renderNumber("tabHeight")}
        {renderToggle("isMiddleClickCloseEnabled")}
        {renderToggle("isTabRestorationEnabled")}
      </section>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-content`}>
        <h3 id={`${id}-content`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.content")}
        </h3>
        {renderChoice("contentSurface")}
        {renderToggle("breadcrumb")}
        {renderToggle("hasBreadcrumbIcons")}
        {renderChoice("scrollMode")}
        {renderToggle("isHeaderAndTabsFixed")}
      </section>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-footer`}>
        <h3 id={`${id}-footer`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.footer")}
        </h3>
        {renderToggle("isFooterVisible")}
        {renderNumber("footerMinHeight")}
        {renderToggle("isFooterFixed")}
      </section>
      <section className="flex flex-col gap-4" aria-labelledby={`${id}-utilities`}>
        <h3 id={`${id}-utilities`} className="text-sm font-medium text-muted-foreground">
          {t("settings.layoutBlocks.utilities")}
        </h3>
        {(
          ["isThemeSwitchVisible", "isLanguageSwitchVisible", "isNavigationSearchVisible"] as const
        ).map((key) => (
          <SettingsToggle
            key={key}
            {...availability}
            label={t(`settings.${key}`)}
            checked={appearance[key]}
            onChange={(checked) =>
              void change.changeAppearance({ [key]: checked }, { kind: "immediate" })
            }
          />
        ))}
      </section>
    </>
  );
}
