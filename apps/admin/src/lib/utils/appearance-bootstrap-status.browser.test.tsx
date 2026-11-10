import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { APPEARANCE_CACHE_KEY } from "#/lib/constants/appearance.constants.ts";

import { createAppearanceBootstrapScript } from "./appearance-bootstrap.util.ts";
import { getTenonConfigCss } from "./tenon-config-dom.util.ts";
import { deriveConfigColors, resolveTenonConfig } from "./tenon-config.util.ts";

let attributes: { name: string; value: string }[] = [];
let cache: string | null = null;
beforeEach(() => {
  attributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
  cache = localStorage.getItem(APPEARANCE_CACHE_KEY);
  localStorage.removeItem(APPEARANCE_CACHE_KEY);
});
afterEach(() => {
  for (const attribute of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(attribute.name);
  }
  for (const attribute of attributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  if (cache === null) {
    localStorage.removeItem(APPEARANCE_CACHE_KEY);
    return;
  }
  localStorage.setItem(APPEARANCE_CACHE_KEY, cache);
});

it("publishes the same old and additive paired values before React and through the runtime Provider", async () => {
  // Execute the real emitted first-paint script against Chromium's DOM/storage/media APIs.
  const script = document.createElement("script");
  script.textContent = createAppearanceBootstrapScript();
  document.head.append(script);
  script.remove();
  const mode = document.documentElement.classList.contains("dark") ? "dark" : "light";
  const config = resolveTenonConfig({}, { themeMode: mode });
  const expected = getTenonConfigCss(config, deriveConfigColors(config));
  const statusNames = Object.keys(expected).filter((name) => name.startsWith("--status-"));
  expect(statusNames).toHaveLength(80);
  for (const [name, value] of Object.entries(expected)) {
    expect(document.documentElement.style.getPropertyValue(name)).toBe(value);
  }
  const before = Object.fromEntries(
    Object.keys(expected).map((name) => [
      name,
      document.documentElement.style.getPropertyValue(name),
    ]),
  );
  await render(
    <TenonConfigProvider config={config}>
      <span>Runtime</span>
    </TenonConfigProvider>,
  );
  expect(
    Object.fromEntries(
      Object.keys(expected).map((name) => [
        name,
        document.documentElement.style.getPropertyValue(name),
      ]),
    ),
  ).toStrictEqual(before);
});

it("resolves shared Tailwind aliases on the root and nested opposite appearance regions", async () => {
  const screen = await render(
    <TenonConfigProvider config={{ themeMode: "dark", tokens: { colors: { warning: "#ea580c" } } }}>
      <div
        data-testid="root"
        className="bg-status-warning-emphasized-surface text-status-warning-emphasized-text"
      >
        Root dark
      </div>
      <div data-appearance-region="light">
        <div
          data-testid="light"
          className="bg-status-warning-emphasized-surface text-status-warning-emphasized-text"
        >
          Local light
        </div>
        <div data-appearance-region="dark">
          <div
            data-testid="dark"
            className="bg-status-warning-emphasized-surface text-status-warning-emphasized-text"
          >
            Nested dark
          </div>
        </div>
      </div>
    </TenonConfigProvider>,
  );
  const root = getComputedStyle(screen.getByTestId("root").element());
  const light = getComputedStyle(screen.getByTestId("light").element());
  const dark = getComputedStyle(screen.getByTestId("dark").element());
  expect(root.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(light.backgroundColor).not.toBe(root.backgroundColor);
  expect(light.color).not.toBe(root.color);
  expect(dark.backgroundColor).toBe(root.backgroundColor);
  expect(dark.color).toBe(root.color);
});
