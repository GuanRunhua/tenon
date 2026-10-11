import type { RemixiconComponentType } from "@remixicon/react";
import type { ParseKeys } from "i18next";

import type { LayoutPreferences } from "@tenon/contracts/schemas";

import type { NavItem, NavSection } from "./navigation.util.ts";

// Groups browse; leaves navigate. Untitled sections contribute their independent root entries.
export type NavigationEntry = {
  id: string;
  title: ParseKeys<"common">;
  icon: RemixiconComponentType;
  to?: string;
  sectionId: NavSection["id"];
  children: readonly NavItem[];
};

function itemEntry(item: NavItem, sectionId: NavSection["id"]): NavigationEntry {
  return { ...item, sectionId };
}

export function isNavigationEntryCurrent(entry: NavigationEntry, matchedIds: readonly string[]) {
  return (
    matchedIds.includes(entry.id) || entry.children.some((item) => isItemCurrent(item, matchedIds))
  );
}

function isItemCurrent(item: NavItem, matchedIds: readonly string[]): boolean {
  return (
    matchedIds.includes(item.id) || item.children.some((child) => isItemCurrent(child, matchedIds))
  );
}

// The frame and navigation search share these real selectable pages, including overview children.
function collectPages(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => (item.children.length ? collectPages(item.children) : [item]));
}

export function projectNavigation(
  sections: readonly NavSection[],
  matchedIds: readonly string[],
  mode: LayoutPreferences["navigationMode"],
  browsedPrimaryId?: string,
  browsedSecondaryId?: string,
) {
  const primaryEntries = sections.flatMap((section): NavigationEntry[] => {
    if (!section.title) {
      return section.items.map((item) => itemEntry(item, section.id));
    }
    if (!section.icon) {
      throw new Error(`Titled navigation group ${section.id} needs an explicit icon`);
    }
    return [
      {
        id: `section:${section.id}`,
        sectionId: section.id,
        title: section.title,
        icon: section.icon,
        children: section.items,
      },
    ];
  });
  const currentPrimary = primaryEntries.find((entry) =>
    isNavigationEntryCurrent(entry, matchedIds),
  );
  const primary = primaryEntries.find((entry) => entry.id === browsedPrimaryId) ?? currentPrimary;
  const secondaryEntries =
    primary?.children.map((item) => itemEntry(item, primary.sectionId)) ?? [];
  const secondary =
    secondaryEntries.find((entry) => entry.id === browsedSecondaryId) ??
    secondaryEntries.find((entry) => isNavigationEntryCurrent(entry, matchedIds));
  let headerEntries: NavigationEntry[] = [];
  let railEntries: NavigationEntry[] = [];
  let sideSections: readonly NavSection[] = [];
  let panelItems: readonly NavItem[] = [];
  if (mode === "vertical") {
    sideSections = sections;
  } else if (mode === "horizontal") {
    headerEntries = primaryEntries;
  } else if (mode === "top-hybrid-header-first") {
    headerEntries = primaryEntries;
    sideSections = primary?.children.length
      ? [{ id: primary.sectionId, items: [...primary.children] }]
      : [];
  } else if (mode === "top-hybrid-sidebar-first") {
    railEntries = primaryEntries;
    headerEntries = secondaryEntries;
  } else if (mode === "vertical-mix") {
    railEntries = primaryEntries;
    panelItems = primary?.children ?? [];
  } else {
    headerEntries = primaryEntries;
    railEntries = secondaryEntries;
    panelItems = secondary?.children ?? [];
  }
  const hasSide =
    railEntries.length > 0 || sideSections.some((section) => section.items.length > 0);
  return {
    primaryEntries,
    headerEntries,
    railEntries,
    sideSections,
    panelItems,
    hasSide,
    currentPrimaryId: currentPrimary?.id,
    selectedPrimaryId: primary?.id,
    selectedSecondaryId: secondary?.id,
    isSecondaryRail: mode === "vertical-hybrid-header-first",
    hasHeaderMenu: mode !== "vertical" && mode !== "vertical-mix",
    breadcrumbPlacement: mode === "vertical" || mode === "vertical-mix" ? "header" : "content",
    pages: collectPages(sections.flatMap((section) => section.items)),
  };
}
