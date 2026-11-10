import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";

import {
  useFrameGeometry,
  useOptionalAppFrame,
} from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { layoutPreferencesFieldsSchema } from "@tenon/contracts/schemas";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";
import { useSharedReasons } from "../../hooks/use-shared-reasons.ts";
import { NavigationLayoutPicker } from "../navigation-layout-picker/navigation-layout-picker.tsx";
import { SettingsChoice } from "../settings-choice/settings-choice.tsx";
import { SettingsNumber } from "../settings-number/settings-number.tsx";
import { SettingsSection } from "../settings-section/settings-section.tsx";
import { SettingsToggle } from "../settings-toggle/settings-toggle.tsx";

type LayoutSettingsProps = {
  change: ReturnType<typeof usePreferenceEditor>;
  isReloadRequired: boolean;
};
export function LayoutSettings({ change, isReloadRequired }: LayoutSettingsProps) {
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const frame = useOptionalAppFrame();
  // The sheet stays mounted while closed; only the visible panel follows the measured sizes, so a
  // sidebar move does not re-render it on every frame.
  const { isActive } = useSettingsPanel();
  const measured = useFrameGeometry(
    useShallow((geometry) =>
      isActive
        ? {
            sidebarWidth: geometry.sidebarWidth,
            isSidebarOpen: geometry.isSidebarOpen,
            subpanelWidth: geometry.subpanelWidth,
            headerHeight: geometry.headerHeight,
            tabHeight: geometry.tabHeight,
            footerHeight: geometry.footerHeight,
          }
        : undefined,
    ),
  );
  const layout = preferences.layout;
  const availability = { disabled: isReloadRequired, readOnly: isChanging };
  const continuous = { disabled: isReloadRequired, readOnly: isChanging && !change.isPreviewing };
  const choices = ["tabStyle", "contentSurface", "scrollMode"] as const;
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
      actual: frame && measured?.isSidebarOpen ? measured.sidebarWidth : undefined,
    },
    {
      key: "sidebarCollapsedWidth",
      min: 64,
      max: 96,
      step: 8,
      eligible: frame?.applicability.sidebarDimensions,
      actual: frame && measured && !measured.isSidebarOpen ? measured.sidebarWidth : undefined,
    },
    {
      key: "subpanelWidth",
      min: 200,
      max: 320,
      step: 8,
      eligible: frame?.applicability.subpanelDimensions,
      actual: frame?.applicability.subpanel ? measured?.subpanelWidth : undefined,
    },
    {
      key: "headerHeight",
      min: 48,
      max: 80,
      step: 4,
      eligible: true,
      actual: frame ? measured?.headerHeight : undefined,
    },
    { key: "tabMaxWidth", min: 120, max: 320, step: 8, eligible: layout.tabs },
    {
      key: "tabHeight",
      min: 28,
      max: 56,
      step: 2,
      eligible: frame?.applicability.tabHeight,
      actual: frame?.applicability.tabHeight ? measured?.tabHeight : undefined,
    },
    {
      key: "footerMinHeight",
      min: 32,
      max: 96,
      step: 4,
      eligible: layout.isFooterVisible,
      actual: frame?.applicability.footerDimensions ? measured?.footerHeight : undefined,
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
    return undefined;
  }
  function dimensionReason(key: (typeof numbers)[number]["key"]) {
    return getNumberReason(key, numbers.find((item) => item.key === key)?.eligible);
  }
  const reasons = useSharedReasons([
    {
      sidebarExpandedWidth: dimensionReason("sidebarExpandedWidth"),
      sidebarCollapsedWidth: dimensionReason("sidebarCollapsedWidth"),
      subpanelWidth: dimensionReason("subpanelWidth"),
      isSubpanelPinned: getToggleReason("isSubpanelPinned"),
    },
    { headerHeight: dimensionReason("headerHeight") },
    {
      tabs: getToggleReason("tabs"),
      tabStyle: getChoiceReason("tabStyle"),
      tabMaxWidth: dimensionReason("tabMaxWidth"),
      tabHeight: dimensionReason("tabHeight"),
      isMiddleClickCloseEnabled: getToggleReason("isMiddleClickCloseEnabled"),
      isTabRestorationEnabled: getToggleReason("isTabRestorationEnabled"),
    },
    {
      contentSurface: getChoiceReason("contentSurface"),
      breadcrumb: getToggleReason("breadcrumb"),
      hasBreadcrumbIcons: getToggleReason("hasBreadcrumbIcons"),
      scrollMode: getChoiceReason("scrollMode"),
      isHeaderAndTabsFixed: getToggleReason("isHeaderAndTabsFixed"),
    },
    {
      isFooterVisible: getToggleReason("isFooterVisible"),
      footerMinHeight: dimensionReason("footerMinHeight"),
      isFooterFixed: getToggleReason("isFooterFixed"),
    },
  ]);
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
        {...reasons[key]}
        onChange={(value) =>
          void change.update(
            { layout: { [key]: layoutPreferencesFieldsSchema.shape[key].parse(value) } },
            { kind: "immediate" },
          )
        }
      />
    );
  }
  const defaultTabHeight = layout.tabStyle === "browser" ? 40 : 34;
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
        {...reasons[key]}
        note={key === "tabHeight" ? t("settings.tabBodyNote") : undefined}
        defaultValue={key === "tabHeight" ? defaultTabHeight : undefined}
        onPreview={(value) => change.preview({ layout: { [key]: value } })}
        onCommit={() => void change.commit()}
        onAuto={
          key === "tabHeight"
            ? () => void change.update({ layout: { tabHeight: null } }, { kind: "immediate" })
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
        {...reasons[key]}
        note={key === "isTabRestorationEnabled" ? t("settings.restorationNote") : undefined}
        onChange={(checked) =>
          void change.update({ layout: { [key]: checked } }, { kind: "immediate" })
        }
      />
    );
  }
  return (
    <>
      <SettingsSection title={t("settings.navigationMode")}>
        <NavigationLayoutPicker change={change} isReloadRequired={isReloadRequired} />
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.side")}>
        {renderNumber("sidebarExpandedWidth")}
        {renderNumber("sidebarCollapsedWidth")}
        {renderNumber("subpanelWidth")}
        {renderToggle("isSubpanelPinned")}
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.header")}>
        {renderNumber("headerHeight")}
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.tabs")}>
        {renderToggle("tabs")}
        {renderChoice("tabStyle")}
        {renderNumber("tabMaxWidth")}
        {renderNumber("tabHeight")}
        {renderToggle("isMiddleClickCloseEnabled")}
        {renderToggle("isTabRestorationEnabled")}
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.content")}>
        {renderChoice("contentSurface")}
        {renderToggle("breadcrumb")}
        {renderToggle("hasBreadcrumbIcons")}
        {renderChoice("scrollMode")}
        {renderToggle("isHeaderAndTabsFixed")}
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.footer")}>
        {renderToggle("isFooterVisible")}
        {renderNumber("footerMinHeight")}
        {renderToggle("isFooterFixed")}
      </SettingsSection>
      <SettingsSection title={t("settings.layoutBlocks.utilities")}>
        {(
          ["isThemeSwitchVisible", "isLanguageSwitchVisible", "isNavigationSearchVisible"] as const
        ).map((key) => (
          <SettingsToggle
            key={key}
            {...availability}
            label={t(`settings.${key}`)}
            checked={preferences.layout[key]}
            onChange={(checked) =>
              void change.update({ layout: { [key]: checked } }, { kind: "immediate" })
            }
          />
        ))}
      </SettingsSection>
    </>
  );
}
