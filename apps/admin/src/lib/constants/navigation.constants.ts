import type { ParseKeys } from "i18next";

// Sidebar groups from top to bottom. Home has no heading; a business module adds its group before
// `system`, which stays at the bottom.
export const NAV_GROUPS = [
  { id: "home" },
  { id: "system", title: "navigation.systemGroup" },
] as const satisfies readonly { id: string; title?: ParseKeys<"common"> }[];

// The app layout's scrolling `main`: the skip link moves focus to it, and the router scrolls it to the
// top on each new navigation and restores it on back and forward.
export const MAIN_CONTENT_ID = "main-content";
