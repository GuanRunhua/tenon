import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { leaveSession, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import {
  APPEARANCE_COMMIT_DELAY,
  DEFAULT_APPEARANCE,
} from "#/lib/constants/appearance.constants.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import type { Appearance, UpdatePreferencesInput } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

import { createAppearanceEditor } from "./appearance-editor.factory.ts";
import type { AppearanceOperation } from "./appearance-editor.factory.ts";

// Node has no document navigation; a session end is observed as a requested page load.
vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type SaveRequest = {
  patch: UpdatePreferencesInput;
  resolve: (appearance?: Appearance) => void;
  reject: (error: unknown) => void;
};

// Seed the real account cache and appearance store; only browser APIs and the request are fixtures.
function createEditor({ isGuest = false } = {}) {
  vi.stubGlobal("window", {
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
  vi.stubGlobal("document", {
    documentElement: {
      dataset: {},
      classList: { toggle: () => {} },
      style: { colorScheme: "", setProperty: () => {}, removeProperty: () => {}, fontSize: "" },
    },
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const queryClient = new QueryClient();
  const account: Account = {
    id: crypto.randomUUID(),
    email: "editor@example.test",
    name: "Editor",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    appearance: DEFAULT_APPEARANCE,
    permissions: [],
  };
  if (!isGuest) {
    setCachedAccount(queryClient, account);
  }
  applyAccountAppearance(isGuest ? null : account);
  const requests: SaveRequest[] = [];
  // Like the preference mutation, an acknowledgement replaces the cached account before resolving.
  const save = vi.fn<(patch: UpdatePreferencesInput) => Promise<undefined>>((patch) => {
    const { promise, resolve, reject } = Promise.withResolvers<undefined>();
    requests.push({
      patch,
      resolve: (acknowledged) => {
        const appearance =
          acknowledged ??
          appearanceSchema.parse({
            ...account.appearance,
            ...patch,
            layout: { ...account.appearance.layout, ...patch.layout },
          });
        setCachedAccount(queryClient, { ...account, appearance });
        resolve(undefined);
      },
      reject,
    });
    return promise;
  });
  let previewOperation: AppearanceOperation | undefined;
  const editor = createAppearanceEditor({
    queryClient,
    save,
    setPreviewOperation: (update) => {
      previewOperation = typeof update === "function" ? update(previewOperation) : update;
    },
  });
  return { editor, save, requests, queryClient, getPreviewOperation: () => previewOperation };
}

function getTabMaxWidth() {
  return getAppearanceSnapshot().appearance.layout.tabMaxWidth;
}

afterEach(() => {
  applyAccountAppearance(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("lets a save in flight finish after its owner unmounts, then saves input from the flight", async () => {
  const { editor, requests } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  const saving = editor.commitPreview();
  editor.previewChange({ layout: { tabMaxWidth: 256 } });
  editor.dispose();
  requests[0]?.resolve();
  await vi.waitFor(() => expect(requests).toHaveLength(2));
  expect(requests[1]?.patch).toStrictEqual({ layout: { tabMaxWidth: 256 } });
  requests[1]?.resolve();
  await saving;
  expect(getTabMaxWidth()).toBe(256);
  expect(getAppearanceSnapshot().isChanging).toBe(false);
});

it("keeps an uncertain write's recovery lock after its owner unmounts", async () => {
  const { editor, save, requests } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  const saving = editor.commitPreview();
  editor.dispose();
  requests[0]?.reject(new TenonCommunicationException("network"));
  await saving;
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  expect(getTabMaxWidth()).toBe(DEFAULT_APPEARANCE.layout.tabMaxWidth);
  editor.previewChange({ layout: { tabMaxWidth: 264 } });
  await editor.commitPreview();
  expect(save).toHaveBeenCalledOnce();
});

it("saves pending input immediately when its owner unmounts", async () => {
  const { editor, save, requests, getPreviewOperation } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  editor.dispose();
  expect(save).toHaveBeenCalledExactlyOnceWith({ layout: { tabMaxWidth: 248 } });
  requests[0]?.resolve();
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(getTabMaxWidth()).toBe(248);
  expect(getPreviewOperation()).toBeUndefined();
});

it("publishes the continuous operation only while it is current", async () => {
  const { editor, requests, getPreviewOperation } = createEditor();
  editor.previewChange({ brandColor: "#ce2854" });
  expect(getPreviewOperation()).toBeDefined();
  const saving = editor.commitPreview();
  requests[0]?.resolve();
  await saving;
  expect(getPreviewOperation()).toBeUndefined();
});

it("drops a delayed intent once the session ends", async () => {
  vi.useFakeTimers();
  const { editor, save, queryClient, getPreviewOperation } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  leaveSession(queryClient, "/sign-in");
  editor.handleCacheChange();
  expect(getPreviewOperation()).toBeUndefined();
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  editor.dispose();
  expect(save).not.toHaveBeenCalled();
});

it("restores the original value when the first continuous save is explicitly rejected", async () => {
  const { editor, requests } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  const saving = editor.commitPreview();
  requests[0]?.reject(new Error("Forbidden"));
  await saving;
  expect(getTabMaxWidth()).toBe(DEFAULT_APPEARANCE.layout.tabMaxWidth);
  expect(getAppearanceSnapshot().failure?.kind).toBe("rejected");
  expect(getAppearanceSnapshot().isChanging).toBe(false);
});

it("restores the original value quietly when a continuous save is cancelled", async () => {
  const { editor, requests } = createEditor();
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  const saving = editor.commitPreview();
  requests[0]?.reject(new TenonCommunicationException("cancelled"));
  await saving;
  expect(getTabMaxWidth()).toBe(DEFAULT_APPEARANCE.layout.tabMaxWidth);
  expect(getAppearanceSnapshot().failure).toBeUndefined();
});

it("keeps a guest's continuous preview in the browser, through idle commit or unmount", async () => {
  vi.useFakeTimers();
  const { editor, save, getPreviewOperation } = createEditor({ isGuest: true });
  editor.previewChange({ layout: { tabMaxWidth: 248 } });
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  expect(getTabMaxWidth()).toBe(248);
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  expect(getPreviewOperation()).toBeUndefined();
  editor.previewChange({ layout: { tabMaxWidth: 256 } });
  editor.dispose();
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(getTabMaxWidth()).toBe(256);
  expect(save).not.toHaveBeenCalled();
});

it("coalesces set→clear→set raw Form intent even when effective size equals the project default", async () => {
  const { editor, requests, save } = createEditor();
  editor.previewChange({ form: { size: "medium", hasColon: false } });
  editor.previewChange({ form: { size: null } });
  editor.previewChange({ form: { size: "medium" } });
  expect(getAppearanceSnapshot().appearance.form).toStrictEqual({
    size: "medium",
    hasColon: false,
  });
  const saving = editor.commitPreview();
  expect(save).toHaveBeenCalledExactlyOnceWith({ form: { size: "medium", hasColon: false } });
  requests[0]?.resolve({ ...DEFAULT_APPEARANCE, form: { size: "medium", hasColon: false } });
  await saving;
  editor.previewChange({ form: { size: null } });
  const clearing = editor.commitPreview();
  expect(requests[1]?.patch).toStrictEqual({ form: { size: null } });
  requests[1]?.resolve({ ...DEFAULT_APPEARANCE, form: { hasColon: false } });
  await clearing;
  expect(getAppearanceSnapshot().appearance.form).toStrictEqual({ hasColon: false });
});

it("keeps a newer deletion through a slow full acknowledgement and flushes it after close", async () => {
  const { editor, requests } = createEditor();
  editor.previewChange({ form: { size: "large", hasColon: false } });
  const first = editor.commitPreview();
  editor.previewChange({ form: { size: null, labelWidth: 112 } });
  editor.dispose();
  requests[0]?.resolve({ ...DEFAULT_APPEARANCE, form: { size: "large", hasColon: false } });
  await vi.waitFor(() => expect(requests).toHaveLength(2));
  expect(getAppearanceSnapshot().appearance.form).toStrictEqual({
    hasColon: false,
    labelWidth: 112,
  });
  expect(requests[1]?.patch).toStrictEqual({ form: { size: null, labelWidth: 112 } });
  requests[1]?.resolve({ ...DEFAULT_APPEARANCE, form: { hasColon: false, labelWidth: 112 } });
  await first;
  expect(getAppearanceSnapshot().isChanging).toBe(false);
});

it("reports only current authenticated acknowledgements to confirmed reset and preset consumers", async () => {
  const { editor, requests, queryClient } = createEditor();
  const saving = editor.changeAppearance({ radius: 0 }, { kind: "immediate" });
  expect(await editor.changeAppearance({ radius: 16 }, { kind: "immediate" })).toBe(false);
  requests[0]?.resolve();
  expect(await saving).toBe(true);
  const rejected = editor.changeAppearance({ radius: 2 }, { kind: "immediate" });
  requests[1]?.reject(new Error("Rejected"));
  expect(await rejected).toBe(false);
  const retired = editor.changeAppearance({ radius: 4 }, { kind: "immediate" });
  leaveSession(queryClient, "/sign-in");
  requests[2]?.resolve();
  expect(await retired).toBe(false);
});

it("does not report a guest local preview as a server acknowledgement", async () => {
  const { editor, save } = createEditor({ isGuest: true });
  expect(await editor.changeAppearance({ themeMode: "dark" }, { kind: "immediate" })).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it("reports a real ACK despite native visual completion failure and retains reload recovery without repeating the write", async () => {
  const { editor, requests, save } = createEditor();
  vi.stubGlobal("window", {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal("document", {
    documentElement: document.documentElement,
    startViewTransition: (update: () => void) => {
      update();
      throw new Error("Native completion failed after update");
    },
  });
  const saving = editor.changeAppearance({ radius: 0 }, { kind: "fade" });
  requests[0]?.resolve();
  expect(await saving).toBe(true);
  expect(getAppearanceSnapshot().failure?.kind).toBe("completion");
  expect(getAppearanceSnapshot().appearance.radius).toBe(0);
  expect(await editor.changeAppearance({ radius: 0 }, { kind: "fade" })).toBe(false);
  expect(save).toHaveBeenCalledOnce();
});

it("returns false for uncertain and quiet-cancelled discrete writes", async () => {
  const { editor, requests } = createEditor();
  const cancelled = editor.changeAppearance({ radius: 0 }, { kind: "immediate" });
  requests[0]?.reject(new TenonCommunicationException("cancelled"));
  expect(await cancelled).toBe(false);
  expect(getAppearanceSnapshot().failure).toBeUndefined();
  const uncertain = editor.changeAppearance({ radius: 0 }, { kind: "immediate" });
  requests[1]?.reject(new TenonCommunicationException("network"));
  expect(await uncertain).toBe(false);
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
});
