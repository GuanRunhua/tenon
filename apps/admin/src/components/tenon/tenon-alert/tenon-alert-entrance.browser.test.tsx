import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { Button } from "#/components/ui/button.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { TenonConfigInput } from "#/lib/types/tenon-config.types.ts";

import { TenonAlert } from "./tenon-alert.tsx";

let attributes: { name: string; value: string }[] = [];
beforeEach(async () => {
  attributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
});
afterEach(async () => {
  for (const attribute of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(attribute.name);
  }
  for (const attribute of attributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
});

function readEntry(alert: HTMLElement | null | undefined) {
  const entry = alert?.getAnimations()[0];
  if (!alert || !entry) {
    throw new Error("Expected the mounted notice's running entry");
  }
  return { alert, entry };
}

it("appears on mount and when shown again, from transparent and slightly raised to the caller's presentation without growing", async () => {
  function Owner() {
    const [isVisible, setIsVisible] = useState(true);
    return (
      <>
        <Button onClick={() => setIsVisible((value) => !value)}>Toggle</Button>
        {isVisible && <TenonAlert title="Appearing notice" style={{ opacity: 0.8 }} />}
      </>
    );
  }
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <Owner />
    </I18nextProvider>,
  );
  const { alert, entry } = readEntry(
    screen.container.querySelector<HTMLElement>('[data-slot="alert"]'),
  );
  entry.pause();
  const duration = Number(entry.effect?.getTiming().duration);
  expect(duration).toBeGreaterThanOrEqual(160);
  expect(duration).toBeLessThanOrEqual(240);
  entry.currentTime = 0;
  const height = alert.getBoundingClientRect().height;
  const start = new DOMMatrix(getComputedStyle(alert).transform);
  expect(getComputedStyle(alert).opacity).toBe("0");
  // A short drop into place, without scale, skew or long travel.
  expect([start.a, start.b, start.c, start.d, start.e]).toStrictEqual([1, 0, 0, 1, 0]);
  expect(start.f).toBeLessThan(0);
  expect(start.f).toBeGreaterThanOrEqual(-6);
  entry.currentTime = duration / 2;
  expect(Number(getComputedStyle(alert).opacity)).toBeGreaterThan(0);
  expect(Number(getComputedStyle(alert).opacity)).toBeLessThan(0.8);
  expect(alert.getBoundingClientRect().height).toBe(height);
  entry.finish();
  expect(alert.getAnimations()).toHaveLength(0);
  expect(getComputedStyle(alert).opacity).toBe("0.8");
  expect(getComputedStyle(alert).transform).toBe("none");
  expect(alert.getBoundingClientRect().height).toBe(height);
  // An owner that removes the notice and shows it again gets a fresh entry on the new node.
  const toggle = screen.getByRole("button", { name: "Toggle", exact: true });
  await userEvent.click(toggle);
  await expect.poll(() => alert.isConnected).toBe(false);
  await userEvent.click(toggle);
  await expect.element(screen.getByText("Appearing notice")).toBeInTheDocument();
  const again = readEntry(screen.container.querySelector<HTMLElement>('[data-slot="alert"]'));
  expect(again.alert).not.toBe(alert);
  again.entry.pause();
  again.entry.currentTime = 0;
  expect(getComputedStyle(again.alert).opacity).toBe("0");
});

it("does not replay its entry or disturb focus when locale, theme, config or content change while mounted", async () => {
  const i18n = createI18n();
  const tree = (title: string, config: TenonConfigInput) => (
    <I18nextProvider i18n={i18n}>
      <TenonConfigProvider config={config}>
        <TenonAlert status="warning" title={title} description="Details" onClose={() => {}} />
        <input aria-label="Draft" />
      </TenonConfigProvider>
    </I18nextProvider>
  );
  const screen = await render(tree("First title", {}));
  const { alert, entry } = readEntry(
    screen.container.querySelector<HTMLElement>('[data-slot="alert"]'),
  );
  entry.finish();
  const draft = screen.getByRole("textbox", { name: "Draft" });
  await userEvent.fill(draft, "Unsaved draft");
  await i18n.changeLanguage("zh-CN");
  await expect
    .element(screen.getByRole("button", { name: "关闭", exact: true }))
    .toBeInTheDocument();
  await screen.rerender(
    tree("Second title", {
      themeMode: "dark",
      tokens: { colors: { warning: "#000000" } },
      components: {
        alert: { isIconFilled: false, isSurfaceEmphasized: false, isTitleColored: false },
      },
    }),
  );
  await expect.element(screen.getByText("Second title")).toBeInTheDocument();
  expect(screen.container.querySelector('[data-slot="alert"]')).toBe(alert);
  expect(alert.getAnimations()).toHaveLength(0);
  await expect.element(draft).toHaveValue("Unsaved draft");
  await expect.element(draft).toHaveFocus();
});
