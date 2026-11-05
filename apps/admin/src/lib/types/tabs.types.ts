import type { z } from "zod";

import type { pageTabSchema } from "#/lib/schemas/tabs-cache.schema.ts";
import type {
  PageGuardDeparture,
  PageGuardTarget,
  PageRefreshGuard,
} from "#/lib/types/page-guard.types.ts";

export type PageTab = z.infer<typeof pageTabSchema>;
export type TabCloseMode = "one" | "others" | "left" | "right" | "all";

declare module "@tanstack/react-router" {
  interface HistoryState {
    // Identifies the navigation requested by a tab action while an optional page blocker is deciding.
    tabNavigationId?: string;
  }
}

export type PageTabView = PageTab & { title: string };

// A new id renders a new node, so a screen reader repeats an identical sentence.
export type TabsNotice = {
  id: number;
  kind: "closed" | "moved" | "refreshed";
  title: string;
  count: number;
  position?: number;
};

// `titles` holds only entity names that pages reported; the route title is the fallback.
export type TabsState = {
  tabs: readonly PageTab[];
  titles: Readonly<Record<string, string>>;
  refreshEpoch: number;
};
export type TabsAction =
  | { type: "open"; tab: PageTab }
  | { type: "close"; paths: readonly string[] }
  | { type: "reorder"; paths: readonly string[] }
  | { type: "title"; path: string; title: string | undefined }
  | { type: "clear-title"; path: string }
  | { type: "refresh" };

// A protected form's unsaved input kept in memory with its page tab: the changed fields by path,
// an array whole, and a wizard's step.
export type TabDraft = { fields: ReadonlyMap<string, unknown>; step?: string };

// A mounted protected form's place among its tab's drafts. A live form is dirty and would be
// retained if its page were left now; it marks the tab as a stored draft does.
export type TabDraftForm = {
  path: string;
  setLive: (isLive: boolean) => void;
  put: (draft: TabDraft) => void;
  take: () => TabDraft | undefined;
  unregister: () => void;
};

// The tab store's own confirmations, which PageTabsProvider presents.
export type TabsPrompt =
  | { kind: "close"; count: number; titles: readonly string[] }
  | { kind: "signOut"; count: number }
  | { kind: "discard" };

// One signed-in session's tabs. Actions never change identity, so selecting one never re-renders.
export type PageTabsState = TabsState & {
  isBusy: boolean;
  notice: TabsNotice | undefined;
  error: unknown;
  // Paths whose tab holds a stored draft or shows a live one, for the tab's dot.
  draftPaths: readonly string[];
  prompt: TabsPrompt | undefined;
  answerPrompt: (accepted: boolean) => void;
  isConfirming: () => boolean;
  registerTabBar: () => () => void;
  // Whether a tab bar is mounted, so closing a tab is how a page is left.
  hasTabBar: () => boolean;
  registerDraftForm: (key: string) => TabDraftForm | undefined;
  hasDrafts: () => boolean;
  getShownDraftState: () => { revision: number; hasStoredDraft: boolean };
  dropShownDrafts: () => void;
  getDeparture: (target: PageGuardTarget, navigationId: string | undefined) => PageGuardDeparture;
  confirmSignOut: () => Promise<boolean>;
  openTab: (tab: PageTab) => void;
  activateTab: (path: string) => Promise<void>;
  closeTabs: (path: string, mode: TabCloseMode) => Promise<void>;
  refreshTab: (path: string) => Promise<void>;
  registerBeforeRefresh: (confirm: () => Promise<boolean>) => () => void;
  registerRefreshGuard: (guard: PageRefreshGuard) => () => void;
  moveTab: (path: string, direction: -1 | 1) => void;
  reorderTabs: (paths: readonly string[]) => void;
  reportTitle: (path: string, title: string) => void;
};
