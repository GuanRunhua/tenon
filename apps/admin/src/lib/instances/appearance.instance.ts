import { createStore } from "zustand/vanilla";

import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
  SYSTEM_THEME_QUERY,
} from "#/lib/constants/appearance.constants.ts";
import { runThemeTransition } from "#/lib/instances/theme-transition.instance.ts";
import { readAppearanceCache } from "#/lib/schemas/appearance-cache.schema.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { Preferences, ThemeMode, UpdatePreferencesInput } from "@tenon/contracts/schemas";

export type AppearanceFailure = { kind: "rejected" | "unconfirmed" | "completion"; error: unknown };
export type PreferenceSnapshot = {
  preferences: Preferences;
  isDark: boolean;
  accountId: string | null;
  canSave: boolean;
  isChanging: boolean;
  failure: AppearanceFailure | undefined;
};
type AppearanceOperation = { before: Preferences; canSave: boolean };
type AppearanceAccount = { id: string; isPasswordSetupRequired: boolean; preferences: Preferences };
const SERVER_SNAPSHOT: PreferenceSnapshot = {
  preferences: DEFAULT_APPEARANCE,
  isDark: false,
  accountId: null,
  canSave: false,
  isChanging: false,
  failure: undefined,
};
export const preferenceStore = createStore<PreferenceSnapshot>(() => SERVER_SNAPSHOT);
let isInitialized = false;
let operation: AppearanceOperation | undefined;

// Imperative account/editor operations read the same Zustand state as React selectors.
export function getAppearanceSnapshot() {
  return preferenceStore.getState();
}
function publish(next: PreferenceSnapshot) {
  preferenceStore.setState(next, true);
}

// System choice stays raw; only application composition receives the resolved mode.
export function resolveDarkTheme(themeMode: ThemeMode) {
  if (themeMode !== "system") {
    return themeMode === "dark";
  }
  try {
    return window.matchMedia(SYSTEM_THEME_QUERY).matches;
  } catch {
    return false;
  }
}
// The allowed browser memory contains mode and original primary only.
function readBrowserAppearance() {
  try {
    const cached = readAppearanceCache(
      JSON.parse(localStorage.getItem(APPEARANCE_CACHE_KEY) ?? "null"),
      APPEARANCE_CACHE_VERSION,
      deriveColorCore,
    );
    if (cached) {
      return preferencesSchema.parse({
        themeMode: cached.themeMode,
        tokens: { colors: { primary: cached.brandColor } },
      });
    }
  } catch {
    /* Storage denial behaves like a first visit. */
  }
  return DEFAULT_APPEARANCE;
}
// Publish raw intent; the controlled Provider alone applies configured visuals.
function renderAppearance(preferences: Preferences) {
  const snapshot = preferenceStore.getState();
  const isDark = resolveDarkTheme(preferences.themeMode);
  if (
    isInitialized &&
    isDark === snapshot.isDark &&
    JSON.stringify(preferences) === JSON.stringify(snapshot.preferences)
  ) {
    return;
  }
  try {
    localStorage.setItem(
      APPEARANCE_CACHE_KEY,
      JSON.stringify({
        version: APPEARANCE_CACHE_VERSION,
        themeMode: preferences.themeMode,
        brandColor: preferences.tokens.colors.primary,
        css: deriveColorCore(preferences.tokens.colors.primary).css,
      }),
    );
  } catch {
    /* A cache failure cannot invalidate a confirmed write. */
  }
  publish({ ...snapshot, preferences, isDark });
}
// Router startup initializes browser memory before the first controlled Provider application.
export function initializePreferences() {
  if (isInitialized || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  const initial = readBrowserAppearance();
  renderAppearance(initial);
  isInitialized = true;
}
// Only account transitions retire operations; unchanged reads preserve preview/recovery ownership.
export function applyAccountAppearance(account: AppearanceAccount | null) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  initializePreferences();
  const snapshot = preferenceStore.getState();
  const accountId = account?.id ?? null;
  const canSave = Boolean(account && !account.isPasswordSetupRequired);
  const hasSourceChanged = snapshot.accountId !== accountId || snapshot.canSave !== canSave;
  if (
    !hasSourceChanged &&
    (snapshot.isChanging ||
      snapshot.failure?.kind === "unconfirmed" ||
      snapshot.failure?.kind === "completion")
  ) {
    return;
  }
  if (hasSourceChanged) {
    operation = undefined;
    publish({ ...snapshot, accountId, canSave, isChanging: false, failure: undefined });
  }
  if (account && canSave) {
    renderAppearance(preferencesSchema.parse(account.preferences));
  } else if (hasSourceChanged) {
    renderAppearance(
      preferencesSchema.parse({
        themeMode: snapshot.preferences.themeMode,
        tokens: { colors: { primary: snapshot.preferences.tokens.colors.primary } },
      }),
    );
  }
}
// One root observer follows OS mode, defers during an operation and falls back safely on failure.
export function observeSystemTheme() {
  let media: MediaQueryList | undefined;
  function handleSystemChange() {
    const snapshot = preferenceStore.getState();
    if (!isInitialized || snapshot.preferences.themeMode !== "system" || snapshot.isChanging) {
      return;
    }
    const update = () => {
      const current = preferenceStore.getState();
      if (current.preferences.themeMode === "system") {
        renderAppearance(current.preferences);
      }
    };
    void runThemeTransition({ kind: "fade" }, update).catch(update);
  }
  try {
    media = window.matchMedia(SYSTEM_THEME_QUERY);
    media.addEventListener("change", handleSystemChange);
  } catch {
    media = undefined;
  }
  return () => {
    media?.removeEventListener("change", handleSystemChange);
  };
}

