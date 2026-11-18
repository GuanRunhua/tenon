import { useEffect } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_CACHE_VERSION,
} from "#/lib/constants/appearance.constants.ts";
import {
  applyAccountAppearance,
  initializePreferences,
} from "#/lib/instances/appearance.instance.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { createAppearanceBootstrapScript } from "#/lib/utils/appearance-bootstrap.util.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { PreferenceConfigProvider } from "./preference-config-provider.tsx";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("class");
  document.documentElement.removeAttribute("style");
});

// Renders the same markup as the shell's and reports its first committed effect, so the test
// knows when hydration has committed.
function Shell({ onCommit }: { onCommit: () => void }) {
  useEffect(onCommit, [onCommit]);
  return <div>Shell</div>;
}

it("keeps valid prepaint dark/primary through the first controlled hydration commit", async () => {
  // The provider renders only its children, so the shell markup is the same on the server.
  const markup = renderToString(
    <PreferenceConfigProvider>
      <Shell onCommit={() => {}} />
    </PreferenceConfigProvider>,
  );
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
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  // The prepaint script runs as an inline script, as the document shell runs it.
  const bootstrap = document.createElement("script");
  bootstrap.textContent = createAppearanceBootstrapScript();
  document.head.append(bootstrap);
  bootstrap.remove();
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
  const { promise: committed, resolve } = Promise.withResolvers<void>();
  const root = hydrateRoot(
    container,
    <PreferenceConfigProvider>
      <Shell onCommit={resolve} />
    </PreferenceConfigProvider>,
    { onRecoverableError: errors },
  );
  await committed;
  // Two frames also let any follow-up render that hydration schedules commit before the check.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(errors).not.toHaveBeenCalled();
  classRecords.push(...classChanges.takeRecords());
  classChanges.disconnect();
  const previousClasses = classRecords.map((record) => record.oldValue ?? "");
  expect(previousClasses.filter((value) => !value.split(" ").includes("dark"))).toStrictEqual([]);
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(document.documentElement.style.getPropertyValue("--tn-brand-solid-dark")).toBe(
    deriveColorCore(primary).css.dark,
  );
  root.unmount();
  container.remove();
});

it("writes the chosen font's family under any preset and the preset's own family for null", async () => {
  const id = crypto.randomUUID();
  const cases = [
    { themePreset: "tenon-original", font: "manrope", family: '"Manrope Variable"' },
    { themePreset: "enterprise-grid", font: null, family: '"IBM Plex Sans"' },
    { themePreset: "native-desk", font: null, family: '"Mona Sans VF"' },
    { themePreset: "native-desk", font: "geist", family: '"Geist Variable"' },
    { themePreset: "enterprise-grid", font: "figtree", family: '"Figtree Variable"' },
  ] as const;
  expect(cases).toHaveLength(5);
  applyAccountAppearance({
    id,
    isPasswordSetupRequired: false,
    preferences: preferencesSchema.parse({}),
  });
  const screen = await render(
    <PreferenceConfigProvider>
      <div />
    </PreferenceConfigProvider>,
  );
  for (const { themePreset, font, family } of cases) {
    applyAccountAppearance({
      id,
      isPasswordSetupRequired: false,
      preferences: preferencesSchema.parse({ themePreset, tokens: { typography: { font } } }),
    });
    await expect
      .poll(() => document.documentElement.style.getPropertyValue("--tn-font-family"))
      .toBe(family);
  }
  await screen.unmount();
  applyAccountAppearance(null);
});
