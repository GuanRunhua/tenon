// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { SearchHighlightContext } from "./hooks/use-search-highlight.ts";
import { TenonSearchHighlight } from "./tenon-search-highlight.tsx";

let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  root = undefined;
  vi.unstubAllGlobals();
});

it("renders plain outside a table or keyword and marks only opted-in text with system colours", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={createI18n()}>
        <div id="plain">
          <TenonSearchHighlight text="Sam" />
        </div>
        <SearchHighlightContext.Provider value={{ keyword: "", searchKeys: ["name"] }}>
          <TenonSearchHighlight text="Sam" />
        </SearchHighlightContext.Provider>
        <SearchHighlightContext.Provider value={{ keyword: "sAm", searchKeys: ["name"] }}>
          <TenonSearchHighlight text="Sam and SAM" />
          <TenonValue value="Sam" highlight />
          <TenonValue value="Sam" valueType="date" highlight />
        </SearchHighlightContext.Provider>
      </I18nextProvider>,
    ),
  );
  expect(container.querySelector("#plain")?.innerHTML).toBe("Sam");
  const marks = container.querySelectorAll("mark");
  expect(Array.from(marks, (mark) => mark.textContent)).toStrictEqual(["Sam", "SAM", "Sam"]);
  expect(marks[0]?.classList.contains("forced-colors:forced-color-adjust-none")).toBe(true);
  expect(marks[0]?.classList.contains("forced-colors:bg-[Highlight]")).toBe(true);
  expect(marks[0]?.classList.contains("forced-colors:text-[HighlightText]")).toBe(true);
  expect(container.textContent).toBe("SamSamSam and SAMSamSam");
});