// Lock synchronously before starting a snapshot or mutation, including two events in one frame.
export function beginAppearanceChange() {
  const snapshot = preferenceStore.getState();
  if (
    !isInitialized ||
    snapshot.isChanging ||
    (snapshot.failure && snapshot.failure.kind !== "rejected")
  ) {
    return undefined;
  }
  operation = { before: snapshot.preferences, canSave: snapshot.canSave };
  publish({ ...snapshot, isChanging: true, failure: undefined });
  return operation;
}

// Account transitions revoke the old operation by dropping its identity.
export function isAppearanceChangeCurrent(candidate: AppearanceOperation) {
  return operation === candidate;
}

// Only the owning session can preview, confirm, roll back or unlock its operation.
export function previewAppearance(candidate: AppearanceOperation, patch: UpdatePreferencesInput) {
  if (isAppearanceChangeCurrent(candidate)) {
    renderAppearance(applyAppearancePatch(preferenceStore.getState().preferences, patch));
  }
}

// Acknowledgement applies the complete server preference, including concurrent layout fields.
export function confirmAppearanceChange(candidate: AppearanceOperation, preferences: Preferences) {
  if (isAppearanceChangeCurrent(candidate)) {
    renderAppearance(preferences);
  }
}

// Restore the latest confirmed display; an uncertain write also retains its recovery lock.
export function rejectAppearanceChange(
  candidate: AppearanceOperation,
  confirmed: Preferences,
  failure?: AppearanceFailure,
) {
  if (isAppearanceChangeCurrent(candidate)) {
    renderAppearance(confirmed);
    publish({ ...preferenceStore.getState(), failure });
  }
}

// Only the owning operation may release the synchronous control lock.
export function finishAppearanceChange(candidate: AppearanceOperation) {
  if (isAppearanceChangeCurrent(candidate)) {
    operation = undefined;
    publish({ ...preferenceStore.getState(), isChanging: false });
    // Media events are held during preview/save; resolve the latest OS state before releasing the display.
    if (preferenceStore.getState().preferences.themeMode === "system") {
      renderAppearance(preferenceStore.getState().preferences);
    }
  }
}
