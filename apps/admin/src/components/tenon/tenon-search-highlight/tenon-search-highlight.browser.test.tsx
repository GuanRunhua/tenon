import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { SearchHighlightContext } from "./hooks/use-search-highlight.ts";
import { TenonSearchHighlight } from "./tenon-search-highlight.tsx";

afterEach(async () => {
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
});

// The colour a system colour keyword resolves to, painted by an element that opts out of forced
// colours.
function systemColor(property: "backgroundColor" | "color", keyword: string) {
  const probe = document.createElement("span");
  probe.style.forcedColorAdjust = "none";
  probe.style[property] = keyword;
  document.body.append(probe);
  const value = getComputedStyle(probe)[property];
  probe.remove();
  return value;
}

it("renders plain outside a table or keyword and marks only opted-in text with system colours", async () => {
  const screen = await render(
    <I18nextProvider i18n={createI18n()}>
      <div data-testid="plain">
        <TenonSearchHighlight text="Sam" />
      </div>
      <div data-testid="empty-keyword">
        <SearchHighlightContext.Provider value={{ keyword: "", searchKeys: ["name"] }}>
          <TenonSearchHighlight text="Sam" />
        </SearchHighlightContext.Provider>
      </div>
      <div data-testid="keyword">
        <SearchHighlightContext.Provider value={{ keyword: "sAm", searchKeys: ["name"] }}>
          <TenonSearchHighlight text="Sam and SAM" />
          <TenonValue value="Sam" highlight />
          <TenonValue value="Sam" valueType="date" highlight />
        </SearchHighlightContext.Provider>
      </div>
    </I18nextProvider>,
  );
  expect(screen.getByTestId("plain").element().innerHTML).toBe("Sam");
  expect(screen.getByTestId("empty-keyword").element().innerHTML).toBe("Sam");
  const marks = Array.from(screen.container.querySelectorAll("mark"));
  expect(marks.map((mark) => mark.textContent)).toStrictEqual(["Sam", "SAM", "Sam"]);
  expect(screen.container.textContent).toBe("SamSamSam and SAMSamSam");
  // In forced colours a mark keeps the system highlight pair instead of the forced canvas colours.
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "forced-colors", value: "active" }],
  });
  await expect.poll(() => matchMedia("(forced-colors: active)").matches).toBe(true);
  for (const mark of marks) {
    expect(getComputedStyle(mark).backgroundColor).toBe(
      systemColor("backgroundColor", "Highlight"),
    );
    expect(getComputedStyle(mark).color).toBe(systemColor("color", "HighlightText"));
  }
});
