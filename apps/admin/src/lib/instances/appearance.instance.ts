import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
  DEFAULT_APPEARANCE,
  DEFAULT_BRAND_COLORS,
  SYSTEM_THEME_QUERY,
} from "#/lib/constants/appearance.constants.ts";
import { THEME_PROFILES } from "#/lib/constants/theme-profile.constants.ts";
import { runThemeTransition } from "#/lib/instances/theme-transition.instance.ts";
import { readAppearanceCache } from "#/lib/schemas/appearance-cache.schema.ts";
import { deriveAppearanceColors } from "#/lib/utils/appearance-colors.util.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import type { deriveBrandColors } from "#/lib/utils/brand-color.util.ts";
import { deriveColorCore } from "#/lib/utils/color-core.util.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import type { Appearance, ThemeMode, UpdatePreferencesInput } from "@tenon/contracts/schemas";

export type AppearanceFailure = { kind: "rejected" | "unconfirmed" | "completion"; error: unknown };
type AppearanceSnapshot = {
  appearance: Appearance;
  colors: ReturnType<typeof deriveBrandColors>;
  roles: ReturnType<typeof deriveAppearanceColors>;
  isDark: boolean;
  accountId: string | null;
  canSave: boolean;
  isChanging: boolean;
  failure: AppearanceFailure | undefined;
};
type AppearanceOperation = { before: Appearance; accountId: string | null; canSave: boolean };
type AppearanceAccount = { id: string; isPasswordSetupRequired: boolean; appearance: Appearance };

const SERVER_SNAPSHOT: AppearanceSnapshot = {
  appearance: DEFAULT_APPEARANCE,
  colors: DEFAULT_BRAND_COLORS,
  roles: deriveAppearanceColors(DEFAULT_APPEARANCE),
  isDark: false,
  accountId: null,
  canSave: false,
  isChanging: false,
  failure: undefined,
};
let snapshot = SERVER_SNAPSHOT;
let isInitialized = false;
let operation: AppearanceOperation | undefined;
let media: MediaQueryList | undefined;
const listeners = new Set<() => void>();

// Snapshot identity stays stable between actual changes, as required by useSyncExternalStore.
export function getAppearanceSnapshot() {
  return snapshot;
}
// SSR always reads an immutable default, never a previous browser account.
export function getServerAppearanceSnapshot() {
  return SERVER_SNAPSHOT;
}

// Notify all mounted controls after replacing, rather than mutating, the shared snapshot.
function publish(next: AppearanceSnapshot) {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

// System mode follows the current device without changing the saved preference mode.
export function resolveDarkTheme(themeMode: ThemeMode) {
  if (themeMode !== "system") {
    return themeMode === "dark";
  }
  try {
    return window.matchMedia(SYSTEM_THEME_QUERY).matches;
  } catch {
    // Match the first-paint script's light fallback when system preferences cannot be read.
    return false;
  }
}

// The browser cache is only a first-paint memory; derived colours are always recomputed at runtime.
function readBrowserAppearance() {
  try {
    const cached = readAppearanceCache(
      JSON.parse(localStorage.getItem(APPEARANCE_CACHE_KEY) ?? "null"),
      APPEARANCE_CACHE_VERSION,
      deriveColorCore,
    );
    if (cached) {
      return appearanceSchema.parse({
        themeMode: cached.themeMode,
        brandColor: cached.brandColor,
      });
    }
  } catch {
    // A missing or unavailable cache is indistinguishable from the first visit.
  }
  return DEFAULT_APPEARANCE;
}

// Apply browser visuals and first-paint memory together from one validated preference.
function renderAppearance(appearance: Appearance) {
  const isDark = resolveDarkTheme(appearance.themeMode);
  // Contract parsing gives these JSON records a stable field order. Revalidation must not repaint
  // or replace snapshots when neither the preference nor its resolved system mode has changed.
  if (
    snapshot !== SERVER_SNAPSHOT &&
    isDark === snapshot.isDark &&
    JSON.stringify(appearance) === JSON.stringify(snapshot.appearance)
  ) {
    return;
  }
  const inputs = (value: Appearance) => [
    value.brandColor,
    value.infoColor,
    value.successColor,
    value.warningColor,
    value.errorColor,
    value.isColorRecommendationEnabled,
    value.isInfoFollowingPrimary,
    value.isGrayscaleEnabled,
    value.themeProfile,
  ];
  const roles =
    JSON.stringify(inputs(appearance)) === JSON.stringify(inputs(snapshot.appearance))
      ? snapshot.roles
      : deriveAppearanceColors(appearance);
  const colors = roles.primary;
  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
  root.dataset.appearanceProfile = appearance.themeProfile;
  root.dataset.grayscale = String(appearance.isGrayscaleEnabled);
  root.dataset.radiusZero = String(appearance.radius === 0);
  if (appearance.fontSize === null) {
    root.style.removeProperty("font-size");
  } else {
    root.style.fontSize = `${appearance.fontSize}px`;
  }
  const profile = THEME_PROFILES[appearance.themeProfile];
  root.style.setProperty("--radius", `${appearance.radius}px`);
  root.style.setProperty("--radius-small-factor", String(profile.radii.small));
  root.style.setProperty("--radius-item-factor", String(profile.radii.item));
  root.style.setProperty("--radius-card-factor", String(profile.radii.card));
  root.style.setProperty("--radius-guest-factor", String(profile.radii.guest));
  root.style.setProperty("--float-radius", `${appearance.radius * profile.radii.float}px`);
  root.style.setProperty("--tab-corner", `${Math.min(10, appearance.radius)}px`);
  for (const mode of ["light", "dark"] as const) {
    for (const [name, color] of Object.entries(profile[mode])) {
      root.style.setProperty(`--theme-${name}-${mode}`, `oklch(${color.join(" ")})`);
    }
  }
  for (const [name, role] of Object.entries({
    brand: roles.primary,
    info: roles.info,
    success: roles.success,
    warning: roles.warning,
    destructive: roles.error,
  })) {
    root.style.setProperty(`--${name}-light`, role.css.light);
    root.style.setProperty(`--${name}-light-foreground`, role.css.lightForeground);
    root.style.setProperty(`--${name}-dark`, role.css.dark);
    root.style.setProperty(`--${name}-dark-foreground`, role.css.darkForeground);
  }
  try {
    localStorage.setItem(
      APPEARANCE_CACHE_KEY,
      JSON.stringify({
        version: APPEARANCE_CACHE_VERSION,
        themeMode: appearance.themeMode,
        brandColor: appearance.brandColor,
        css: deriveColorCore(appearance.brandColor).css,
      }),
    );
  } catch {
    // Storage denial cannot turn a confirmed account save into a failed write.
  }
  publish({ ...snapshot, appearance, colors, roles, isDark });
}

// Client layouts own account sourcing. Server prerenders neither read storage nor mutate this singleton.
export function applyAccountAppearance(account: AppearanceAccount | null) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  if (!isInitialized) {
    isInitialized = true;
    renderAppearance(readBrowserAppearance());
  }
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
    renderAppearance(appearanceSchema.parse(account.appearance));
  } else if (hasSourceChanged) {
    // Keep the last theme after logout, but never leak an account's layout settings to a guest.
    renderAppearance(
      appearanceSchema.parse({
        themeMode: snapshot.appearance.themeMode,
        brandColor: snapshot.appearance.brandColor,
      }),
    );
  }
}

