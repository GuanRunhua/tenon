// @vitest-environment jsdom
import { runInNewContext } from "node:vm";

import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";

import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
} from "#/lib/constants/appearance.constants.ts";
import { initializePreferences } from "#/lib/instances/appearance.instance.ts";
import { createAppearanceBootstrapScript } from "#/lib/utils/appearance-bootstrap.util.ts";
import { deriveColorCore } from "#/lib/utils/color-core.util.ts";

import { PreferenceConfigProvider } from "./preference-config-provider.tsx";

it("keeps valid prepaint dark/primary through the first controlled hydration commit", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browser = window;
  vi.stubGlobal("window", undefined);
  const markup = renderToString(
    <PreferenceConfigProvider>
      <div>Shell</div>
    </PreferenceConfigProvider>,
  );
  vi.stubGlobal("window", browser);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const primary = "#ce2854";
  localStorage.setItem(
    APPEARANCE_CACHE_KEY,
    JSON.stringify({
      version: APPEARANCE_CACHE_VERSION,
      themeMode: "dark",
      brandColor: primary,
      css: deriveColorCore(primary).css,
    }),
  );
  runInNewContext(createAppearanceBootstrapScript(), { document, localStorage, matchMedia });
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  initializePreferences();
  const container = document.createElement("div");
  container.innerHTML = markup;
  document.body.append(container);
  // Record every class change on the root, so a light frame between prepaint and hydration shows.
  const classRecords: MutationRecord[] = [];
  const classChanges = new MutationObserver((records) => classRecords.push(...records));
  classChanges.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
    attributeOldValue: true,
  });
  const errors = vi.fn<(error: unknown) => void>();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(
      container,
      <PreferenceConfigProvider>
        <div>Shell</div>
      </PreferenceConfigProvider>,
      { onRecoverableError: errors },
    );
  });
  expect(errors).not.toHaveBeenCalled();
  classRecords.push(...classChanges.takeRecords());
  classChanges.disconnect();
  const previousClasses = classRecords.map((record) => record.oldValue ?? "");
  expect(previousClasses.filter((value) => !value.split(" ").includes("dark"))).toStrictEqual([]);
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(document.documentElement.style.getPropertyValue("--brand-dark")).toBe(
    deriveColorCore(primary).css.dark,
  );
  await act(async () => root?.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
