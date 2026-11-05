import { useContext } from "react";
import { useTranslation } from "react-i18next";

import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "#/components/ui/context-menu.tsx";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { usePageTabs, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import type { PageTabView, TabCloseMode } from "#/lib/types/tabs.types.ts";
import { getTabActivateSelector } from "#/lib/utils/tabs-router.util.ts";
import { getTabsToClose } from "#/lib/utils/tabs.util.ts";

type TabMenuProps = {
  tab: PageTabView;
  anchor: HTMLElement | undefined;
  // The control that opened the menu from the keyboard, which regains focus when it closes.
  opener: HTMLElement | undefined;
};
type TabMenuItemsProps = { tab: PageTabView };

const CLOSE_ITEMS: readonly {
  mode: TabCloseMode;
  label: "close" | "closeOthers" | "closeLeft" | "closeRight" | "closeAll";
}[] = [
  { mode: "one", label: "close" },
  { mode: "others", label: "closeOthers" },
  { mode: "left", label: "closeLeft" },
  { mode: "right", label: "closeRight" },
  { mode: "all", label: "closeAll" },
];

// Base UI defers initial focus to a frame; move into the modal before it hides the focused trigger.
function focusMenuOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}

// Every input method invokes the same guarded operations; Home remains available in all menu scopes.
export function TabMenu({ tab, anchor, opener }: TabMenuProps) {
  const guard = useContext(PageGuardContext);
  const tabs = usePageTabsStore();
  // A closing tab may disappear before the popup finishes; never focus its detached trigger.
  function restoreFocus() {
    // A dialog opened by a menu action owns focus through its own close lifecycle, including the
    // tab store's close prompt, which can still be mounting.
    if (
      guard?.isConfirming() ||
      tabs.getState().isConfirming() ||
      document.activeElement?.matches("h1") ||
      document.activeElement?.closest('[role="dialog"], [role="alertdialog"]') ||
      document.querySelector('[role="dialog"][data-open], [role="alertdialog"][data-open]')
    ) {
      return false;
    }
    if (opener?.isConnected && opener.closest('[data-present="true"]')) {
      return opener;
    }
    return (
      document.querySelector<HTMLElement>(getTabActivateSelector(tab.path)) ??
      document.querySelector<HTMLElement>(`${getTabActivateSelector()}[aria-current="page"]`) ??
      document.querySelector<HTMLElement>(getTabActivateSelector())
    );
  }

  return (
    <ContextMenuContent
      render={<div ref={focusMenuOnMount} tabIndex={-1} />}
      anchor={anchor}
      side={anchor ? "bottom" : "right"}
      align="start"
      alignOffset={0}
      sideOffset={4}
      finalFocus={restoreFocus}
      className="min-w-44 motion-reduce:animate-none"
    >
      <TabMenuItems tab={tab} />
    </ContextMenuContent>
  );
}

// Rendered only while the menu is open, so a closed menu never subscribes to the tab list.
function TabMenuItems({ tab }: TabMenuItemsProps) {
  const { t } = useTranslation(["common"]);
  const tabs = usePageTabs((state) => state.tabs);
  const isBusy = usePageTabs((state) => state.isBusy);
  const refreshTab = usePageTabs((state) => state.refreshTab);
  const closeTabs = usePageTabs((state) => state.closeTabs);
  const moveTab = usePageTabs((state) => state.moveTab);
  const index = tabs.findIndex((item) => item.path === tab.path);

  return (
    <>
      <ContextMenuItem
        disabled={isBusy}
        className="page-tab-menu-item"
        onClick={() => {
          void refreshTab(tab.path);
        }}
      >
        {t("tabs.refresh")}
      </ContextMenuItem>
      <ContextMenuSeparator />
      {CLOSE_ITEMS.map(({ mode, label }) => (
        <ContextMenuItem
          key={mode}
          className="page-tab-menu-item"
          disabled={isBusy || getTabsToClose(tabs, tab.path, mode).length === 0}
          onClick={() => {
            void closeTabs(tab.path, mode);
          }}
        >
          {t(`tabs.${label}`)}
        </ContextMenuItem>
      ))}
      <ContextMenuSeparator />
      <ContextMenuItem
        className="page-tab-menu-item"
        disabled={isBusy || index <= 1}
        onClick={() => moveTab(tab.path, -1)}
      >
        {t("tabs.moveLeft")}
      </ContextMenuItem>
      <ContextMenuItem
        className="page-tab-menu-item"
        disabled={isBusy || index <= 0 || index === tabs.length - 1}
        onClick={() => moveTab(tab.path, 1)}
      >
        {t("tabs.moveRight")}
      </ContextMenuItem>
    </>
  );
}
