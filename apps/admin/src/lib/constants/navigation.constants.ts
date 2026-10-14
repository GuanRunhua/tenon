import { RiFlaskLine, RiSettings3Line } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import type { ParseKeys } from "i18next";

// Sidebar groups from top to bottom. Home has no heading; a business module adds its group before
// `demo` and `system`; `system` stays at the bottom.
export const NAV_GROUPS = [
  { id: "home" },
  { id: "demo", title: "navigation.demoGroup", icon: RiFlaskLine },
  { id: "system", title: "navigation.systemGroup", icon: RiSettings3Line },
] as const satisfies readonly {
  id: string;
  title?: ParseKeys<"common">;
  icon?: RemixiconComponentType;
}[];

// The app layout's scrolling `main`: the skip link moves focus to it, and the router scrolls it to the
// top on each new navigation and restores it on back and forward.
export const MAIN_CONTENT_ID = "main-content";
// Retired targets stay selector-stable inside Router's own cache without becoming a second owner.
export const INACTIVE_PAGE_SCROLL_ID = "inactive-page-content";

// A placeholder origin that lets URL parse and normalize an application path; nothing requests it.
export const PATH_PARSING_ORIGIN = "http://tenon.invalid";
