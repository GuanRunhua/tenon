import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonValue } from "./tenon-value.tsx";

// How text sits in its box: on one line cut off at the box's edge, or wrapped within it.
function fit(text: string) {
  const element = page.getByText(text, { exact: true }).element();
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  const lines = Math.round(element.getBoundingClientRect().height / lineHeight);
  if (lines === 1 && element.scrollWidth > element.clientWidth) {
    return "one clipped line";
  }
  if (lines > 1 && element.scrollWidth <= element.clientWidth) {
    return "wrapped";
  }
  return `${lines} lines, ${element.scrollWidth}px of content in ${element.clientWidth}px`;
}

it("cuts default text to one line at its box's edge and wraps it when truncation is off", async () => {
  const cut = "Quarterly reconciliation notes for the northern warehouse and its suppliers";
  const wrapped = "Quarterly reconciliation notes for the southern warehouse and its suppliers";
  await render(
    <I18nextProvider i18n={createI18n()}>
      <div style={{ width: "10rem" }}>
        <TenonValue value={cut} />
      </div>
      <div style={{ width: "10rem" }}>
        <TenonValue value={wrapped} truncate={false} />
      </div>
    </I18nextProvider>,
  );
  expect(fit(cut)).toBe("one clipped line");
  expect(fit(wrapped)).toBe("wrapped");
});
