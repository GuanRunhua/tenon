// Multiple fields show this many tags before folding the rest into "+n".
export const SELECT_DEFAULT_MAX_TAG_COUNT = 3;
// An async search starts once typing has paused this long.
export const SELECT_SEARCH_DEBOUNCE_MS = 300;
// The next page loads once fewer than this many pixels of rows remain below the visible ones.
export const SELECT_NEXT_PAGE_THRESHOLD_PX = 48;
// A virtual list's row height before it is measured: the 36px menu row of fine pointers.
export const SELECT_VIRTUAL_ROW_ESTIMATE_PX = 36;
// Rows a virtual list renders beyond each visible edge, so short keyboard moves and scrolls find
// them already rendered.
export const SELECT_VIRTUAL_OVERSCAN = 8;
// The menu list's block padding and scroll padding, which a virtual list adds around its rows.
export const SELECT_VIRTUAL_LIST_PADDING_PX = 4;
// The value of the menu's Retry row. Base UI navigates only listed items, so the row joins the
// items under a value no field can hold, and the Select intercepts it before any write.
export const SELECT_RETRY_ROW = Symbol("select-retry-row");