// Media changes are visual only; no preference or RPC mode is changed.
function handleSystemChange() {
  if (!isInitialized || snapshot.appearance.themeMode !== "system" || snapshot.isChanging) {
    return;
  }
  void runThemeTransition({ kind: "fade" }, () => {
    if (snapshot.appearance.themeMode === "system") {
      renderAppearance(snapshot.appearance);
    }
  }).catch(() => {
    // Snapshot failure must not leave the page in a stale OS theme.
    if (snapshot.appearance.themeMode === "system") {
      renderAppearance(snapshot.appearance);
    }
  });
}

// One media listener serves every consumer and is removed with the last subscription.
export function subscribeAppearance(listener: () => void) {
  listeners.add(listener);
  if (!media && typeof window !== "undefined") {
    try {
      media = window.matchMedia(SYSTEM_THEME_QUERY);
      media.addEventListener("change", handleSystemChange);
    } catch {
      // The system fallback still works; explicit choices remain usable without a media listener.
      media = undefined;
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && media) {
      media.removeEventListener("change", handleSystemChange);
      media = undefined;
    }
  };
}

// Lock synchronously before starting a snapshot or mutation, including two events in one frame.
export function beginAppearanceChange() {
  if (
    !isInitialized ||
    snapshot.isChanging ||
    (snapshot.failure && snapshot.failure.kind !== "rejected")
  ) {
    return undefined;
  }
  operation = {
    before: snapshot.appearance,
    accountId: snapshot.accountId,
    canSave: snapshot.canSave,
  };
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
    renderAppearance(applyAppearancePatch(snapshot.appearance, patch));
  }
}

// Acknowledgement applies the complete server preference, including concurrent layout fields.
export function confirmAppearanceChange(candidate: AppearanceOperation, appearance: Appearance) {
  if (isAppearanceChangeCurrent(candidate)) {
    renderAppearance(appearance);
  }
}

// Restore the latest confirmed display; an uncertain write also retains its recovery lock.
export function rejectAppearanceChange(
  candidate: AppearanceOperation,
  confirmed: Appearance,
  failure?: AppearanceFailure,
) {
  if (isAppearanceChangeCurrent(candidate)) {
    renderAppearance(confirmed);
    publish({ ...snapshot, failure });
  }
}

// Only the owning operation may release the synchronous control lock.
export function finishAppearanceChange(candidate: AppearanceOperation) {
  if (isAppearanceChangeCurrent(candidate)) {
    operation = undefined;
    publish({ ...snapshot, isChanging: false });
    // Media events are held during preview/save; resolve the latest OS state before releasing the display.
    if (snapshot.appearance.themeMode === "system") {
      renderAppearance(snapshot.appearance);
    }
  }
}
