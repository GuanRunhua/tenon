import { PATH_PARSING_ORIGIN } from "#/lib/constants/navigation.constants.ts";
import { TABS_CACHE_VERSION, TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import { pageTabSchema, tabsCacheSchema } from "#/lib/schemas/tabs-cache.schema.ts";
import type { PageTab } from "#/lib/types/tabs.types.ts";

import { parseApplicationPath } from "./return-path.util.ts";

// Tab addresses share authentication's same-origin rule, then exclude API paths and invalid escapes.
export function parseTabHref(value: string): string | undefined {
  const href = parseApplicationPath(value);
  if (!href) {
    return undefined;
  }
  const pathname = new URL(href, PATH_PARSING_ORIGIN).pathname;
  if (/^\/api(?:\/|$)/i.test(pathname)) {
    return undefined;
  }
  try {
    decodeURI(pathname);
  } catch {
    // A corrupted saved path must not reach Router's path-parameter decoder.
    return undefined;
  }
  return href;
}

// Validate saved fields and safe addresses here; the tab store compares path with Router's matched
// pathname. Raw URL.pathname differs for valid encoded segments such as a wildcard containing %2F.
function parsePageTab(value: unknown): PageTab | undefined {
  const parsed = pageTabSchema.safeParse(value);
  if (!parsed.success) {
    return undefined;
  }
  const href = parseTabHref(parsed.data.href);
  if (href !== parsed.data.href) {
    return undefined;
  }
  return parsed.data;
}

// Storage is optional. A different account, old schema or bad envelope starts a fresh tab session.
export function readTabsCache(accountId: string): readonly PageTab[] {
  try {
    const stored = sessionStorage.getItem(TABS_STORAGE_KEY);
    if (!stored) {
      return [];
    }
    const parsed = tabsCacheSchema.safeParse(JSON.parse(stored));
    if (!parsed.success || parsed.data.accountId !== accountId) {
      return [];
    }
    return parsed.data.tabs.flatMap((record) => {
      const tab = parsePageTab(record);
      return tab ? [tab] : [];
    });
  } catch {
    // Blocked or corrupted browser storage never prevents normal in-memory navigation.
    return [];
  }
}

// Project the persisted fields explicitly; titles and server data remain in memory only.
export function writeTabsCache(accountId: string, tabs: readonly PageTab[]) {
  try {
    sessionStorage.setItem(
      TABS_STORAGE_KEY,
      JSON.stringify({
        version: TABS_CACHE_VERSION,
        accountId,
        tabs: tabs.map(({ path, href }) => ({ path, href })),
      }),
    );
  } catch {
    // Storage quota or privacy settings affect remembering tabs, not their current behavior.
  }
}

// Authentication retires this key together with the account query, including same-account relogin.
export function clearTabsCache() {
  try {
    sessionStorage.removeItem(TABS_STORAGE_KEY);
  } catch {
    // The tab store's session guard also stops an earlier session from writing after removal.
  }
}
