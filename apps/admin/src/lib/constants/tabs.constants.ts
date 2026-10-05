import type { PageTab } from "#/lib/types/tabs.types.ts";

export const HOME_TAB: PageTab = { path: "/", href: "/" };
export const TABS_STORAGE_KEY = "tenon.tabs";
// Motion durations are in seconds.
export const TAB_OPEN_DURATION_S = 0.18;
export const TAB_WIDTH_DURATION_S = 0.2;
export const TAB_TITLE_DURATION_S = 0.15;
export const TABS_CACHE_VERSION = 1;

// The tab's own width floor; on coarse pointers the activation control's CSS minimum, plus the
// close control, can exceed it.
export const TAB_MIN_WIDTH = 48;

// Scrolling keeps this margin, the tab row's end padding, beside a revealed tab; an arrow scrolls
// this fraction of the visible row.
export const TAB_REVEAL_MARGIN = 10;
export const TAB_PAGE_SCROLL_FRACTION = 0.6;

// Sorting: a mouse drag starts after 3px; touch keeps native scrolling unless a finger holds still
// (within 8px) for 300ms. Within 50px of a scroller edge the row scrolls at up to 1600px/s, with
// frame gaps capped at 32ms. A movement under 0.5px keeps the previous direction, and the click
// that ends a gesture is ignored for 800ms.
export const TAB_DRAG_THRESHOLD = 3;
export const TAB_TOUCH_SLOP = 8;
export const TAB_HOLD_DURATION_MS = 300;
export const TAB_EDGE_ZONE = 50;
export const TAB_EDGE_SPEED = 1600;
export const TAB_FRAME_CAP_MS = 32;
export const TAB_DIRECTION_THRESHOLD = 0.5;
export const TAB_CLICK_SUPPRESS_MS = 800;
