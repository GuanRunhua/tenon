import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonAlert mouse and touch tests.

// The root element outlives each test, so every file restores the attributes a test changed.
let attributes: { name: string; value: string }[] = [];
export function saveRootAttributes() {
  attributes = Array.from(document.documentElement.attributes, ({ name, value }) => ({
    name,
    value,
  }));
}
export function restoreRootAttributes() {
  for (const attribute of Array.from(document.documentElement.attributes)) {
    document.documentElement.removeAttribute(attribute.name);
  }
  for (const attribute of attributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
}

export async function mount(children: ReactNode, language = "en") {
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  return render(<I18nextProvider i18n={i18n}>{children}</I18nextProvider>);
}

// Reads the boxes the placement tests compare, and the centre of the title's first line.
export function measureActionLayout(alert: HTMLElement) {
  const box = (selector: string) => {
    const element = alert.querySelector(selector);
    if (!element) {
      throw new Error(`The alert must render ${selector}`);
    }
    return element.getBoundingClientRect();
  };
  const title = box('[data-slot="alert-title"]');
  const action = box('button:not([aria-label="Close"])');
  return {
    alert: alert.getBoundingClientRect(),
    title,
    description: box('[data-slot="alert-description"]'),
    action,
    close: box('button[aria-label="Close"]'),
    firstLine: title.top + Number.parseFloat(getComputedStyle(alert).lineHeight) / 2,
  };
}
